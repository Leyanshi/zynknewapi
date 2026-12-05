package perfmetrics

import (
	"cmp"
	"context"
	"slices"
	"strconv"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/perf_metrics_setting"
	"github.com/go-redis/redis/v8"
)

const (
	statusMinute      = 60
	statusWindow      = 60
	statusShortWindow = 5
)

type ServiceStatusResult struct {
	WindowStart        int64                `json:"window_start"`
	BucketSeconds      int                  `json:"bucket_seconds"`
	ShortWindowMinutes int                  `json:"short_window_minutes"`
	Groups             []ServiceStatusGroup `json:"groups"`
}

type ServiceStatusGroup struct {
	Group       string               `json:"group"`
	Name        string               `json:"name,omitempty"`
	Description string               `json:"description,omitempty"`
	Vendor      string               `json:"vendor,omitempty"`
	ShortRate   *float64             `json:"short_success_rate"`
	WindowRate  *float64             `json:"window_success_rate"`
	Models      []ServiceStatusModel `json:"models"`
}

type ServiceStatusModel struct {
	Model      string                 `json:"model_name"`
	ShortRate  *float64               `json:"short_success_rate"`
	WindowRate *float64               `json:"window_success_rate"`
	Minutes    [statusWindow]*float64 `json:"minutes"`
}

type ServiceStatusAccess struct {
	Name        string
	Description string
	Vendor      string
	Models      map[string]struct{}
}

type statusKey struct {
	Group string `json:"g"`
	Model string `json:"m"`
}

type statusOutcome struct {
	statusKey
	Success bool `json:"s,omitempty"`
}

type statusCounts struct {
	requests  int64
	successes int64
}

func (counts *statusCounts) add(other statusCounts) {
	counts.requests += other.requests
	counts.successes += other.successes
}

func (counts statusCounts) rate() *float64 {
	if counts.requests == 0 {
		return nil
	}
	rate := 100 * float64(counts.successes) / float64(counts.requests)
	return &rate
}

type statusSeries [statusWindow]statusCounts

type statusMinuteBucket struct {
	start  int64
	counts map[statusKey]statusCounts
}

type statusHistory struct {
	mutex   sync.Mutex
	minutes [statusWindow + 1]statusMinuteBucket
}

var localServiceStatus statusHistory

func (history *statusHistory) record(minute int64, sample Sample) {
	key := statusKey{Group: sample.Group, Model: sample.Model}
	history.mutex.Lock()
	defer history.mutex.Unlock()
	bucket := &history.minutes[(minute/statusMinute)%int64(len(history.minutes))]
	if bucket.counts == nil || bucket.start < minute {
		*bucket = statusMinuteBucket{start: minute, counts: make(map[statusKey]statusCounts)}
	}
	if bucket.start != minute {
		return
	}
	counts := bucket.counts[key]
	counts.requests++
	if sample.Success {
		counts.successes++
	}
	bucket.counts[key] = counts
}

func (history *statusHistory) read(start int64, access map[string]ServiceStatusAccess) map[statusKey]*statusSeries {
	series := make(map[statusKey]*statusSeries)
	history.mutex.Lock()
	defer history.mutex.Unlock()
	for _, bucket := range history.minutes {
		slot := (bucket.start - start) / statusMinute
		if slot < 0 || slot >= statusWindow {
			continue
		}
		for key, counts := range bucket.counts {
			mergeStatusCounts(series, access, key, int(slot), counts)
		}
	}
	return series
}

func mergeStatusCounts(series map[statusKey]*statusSeries, access map[string]ServiceStatusAccess, key statusKey, slot int, counts statusCounts) {
	if _, allowed := access[key.Group].Models[key.Model]; !allowed {
		return
	}
	values := series[key]
	if values == nil {
		values = &statusSeries{}
		series[key] = values
	}
	values[slot].add(counts)
}

func serviceStatusRedisKey(minute int64) string {
	return "service-status:minute:" + strconv.FormatInt(minute, 10)
}

