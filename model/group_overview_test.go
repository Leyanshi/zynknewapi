package model

import (
	"os"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestGroupOverviewDatabaseMatrix(t *testing.T) {
	for _, dialect := range []string{"sqlite", "mysql", "postgres"} {
		t.Run(dialect, func(t *testing.T) {
			dsn := "local"
			switch dialect {
			case "mysql":
				dsn = os.Getenv("TEST_MYSQL_DSN")
			case "postgres":
				dsn = os.Getenv("TEST_POSTGRES_DSN")
			}
			if dsn == "" {
				t.Skip("test database DSN is not configured")
			}
			t.Setenv("GROUP_OVERVIEW_TEST_DSN", dsn)
			previousDB, previousLogDB := DB, LOG_DB
			previousMainType, previousLogType := common.MainDatabaseType(), common.LogDatabaseType()
			previousSQLitePath := common.SQLitePath
			common.SQLitePath = "file:group_overview_test?mode=memory&cache=shared"
			t.Cleanup(func() {
				DB, LOG_DB = previousDB, previousLogDB
				common.SetDatabaseTypes(previousMainType, previousLogType)
				common.SQLitePath = previousSQLitePath
				initCol()
			})
			mainDB, mainType, err := chooseDB("GROUP_OVERVIEW_TEST_DSN", false)
			require.NoError(t, err)
			mainConn, err := mainDB.DB()
			require.NoError(t, err)
			t.Cleanup(func() { assert.NoError(t, mainConn.Close()) })
			if dialect == "sqlite" {
				common.SQLitePath = "file:group_overview_log_test?mode=memory&cache=shared"
			}
			logDB, logType, err := chooseDB("GROUP_OVERVIEW_TEST_DSN", true)
			require.NoError(t, err)
			logConn, err := logDB.DB()
			require.NoError(t, err)
			t.Cleanup(func() { assert.NoError(t, logConn.Close()) })
			common.SetDatabaseTypes(mainType, logType)
			initCol()
			versionQuery := "SELECT version()"
			if dialect == "sqlite" {
				versionQuery = "SELECT sqlite_version()"
			}
			var version string
			require.NoError(t, mainDB.Raw(versionQuery).Scan(&version).Error)
			t.Logf("database version: %s", version)
			require.NoError(t, mainDB.AutoMigrate(&QuotaData{}, &Ability{}, &PerfMetric{}))
			require.NoError(t, logDB.AutoMigrate(&Log{}))
			DB, LOG_DB = mainDB.Begin(), logDB.Begin()
			require.NoError(t, DB.Error)
			require.NoError(t, LOG_DB.Error)
			mainTx, logTx := DB, LOG_DB
			t.Cleanup(func() {
				assert.NoError(t, mainTx.Rollback().Error)
				assert.NoError(t, logTx.Rollback().Error)
			})

			const first, second = "overview-group-a", "overview-group-b"
			require.NoError(t, DB.Create(&[]QuotaData{
				{Username: "alice", UseGroup: first, CreatedAt: 100, Count: 2, TokenUsed: 100, CacheReadTokens: 40},
				{Username: "alice", UseGroup: second, CreatedAt: 100, Count: 1, TokenUsed: 30},
				{Username: "alice", UseGroup: first, CreatedAt: 160, Count: 1, TokenUsed: 20, CacheCreationTokens: 5},
				{Username: "alice", UseGroup: first, CreatedAt: 99, Count: 4, TokenUsed: 200},
			}).Error)
			require.NoError(t, DB.Create(&[]Ability{
				{Group: first, Model: "alpha", ChannelId: 1, Enabled: true},
				{Group: first, Model: "alpha", ChannelId: 2, Enabled: true},
				{Group: first, Model: "beta", ChannelId: 2, Enabled: true},
				{Group: first, Model: "gamma", ChannelId: 3, Enabled: false},
			}).Error)
			require.NoError(t, DB.Create(&[]PerfMetric{
				{ModelName: "alpha", Group: first, BucketTs: 100, RequestCount: 2, SuccessCount: 2, TotalLatencyMs: 400},
				{ModelName: "beta", Group: first, BucketTs: 160, RequestCount: 3, SuccessCount: 2, TotalLatencyMs: 850, TtftSumMs: 150, TtftCount: 2, OutputTokens: 30, GenerationMs: 600},
				{ModelName: "alpha", Group: first, BucketTs: 99, RequestCount: 10, SuccessCount: 10},
			}).Error)
			usage, err := GetGroupUsageOverview(t.Context(), 100, 160)
			require.NoError(t, err)
			assert.ElementsMatch(t, []GroupUsageOverview{{Group: first, Requests: 3, Tokens: 120, CacheReadTokens: 40, CacheWriteTokens: 5}, {Group: second, Requests: 1, Tokens: 30}}, usage)
			byUser, err := GetQuotaDataGroupByUser(100, 100, true)
			require.NoError(t, err)
			require.Len(t, byUser, 2)
			assert.ElementsMatch(t, []string{first, second}, []string{byUser[0].UseGroup, byUser[1].UseGroup})
			byUser, err = GetQuotaDataGroupByUser(100, 100, false)
			require.NoError(t, err)
			require.Len(t, byUser, 1)
			assert.EqualValues(t, 3, byUser[0].Count)
			routes, err := GetGroupEnabledRoutes(t.Context())
			require.NoError(t, err)
			assert.Equal(t, []GroupEnabledRoutes{{Group: first, Channels: 2, Models: 2}}, routes)
			health, err := GetGroupPerfMetricTotals(t.Context(), 100, 160)
			require.NoError(t, err)
			assert.Equal(t, []PerfMetric{{Group: first, RequestCount: 5, SuccessCount: 4, TotalLatencyMs: 1250, TtftSumMs: 150, TtftCount: 2, OutputTokens: 30, GenerationMs: 600}}, health)

			require.NoError(t, LOG_DB.Create(&[]Log{
				{Group: first, CreatedAt: 100, Type: LogTypeConsume, PromptTokens: 90},
				{Group: first, CreatedAt: 101, Type: LogTypeConsume, PromptTokens: 40, CompletionTokens: 5},
				{Group: first, CreatedAt: 160, Type: LogTypeConsume, PromptTokens: 4, CompletionTokens: 6},
				{Group: first, CreatedAt: 161, Type: LogTypeConsume, PromptTokens: 90},
				{Group: second, CreatedAt: 160, Type: LogTypeError, PromptTokens: 80},
			}).Error)
			live, err := GetGroupLiveUsage(t.Context(), 100, 160)
			require.NoError(t, err)
			assert.Equal(t, []GroupLiveUsage{{Group: first, RPM: 2, TPM: 55}}, live)
		})
	}
}
