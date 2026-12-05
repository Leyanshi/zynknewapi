package controller

import (
	"fmt"
	"maps"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
	"github.com/gin-gonic/gin"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/mysql"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
)

func TestServiceStatusAccessUsesPublishedModelsAndUsableGroups(t *testing.T) {
	originalRatios := ratio_setting.GroupRatio2JSONString()
	t.Cleanup(func() { require.NoError(t, ratio_setting.UpdateGroupRatioByJSONString(originalRatios)) })
	require.NoError(t, ratio_setting.UpdateGroupRatioByJSONString(`{"official":1,"private":1}`))
	access := serviceStatusAccess(
		map[string]string{"official": "Official route", "removed": "Retired route", "auto": "Auto"},
		[]model.Pricing{
			{ModelName: "published", EnableGroup: []string{"official", "private"}},
			{ModelName: "restricted", EnableGroup: []string{"private", "removed", "auto"}},
		},
	)
	require.Len(t, access, 1)
	assert.Equal(t, "Official route", access["official"].Description)
	assert.Equal(t, map[string]struct{}{"published": {}}, access["official"].Models)
}

func TestGroupServiceTypesValidationPreservesExistingSettings(t *testing.T) {
	original := setting.GroupServiceTypes2JSONString()
	t.Cleanup(func() { require.NoError(t, setting.UpdateGroupServiceTypes(original)) })
	require.NoError(t, setting.UpdateGroupServiceTypes(`{"official":"self_operated","balanced":"mixed","community":"integrated"}`))
	for _, value := range []string{`null`, `[]`, `true`, `{"official":false}`, `{"official":""}`, `{"official":"gold"}`, `{"":"mixed"}`, `{" official":"mixed"}`, `{`} {
		t.Run(value, func(t *testing.T) {
			assert.Error(t, setting.UpdateGroupServiceTypes(value))
			assert.Equal(t, setting.GroupServiceSelfOperated, setting.GetGroupServiceType("official"))
		})
	}
	assert.Equal(t, setting.GroupServiceMixed, setting.GetGroupServiceType("balanced"))
	assert.Equal(t, setting.GroupServiceIntegrated, setting.GetGroupServiceType("community"))
	assert.Equal(t, setting.GroupServiceIntegrated, setting.GetGroupServiceType("unconfigured"))
}

func TestGroupServiceTypesRejectNonRootUpdates(t *testing.T) {
	original := setting.GroupServiceTypes2JSONString()
	for _, role := range []int{0, common.RoleCommonUser, common.RoleAdminUser} {
		t.Run(fmt.Sprint(role), func(t *testing.T) {
			response := httptest.NewRecorder()
			context, _ := gin.CreateTestContext(response)
			context.Set("role", role)
			context.Request = httptest.NewRequest(http.MethodPut, "/api/option/", strings.NewReader(`{"key":"GroupServiceTypes","value":"{\"official\":\"self_operated\"}"}`))
			UpdateOption(context)
			assert.Equal(t, http.StatusForbidden, response.Code)
			assert.JSONEq(t, original, setting.GroupServiceTypes2JSONString())
		})
	}
}

func TestGroupMetadataRejectsUnauthorizedOrInvalidUpdates(t *testing.T) {
	for _, test := range []struct {
		role  int
		value string
		code  int
	}{
		{common.RoleCommonUser, `{"official":{"name":"Renamed"}}`, http.StatusForbidden},
		{common.RoleAdminUser, `{"official":{"vendor":"google"}}`, http.StatusForbidden},
		{common.RoleRootUser, `{"official":{"vendor":"invalid"}}`, http.StatusOK},
		{common.RoleRootUser, `{"official":{"name":" padded "}}`, http.StatusOK},
	} {
		response := httptest.NewRecorder()
		ctx, _ := gin.CreateTestContext(response)
		ctx.Set("role", test.role)
		body, err := common.Marshal(OptionUpdateRequest{Key: setting.GroupMetadataOption, Value: test.value})
		require.NoError(t, err)
		ctx.Request = httptest.NewRequest(http.MethodPut, "/api/option/", strings.NewReader(string(body)))
		UpdateOption(ctx)
		assert.Equal(t, test.code, response.Code)
		assert.False(t, decodeAPIResponse(t, response).Success)
	}
}

type groupServiceUserFixture struct {
	Id        int `gorm:"primaryKey"`
	Username  string
	Group     string
	DeletedAt gorm.DeletedAt
}

func (groupServiceUserFixture) TableName() string { return "users" }