func queueServiceStatusSample(ctx context.Context, pipe redis.Pipeliner, minute int64, sample Sample) {
	field, err := common.Marshal(statusOutcome{statusKey: statusKey{Group: sample.Group, Model: sample.Model}, Success: sample.Success})
	if err != nil {
		return
	}
	key := serviceStatusRedisKey(minute)
	pipe.HIncrBy(ctx, key, string(field), 1)
	pipe.ExpireAt(ctx, key, time.Unix(minute+(statusWindow+1)*statusMinute, 0))
}

func readRedisServiceStatus(ctx context.Context, start int64, access map[string]ServiceStatusAccess) (map[statusKey]*statusSeries, error) {
	ctx, cancel := context.WithTimeout(ctx, time.Second)
	defer cancel()
	var buckets [statusWindow]*redis.StringStringMapCmd
	pipe := common.RDB.Pipeline()
	for slot := range buckets {
		buckets[slot] = pipe.HGetAll(ctx, serviceStatusRedisKey(start+int64(slot)*statusMinute))
	}
	if _, err := pipe.Exec(ctx); err != nil {
		return nil, err
	}
	series := make(map[statusKey]*statusSeries)
	for slot, bucket := range buckets {
		for field, value := range bucket.Val() {
			count, err := strconv.ParseInt(value, 10, 64)
			var outcome statusOutcome
			if err != nil || count <= 0 || common.UnmarshalJsonStr(field, &outcome) != nil {
				continue
			}
			counts := statusCounts{requests: count}
			if outcome.Success {
				counts.successes = count
			}
			mergeStatusCounts(series, access, outcome.statusKey, slot, counts)
		}
	}
	return series, nil
}

func QueryServiceStatus(ctx context.Context, now time.Time, access map[string]ServiceStatusAccess) (ServiceStatusResult, error) {
	result := ServiceStatusResult{
		WindowStart:        now.Truncate(time.Minute).Unix() - statusWindow*statusMinute,
		BucketSeconds:      statusMinute,
		ShortWindowMinutes: statusShortWindow,
		Groups:             []ServiceStatusGroup{},
	}
	if len(access) == 0 {
		return result, nil
	}
	var series map[statusKey]*statusSeries
	if perf_metrics_setting.GetSetting().Enabled {
		if common.RedisEnabled && common.RDB != nil {
			var err error
			series, err = readRedisServiceStatus(ctx, result.WindowStart, access)
			if err != nil {
				return result, err
			}
		} else {
			series = localServiceStatus.read(result.WindowStart, access)
		}
	}
	result.Groups = summarizeServiceStatus(series, access)
	return result, nil
}

func summarizeServiceStatus(series map[statusKey]*statusSeries, access map[string]ServiceStatusAccess) []ServiceStatusGroup {
	type aggregate struct {
		group  ServiceStatusGroup
		short  statusCounts
		window statusCounts
	}
	groups := make(map[string]*aggregate, len(access))
	for group, info := range access {
		groups[group] = &aggregate{group: ServiceStatusGroup{
			Group: group, Name: info.Name, Description: info.Description, Vendor: info.Vendor,
			Models: []ServiceStatusModel{},
		}}
	}
	for key, values := range series {
		group := groups[key.Group]
		if group == nil {
			continue
		}
		item := ServiceStatusModel{Model: key.Model}
		var short, window statusCounts
		for slot, counts := range values {
			item.Minutes[slot] = counts.rate()
			window.add(counts)
			if slot >= statusWindow-statusShortWindow {
				short.add(counts)
			}
		}
		item.ShortRate = short.rate()
		item.WindowRate = window.rate()
		group.short.add(short)
		group.window.add(window)
		group.group.Models = append(group.group.Models, item)
	}
	result := make([]ServiceStatusGroup, 0, len(groups))
	for _, entry := range groups {
		entry.group.ShortRate = entry.short.rate()
		entry.group.WindowRate = entry.window.rate()
		slices.SortFunc(entry.group.Models, func(left, right ServiceStatusModel) int {
			return cmp.Compare(left.Model, right.Model)
		})
		result = append(result, entry.group)
	}
	slices.SortFunc(result, func(left, right ServiceStatusGroup) int {
		return cmp.Compare(left.Group, right.Group)
	})
	return result
}
