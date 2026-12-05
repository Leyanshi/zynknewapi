package model

import "context"

type GroupUsageOverview struct {
	Group            string `json:"-" gorm:"column:use_group"`
	Requests         int64  `json:"requests"`
	Tokens           int64  `json:"tokens"`
	CacheReadTokens  int64  `json:"cache_read_tokens"`
	CacheWriteTokens int64  `json:"cache_write_tokens"`
}

func GetGroupUsageOverview(ctx context.Context, start, end int64) ([]GroupUsageOverview, error) {
	var rows []GroupUsageOverview
	err := DB.WithContext(ctx).Model(&QuotaData{}).
		Select("use_group, SUM(count) AS requests, SUM(token_used) AS tokens, COALESCE(SUM(cache_read_tokens), 0) AS cache_read_tokens, COALESCE(SUM(cache_creation_tokens), 0) AS cache_write_tokens").
		Where("use_group <> '' AND created_at >= ? AND created_at <= ?", start, end).
		Group("use_group").Find(&rows).Error
	return rows, err
}

type GroupLiveUsage struct {
	Group string `json:"-" gorm:"column:group_id"`
	RPM   int64  `json:"rpm"`
	TPM   int64  `json:"tpm"`
}

func GetGroupLiveUsage(ctx context.Context, start, end int64) ([]GroupLiveUsage, error) {
	var rows []GroupLiveUsage
	err := LOG_DB.WithContext(ctx).Model(&Log{}).
		Select(logGroupCol+" AS group_id, COUNT(*) AS rpm, COALESCE(SUM(prompt_tokens), 0) + COALESCE(SUM(completion_tokens), 0) AS tpm").
		Where(logGroupCol+" <> '' AND type = ? AND created_at > ? AND created_at <= ?", LogTypeConsume, start, end).
		Group(logGroupCol).Find(&rows).Error
	return rows, err
}

type GroupEnabledRoutes struct {
	Group    string `json:"-" gorm:"column:group_id"`
	Channels int64  `json:"enabled_channels"`
	Models   int64  `json:"enabled_models"`
}

func GetGroupEnabledRoutes(ctx context.Context) ([]GroupEnabledRoutes, error) {
	var rows []GroupEnabledRoutes
	err := DB.WithContext(ctx).Model(&Ability{}).
		Select(commonGroupCol+" AS group_id, COUNT(DISTINCT channel_id) AS channels, COUNT(DISTINCT model) AS models").
		Where("enabled = ? AND "+commonGroupCol+" <> ''", true).
		Group(commonGroupCol).Find(&rows).Error
	return rows, err
}

func GetGroupPerfMetricTotals(ctx context.Context, start, end int64) ([]PerfMetric, error) {
	var rows []PerfMetric
	err := DB.WithContext(ctx).Model(&PerfMetric{}).
		Select(commonGroupCol+", SUM(request_count) AS request_count, SUM(success_count) AS success_count, SUM(total_latency_ms) AS total_latency_ms, SUM(ttft_sum_ms) AS ttft_sum_ms, SUM(ttft_count) AS ttft_count, SUM(output_tokens) AS output_tokens, SUM(generation_ms) AS generation_ms").
		Where("bucket_ts >= ? AND bucket_ts <= ?", start, end).
		Group(commonGroupCol).Find(&rows).Error
	return rows, err
}
