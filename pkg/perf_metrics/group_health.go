package perfmetrics

import (
	"context"
	"time"

	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/perf_metrics_setting"
)

type GroupHealth struct {
	Samples      int64    `json:"samples"`
	Failures     int64    `json:"failures"`
	SuccessRate  float64  `json:"success_rate"`
	AvgLatencyMs int64    `json:"avg_latency_ms"`
	AvgTtftMs    *int64   `json:"avg_ttft_ms"`
	AvgTps       *float64 `json:"avg_tps"`
}

func QueryGroupHealth(ctx context.Context, now time.Time) (map[string]GroupHealth, error) {
	result := make(map[string]GroupHealth)
	if !perf_metrics_setting.GetSetting().Enabled {
		return result, nil
	}
	start, end := queryWindow(now, 24)
	rows, err := model.GetGroupPerfMetricTotals(ctx, start, end)
	if err != nil {
		return nil, err
	}
	totals := make(map[bucketKey]counters, len(rows))
	for _, row := range rows {
		mergeCounters(totals, bucketKey{group: row.Group}, counters{
			requestCount: row.RequestCount, successCount: row.SuccessCount,
			totalLatencyMs: row.TotalLatencyMs, ttftSumMs: row.TtftSumMs, ttftCount: row.TtftCount,
			outputTokens: row.OutputTokens, generationMs: row.GenerationMs,
		})
	}
	hotBuckets.Range(func(key, value any) bool {
		bucket := key.(bucketKey)
		if bucket.bucketTs >= start && bucket.bucketTs <= end {
			mergeCounters(totals, bucketKey{group: bucket.group}, value.(*atomicBucket).snapshot())
		}
		return true
	})
	for key, total := range totals {
		if total.requestCount <= 0 {
			continue
		}
		summary := summarize(total)
		health := GroupHealth{
			Samples: total.requestCount, Failures: total.requestCount - total.successCount,
			SuccessRate: summary.SuccessRate, AvgLatencyMs: summary.AvgLatencyMs,
		}
		if total.ttftCount > 0 {
			ttft := total.ttftSumMs / total.ttftCount
			health.AvgTtftMs = &ttft
		}
		if total.generationMs > 0 {
			health.AvgTps = &summary.AvgTps
		}
		result[key.group] = health
	}
	return result, nil
}
