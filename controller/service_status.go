package controller

import (
	"net/http"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	perfmetrics "github.com/QuantumNous/new-api/pkg/perf_metrics"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
	"github.com/gin-gonic/gin"
)

func GetServiceStatus(c *gin.Context) {
	access := serviceStatusAccess(service.GetUserUsableGroups(c.GetString("group")), model.GetPricing())
	result, err := perfmetrics.QueryServiceStatus(c.Request.Context(), time.Now(), access)
	if err != nil {
		common.ApiErrorStatus(c, http.StatusServiceUnavailable, common.NewMessage("Unable to load service status"))
		return
	}
	common.ApiSuccess(c, result)
}

func serviceStatusAccess(usableGroups map[string]string, catalog []model.Pricing) map[string]perfmetrics.ServiceStatusAccess {
	access := make(map[string]perfmetrics.ServiceStatusAccess)
	for group, description := range usableGroups {
		if group == "auto" || !ratio_setting.ContainsGroupRatio(group) {
			continue
		}
		metadata := setting.GetGroupMetadata(group)
		access[group] = perfmetrics.ServiceStatusAccess{
			Name: metadata.Name, Vendor: metadata.Vendor, Description: description,
			Models: make(map[string]struct{}),
		}
	}
	for _, published := range catalog {
		for _, group := range published.EnableGroup {
			if entry, allowed := access[group]; allowed {
				entry.Models[published.ModelName] = struct{}{}
			}
		}
	}
	return access
}