func TestGroupServiceTypesPersistenceAndUserGroups(t *testing.T) {
	for _, dialect := range []string{"sqlite", "mysql", "postgres"} {
		t.Run(dialect, func(t *testing.T) {
			var dialector gorm.Dialector
			var databaseType common.DatabaseType
			switch dialect {
			case "sqlite":
				dialector = sqlite.Open(filepath.Join(t.TempDir(), "groups.db"))
				databaseType = common.DatabaseTypeSQLite
			case "mysql":
				dsn := os.Getenv("GROUP_SERVICE_MYSQL_DSN")
				if dsn == "" {
					t.Skip("GROUP_SERVICE_MYSQL_DSN is not configured")
				}
				dialector = mysql.Open(dsn)
				databaseType = common.DatabaseTypeMySQL
			case "postgres":
				dsn := os.Getenv("GROUP_SERVICE_POSTGRES_DSN")
				if dsn == "" {
					t.Skip("GROUP_SERVICE_POSTGRES_DSN is not configured")
				}
				dialector = postgres.Open(dsn)
				databaseType = common.DatabaseTypePostgreSQL
			}
			db, err := gorm.Open(dialector, &gorm.Config{})
			require.NoError(t, err)
			versionQuery := "SELECT version()"
			if dialect == "sqlite" {
				versionQuery = "SELECT sqlite_version()"
			}
			var databaseVersion string
			require.NoError(t, db.Raw(versionQuery).Scan(&databaseVersion).Error)
			t.Logf("database version: %s %s", dialect, databaseVersion)
			require.False(t, db.Migrator().HasTable(&model.Option{}), "use an empty disposable database")
			previousDB, previousLogDB := model.DB, model.LOG_DB
			previousMainType, previousLogType := common.MainDatabaseType(), common.LogDatabaseType()
			previousRedis := common.RedisEnabled
			previousMaster := common.IsMasterNode
			previousTypes := setting.GroupServiceTypes2JSONString()
			previousUsable := setting.UserUsableGroups2JSONString()
			previousRatios := ratio_setting.GroupRatio2JSONString()
			common.OptionMapRWMutex.RLock()
			previousOptions := maps.Clone(common.OptionMap)
			common.OptionMapRWMutex.RUnlock()
			common.OptionMapRWMutex.Lock()
			common.OptionMap = make(map[string]string)
			common.OptionMapRWMutex.Unlock()
			model.DB, model.LOG_DB = db, db
			common.SetDatabaseTypes(databaseType, databaseType)
			common.RedisEnabled = false
			common.IsMasterNode = false
			t.Setenv("LOG_SQL_DSN", "")
			require.NoError(t, model.InitLogDB())
			t.Cleanup(func() {
				require.NoError(t, setting.UpdateGroupServiceTypes(previousTypes))
				require.NoError(t, setting.UpdateGroupMetadata("{}"))
				require.NoError(t, setting.UpdateUserUsableGroupsByJSONString(previousUsable))
				require.NoError(t, ratio_setting.UpdateGroupRatioByJSONString(previousRatios))
				common.OptionMapRWMutex.Lock()
				common.OptionMap = previousOptions
				common.OptionMapRWMutex.Unlock()
				model.DB, model.LOG_DB = previousDB, previousLogDB
				common.SetDatabaseTypes(previousMainType, previousLogType)
				common.RedisEnabled = previousRedis
				common.IsMasterNode = previousMaster
				sqlDB, closeErr := db.DB()
				if closeErr == nil {
					_ = sqlDB.Close()
				}
			})
			require.NoError(t, db.AutoMigrate(&model.Option{}, &model.SystemTask{}, &model.AuditLog{}, &groupServiceUserFixture{}))
			require.NoError(t, db.Create(&groupServiceUserFixture{Id: 101, Username: "group-root", Group: "default"}).Error)
			require.NoError(t, db.Create(&model.Option{Key: "UserUsableGroups", Value: `{"official":"Official access","balanced":"Balanced access","community":"Community access","legacy":"Legacy access","auto":"Automatic routing"}`}).Error)
			require.NoError(t, setting.UpdateUserUsableGroupsByJSONString(`{"official":"Official access","balanced":"Balanced access","community":"Community access","legacy":"Legacy access","auto":"Automatic routing"}`))
			require.NoError(t, ratio_setting.UpdateGroupRatioByJSONString(`{"official":1,"balanced":0.8,"community":0.6,"legacy":1,"hidden":1}`))
			value := `{"official":"self_operated","balanced":"mixed","community":"integrated","hidden":"self_operated"}`
			response := httptest.NewRecorder()
			context, _ := gin.CreateTestContext(response)
			context.Set("role", common.RoleRootUser)
			context.Set("id", 101)
			body, err := common.Marshal(OptionUpdateRequest{Key: setting.GroupServiceTypesOption, Value: value})
			require.NoError(t, err)
			context.Request = httptest.NewRequest(http.MethodPut, "/api/option/", strings.NewReader(string(body)))
			UpdateOption(context)
			require.True(t, decodeAPIResponse(t, response).Success)
			var stored model.Option
			require.NoError(t, db.Where(&model.Option{Key: setting.GroupServiceTypesOption}).First(&stored).Error)
			assert.JSONEq(t, value, stored.Value)
			var audit model.AuditLog
			require.NoError(t, db.Where("action = ?", "option.update").First(&audit).Error)
			assert.Equal(t, 101, audit.UserId)
			assert.Equal(t, common.RoleRootUser, audit.ActorRole)
			require.NotNil(t, audit.Other.Op)
			auditParams, err := common.Marshal(audit.Other.Op.Params)
			require.NoError(t, err)
			assert.JSONEq(t, `{"key":"GroupServiceTypes"}`, string(auditParams))
			for range 2 {
				require.NoError(t, setting.UpdateGroupServiceTypes("{}"))
				require.NoError(t, model.LoadOptionsFromDatabase())
				assert.Equal(t, setting.GroupServiceSelfOperated, setting.GetGroupServiceType("official"))
			}
			assert.Error(t, model.UpdateOption(setting.GroupServiceTypesOption, `{"official":"invalid"}`))
			response = httptest.NewRecorder()
			context, _ = gin.CreateTestContext(response)
			context.Set("role", common.RoleRootUser)
			context.Request = httptest.NewRequest(http.MethodPut, "/api/option/", strings.NewReader(`{"key":"GroupServiceTypes","value":"{\"official\":\"invalid\"}"}`))
			UpdateOption(context)
			assert.False(t, decodeAPIResponse(t, response).Success)
			require.NoError(t, db.Where(&model.Option{Key: setting.GroupServiceTypesOption}).First(&stored).Error)
			assert.JSONEq(t, value, stored.Value)
			response = httptest.NewRecorder()
			context, _ = gin.CreateTestContext(response)
			context.Set("id", 101)
			userGroup, err := model.GetUserGroup(101, true)
			require.NoError(t, err)
			assert.Equal(t, "default", userGroup)
			GetUserGroups(context)
			var groups struct {
				Data map[string]struct {
					Desc        string `json:"desc"`
					Ratio       any    `json:"ratio"`
					ServiceType string `json:"service_type"`
				} `json:"data"`
			}
			require.NoError(t, common.Unmarshal(response.Body.Bytes(), &groups))
			assert.Equal(t, "self_operated", groups.Data["official"].ServiceType)
			assert.Equal(t, "mixed", groups.Data["balanced"].ServiceType)
			assert.Equal(t, "integrated", groups.Data["community"].ServiceType)
			assert.Equal(t, "integrated", groups.Data["legacy"].ServiceType)
			assert.Empty(t, groups.Data["auto"].ServiceType)
			assert.NotContains(t, groups.Data, "hidden")
			assert.Equal(t, "Official access", groups.Data["official"].Desc)
			assert.Equal(t, 0.8, groups.Data["balanced"].Ratio)

			require.NoError(t, db.AutoMigrate(&model.Channel{}, &model.Token{}, &model.Log{}))
			channel := model.Channel{Name: "bound-channel", Group: "official,community"}
			token := model.Token{UserId: 101, Group: "official", Key: strings.Repeat("t", 48)}
			require.NoError(t, db.Create(&channel).Error)
			require.NoError(t, db.Create(&token).Error)
			require.NoError(t, db.Create(&model.Log{
				UserId: 101, TokenId: token.Id, Group: "official", Type: model.LogTypeConsume,
			}).Error)

			metadata := `{"official":{"name":"Renamed Official","vendor":"anthropic"},"hidden":{"name":"Hidden group","vendor":"google"}}`
			require.NoError(t, model.UpdateOption(setting.GroupMetadataOption, metadata))
			for range 2 {
				require.NoError(t, setting.UpdateGroupMetadata("{}"))
				require.NoError(t, model.LoadOptionsFromDatabase())
				assert.Equal(t, "Renamed Official", setting.GetGroupMetadata("official").Name)
			}
			response = httptest.NewRecorder()
			context, _ = gin.CreateTestContext(response)
			context.Set("id", 101)
			GetUserGroups(context)
			var displayGroups struct {
				Data map[string]struct {
					Name   string `json:"name"`
					Vendor string `json:"vendor"`
				} `json:"data"`
			}
			require.NoError(t, common.Unmarshal(response.Body.Bytes(), &displayGroups))
			assert.Equal(t, "Renamed Official", displayGroups.Data["official"].Name)
			assert.Equal(t, "anthropic", displayGroups.Data["official"].Vendor)
			assert.NotContains(t, displayGroups.Data, "hidden")
			assert.NotContains(t, displayGroups.Data, "Renamed Official")
			require.NoError(t, db.First(&channel, channel.Id).Error)
			require.NoError(t, db.First(&token, token.Id).Error)
			assert.Equal(t, "official,community", channel.Group)
			assert.Equal(t, "official", token.Group)
			assert.Equal(t, "Renamed Official", buildMaskedTokenResponse(&token).GroupName)
			logs, err := model.GetLogByTokenId(token.Id)
			require.NoError(t, err)
			require.Len(t, logs, 1)
			assert.Equal(t, "official", logs[0].Group)
			assert.Equal(t, "Renamed Official", logs[0].GroupName)

			sqlDB, err := db.DB()
			require.NoError(t, err)
			require.NoError(t, sqlDB.Close())
			assert.Error(t, model.UpdateOption(setting.GroupServiceTypesOption, `{"official":"integrated"}`))
			assert.Equal(t, setting.GroupServiceSelfOperated, setting.GetGroupServiceType("official"))
		})
	}
}
