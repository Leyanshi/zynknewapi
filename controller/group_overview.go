package controller

import (
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	perfmetrics "github.com/QuantumNous/new-api/pkg/perf_metrics"
	"github.com/QuantumNous/new-api/setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
	"github.com/gin-gonic/gin"
	"golang.org/x/sync/errgroup"
)

type groupOverviewRow struct {
	ID   string `json:"group"`
	Name string `json:"name,omitempty"`
	model.GroupUsageOverview
	model.GroupLiveUsage
	model.GroupEnabledRoutes
	Health *perfmetrics.GroupHealth `json:"health"`
}

func GetGroupOverview(c *gin.Context) {
	now := time.Now()
	windowStart := now.Truncate(time.Hour).Add(-23 * time.Hour).Unix()
	queries, ctx := errgroup.WithContext(c.Request.Context())
	var usage []model.GroupUsageOverview
	var live []model.GroupLiveUsage
	var routes []model.GroupEnabledRoutes
	var health map[string]perfmetrics.GroupHealth
	queries.Go(func() (err error) {
		usage, err = model.GetGroupUsageOverview(ctx, windowStart, now.Unix())
		return err
	})
	queries.Go(func() (err error) {
		live, err = model.GetGroupLiveUsage(ctx, now.Add(-time.Minute).Unix(), now.Unix())
		return err
	})
	queries.Go(func() (err error) {
		routes, err = model.GetGroupEnabledRoutes(ctx)
		return err
	})
	queries.Go(func() (err error) {
		health, err = perfmetrics.QueryGroupHealth(ctx, now)
		return err
	})
	if err := queries.Wait(); err != nil {
		common.SysError(common.LogText("Failed to query group analytics: %s", err.Error()))
		common.ApiErrorStatus(c, http.StatusServiceUnavailable, common.NewMessage("Failed to query statistics"))
		return
	}

	groups := make(map[string]groupOverviewRow)
	for group := range ratio_setting.GetGroupRatioCopy() {
		groups[group] = groupOverviewRow{}
	}
	for _, entry := range usage {
		row := groups[entry.Group]
		row.GroupUsageOverview = entry
		groups[entry.Group] = row
	}
	for _, entry := range live {
		row := groups[entry.Group]
		row.GroupLiveUsage = entry
		groups[entry.Group] = row
	}
	for _, entry := range routes {
		row := groups[entry.Group]
		row.GroupEnabledRoutes = entry
		groups[entry.Group] = row
	}
	for group, entry := range health {
		row := groups[group]
		row.Health = &entry
		groups[group] = row
	}
	rows := make([]groupOverviewRow, 0, len(groups))
	for group, row := range groups {
		if group == "" || group == "auto" {
			continue
		}
		row.ID = group
		row.Name = setting.GetGroupMetadata(group).Name
		rows = append(rows, row)
	}
	slices.SortFunc(rows, func(left, right groupOverviewRow) int { return strings.Compare(left.ID, right.ID) })
	common.ApiSuccess(c, gin.H{
		"groups": rows, "window_start": windowStart, "updated_at": now.Unix(),
		"usage_recording": common.DataExportEnabled, "consume_logging": common.LogConsumeEnabled,
	})
}
