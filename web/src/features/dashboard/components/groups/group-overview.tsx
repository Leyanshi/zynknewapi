import { useQuery } from '@tanstack/react-query'
import { Activity, Layers, RefreshCw, Zap } from 'lucide-react'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import {
  StaticDataTable,
  type StaticDataTableColumn,
} from '@/components/data-table'
import { EmptyState } from '@/components/empty-state'
import { ErrorState } from '@/components/error-state'
import { GroupBadge } from '@/components/group-badge'
import { LoadingState } from '@/components/loading-state'
import { StatusBadge } from '@/components/status-badge'
import { Button } from '@/components/ui/button'
import {
  formatLatency,
  formatThroughput,
  getSuccessRateTextClass,
} from '@/features/performance-metrics/lib/format'
import { toIntlLocale } from '@/i18n/languages'
import { formatCompactNumber, formatNumber, formatPercent } from '@/lib/format'
import { groupNameCollator } from '@/lib/group-labels'
import { calculateCacheRate } from '@/lib/token-cache'
import { useAuthStore } from '@/stores/auth-store'

import { getGroupOverview } from '../../api'
import type { GroupOverviewRow } from '../../types'
import { StatCard } from '../ui/stat-card'

const REFRESH_INTERVAL = 60_000
const EMPTY_GROUPS: GroupOverviewRow[] = []

function GroupMetrics(props: { metrics: [label: string, value: string][] }) {
  return (
    <dl className='space-y-1 text-xs'>
      {props.metrics.map(([label, value]) => (
        <div key={label} className='flex justify-between gap-4'>
          <dt className='text-muted-foreground'>{label}</dt>
          <dd className='font-medium tabular-nums'>{value}</dd>
        </div>
      ))}
    </dl>
  )
}

export function GroupOverview() {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const sessionId = useAuthStore((state) => state.auth.session?.sid)
  const query = useQuery({
    queryKey: ['dashboard', 'group-overview', sessionId],
    queryFn: ({ signal }) => getGroupOverview(signal),
    enabled: Boolean(sessionId),
    refetchInterval: REFRESH_INTERVAL,
    meta: { errorToast: false },
  })
  const data = query.data
  const groups = useMemo(() => {
    const collator = groupNameCollator(locale)
    return [...(data?.groups ?? EMPTY_GROUPS)].sort(
      (left, right) =>
        collator.compare(left.name || left.group, right.name || right.group) ||
        left.group.localeCompare(right.group)
    )
  }, [data?.groups, locale])

  if (query.isError) {
    return (
      <ErrorState
        title={t('Failed to query statistics')}
        onRetry={() => void query.refetch()}
      />
    )
  }
  if (!data) return <LoadingState />
  if (groups.length === 0) return <EmptyState title={t('No data available')} />

  const total = groups.reduce(
    (summary, group) => ({
      routed: summary.routed + Number(group.enabled_channels > 0),
      tokens: summary.tokens + group.tokens,
      requests: summary.requests + group.requests,
      rpm: summary.rpm + group.rpm,
      tpm: summary.tpm + group.tpm,
    }),
    { routed: 0, tokens: 0, requests: 0, rpm: 0, tpm: 0 }
  )
  const number = (value: number) => formatNumber(value, locale)
  const compact = (value: number) => formatCompactNumber(value, locale)
  const columns: StaticDataTableColumn<GroupOverviewRow>[] = [
    {
      id: 'group',
      header: t('Group'),
      cell: (row) => <GroupBadge group={row.group} label={row.name} />,
    },
    {
      id: 'routing',
      header: t('Status'),
      cell: (row) => (
        <div className='space-y-2'>
          <StatusBadge
            variant={row.enabled_channels > 0 ? 'success' : 'neutral'}
            label={
              row.enabled_channels > 0
                ? t('Routes enabled')
                : t('No enabled routes')
            }
            showDot
          />
          <GroupMetrics
            metrics={[
              [t('Channels'), number(row.enabled_channels)],
              [t('Models'), number(row.enabled_models)],
            ]}
          />
        </div>
      ),
    },
    {
      id: 'live',
      header: t('Live traffic'),
      cell: (row) => (
        <GroupMetrics
          metrics={[
            [t('RPM'), number(row.rpm)],
            [t('TPM'), number(row.tpm)],
          ]}
        />
      ),
    },
    {
      id: 'usage',
      header: t('Usage'),
      cell: (row) => (
        <GroupMetrics
          metrics={[
            [t('Requests'), number(row.requests)],
            [t('Total Tokens'), number(row.tokens)],
          ]}
        />
      ),
    },
    {
      id: 'cache',
      header: t('Cache'),
      cell: (row) => (
        <GroupMetrics
          metrics={[
            [
              t('Cache Rate'),
              row.tokens + row.cache_write_tokens + row.cache_read_tokens > 0
                ? formatPercent(
                    calculateCacheRate(
                      row.tokens,
                      0,
                      row.cache_write_tokens,
                      row.cache_read_tokens
                    ),
                    locale
                  )
                : '—',
            ],
            [t('Cache Read'), number(row.cache_read_tokens)],
            [t('Cache Creation'), number(row.cache_write_tokens)],
          ]}
        />
      ),
    },
    {
      id: 'health',
      header: t('Performance'),
      cell: (row) =>
        row.health ? (
          <div className='space-y-2'>
            <span className={getSuccessRateTextClass(row.health.success_rate)}>
              {t('Success rate')}:{' '}
              {formatPercent(row.health.success_rate, locale)}
            </span>
            <GroupMetrics
              metrics={[
                [t('Samples'), number(row.health.samples)],
                [t('Failures'), number(row.health.failures)],
              ]}
            />
          </div>
        ) : (
          <span className='text-muted-foreground text-xs'>{t('No data')}</span>
        ),
    },
    {
      id: 'speed',
      header: t('Latency & throughput'),
      cell: (row) => (
        <GroupMetrics
          metrics={[
            [
              t('Average latency'),
              row.health ? formatLatency(row.health.avg_latency_ms) : '—',
            ],
            [
              t('Average TTFT'),
              row.health?.avg_ttft_ms != null
                ? formatLatency(row.health.avg_ttft_ms)
                : '—',
            ],
            [
              t('Throughput short'),
              row.health?.avg_tps != null
                ? formatThroughput(row.health.avg_tps)
                : '—',
            ],
          ]}
        />
      ),
    },
  ]
  const timeFormat = new Intl.DateTimeFormat(locale, {
    dateStyle: 'short',
    timeStyle: 'short',
  })

  return (
    <div className='space-y-4'>
      <div className='grid gap-3 sm:grid-cols-3'>
        <StatCard
          title={t('Groups')}
          value={number(groups.length)}
          description={t('Groups with enabled routes: {{total}}', {
            total: number(total.routed),
          })}
          icon={Layers}
          compactMobile
        />
        <StatCard
          title={t('Total Tokens')}
          value={compact(total.tokens)}
          description={t('Usage')}
          icon={Activity}
          details={[{ label: t('Requests'), value: number(total.requests) }]}
          compactMobile
        />
        <StatCard
          title={t('Live traffic')}
          value={`${compact(total.rpm)} ${t('RPM')}`}
          description={t('Last 60 seconds')}
          icon={Zap}
          details={[{ label: t('TPM'), value: number(total.tpm) }]}
          compactMobile
        />
      </div>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <p className='text-muted-foreground text-xs'>
          {t('Usage and performance: {{start}} – {{end}}', {
            start: timeFormat.format(data.window_start * 1000),
            end: timeFormat.format(data.updated_at * 1000),
          })}
        </p>
        <Button
          variant='outline'
          size='sm'
          disabled={query.isFetching}
          onClick={() => void query.refetch()}
        >
          <RefreshCw aria-hidden='true' />
          {t('Refresh')}
        </Button>
      </div>
      <StaticDataTable
        columns={columns}
        data={groups}
        getRowKey={(row) => row.group}
        tableClassName='min-w-[64rem]'
      />
      <p className='text-muted-foreground text-xs'>
        {t(
          'Live traffic uses billing logs from the last 60 seconds. Usage and cache figures use hourly exports; performance reflects recorded samples, not uptime.'
        )}
      </p>
      {!data.usage_recording && (
        <p className='text-muted-foreground text-xs'>
          {t('Usage export is disabled. Recent activity may be missing.')}
        </p>
      )}
      {!data.consume_logging && (
        <p className='text-muted-foreground text-xs'>
          {t('Billing logs are disabled. Live traffic may be incomplete.')}
        </p>
      )}
    </div>
  )
}
