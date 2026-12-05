import { useQuery } from '@tanstack/react-query'
import { Activity } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { EmptyState } from '@/components/empty-state'
import { ErrorState } from '@/components/error-state'
import { GroupVendorFilter } from '@/components/group-vendor-filter'
import { PublicLayout } from '@/components/layout'
import { Skeleton } from '@/components/ui/skeleton'
import { getSuccessRateDotClass } from '@/features/performance-metrics/lib/format'
import { toIntlLocale } from '@/i18n/languages'
import { groupNameCollator } from '@/lib/group-labels'
import {
  GROUP_VENDORS,
  isGroupVendor,
  type GroupVendor,
} from '@/lib/group-vendors'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth-store'

import { getServiceStatus, type GroupStatus } from './api'
import { GroupStatusCard } from './components/group-status-card'

const EMPTY_GROUPS: GroupStatus[] = []
const UPDATE_INTERVAL = 60_000

export function ServiceStatus() {
  return (
    <PublicLayout showMainContainer={false}>
      <ServiceStatusContent />
    </PublicLayout>
  )
}

export function ServiceStatusContent() {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const sessionId = useAuthStore((state) => state.auth.session?.sid)
  const [selection, setSelection] = useState<GroupVendor | null>()
  const status = useQuery({
    queryKey: ['service-status', sessionId],
    queryFn: ({ signal }) => getServiceStatus(signal),
    enabled: Boolean(sessionId),
    refetchInterval: UPDATE_INTERVAL,
    meta: { errorToast: false },
  })
  const data = status.isError ? undefined : status.data
  const groups = useMemo(() => {
    const collator = groupNameCollator(locale)
    return [...(data?.groups ?? EMPTY_GROUPS)].sort(
      (left, right) =>
        collator.compare(left.name || left.group, right.name || right.group) ||
        left.group.localeCompare(right.group)
    )
  }, [data, locale])
  const vendorsWithData = new Set(
    groups.map((group) =>
      isGroupVendor(group.vendor) ? group.vendor : 'other'
    )
  )
  const available = GROUP_VENDORS.filter((vendor) =>
    vendorsWithData.has(vendor.value)
  ).map((vendor) => vendor.value)
  const hasVendors = groups.some((group) => isGroupVendor(group.vendor))
  const defaultVendor = available.includes('openai') ? 'openai' : available[0]
  let selectedVendor: GroupVendor | undefined
  if (selection !== null) {
    selectedVendor =
      selection && vendorsWithData.has(selection) ? selection : defaultVendor
  }
  const visible =
    hasVendors && selectedVendor
      ? groups.filter(
          (group) =>
            (isGroupVendor(group.vendor) ? group.vendor : 'other') ===
            selectedVendor
        )
      : groups
  const windowStart = data?.window_start
  const bucketSeconds = data?.bucket_seconds
  const slots = groups[0]?.models[0]?.minutes.length ?? 0
  const times = useMemo(() => {
    if (windowStart == null || bucketSeconds == null) return []
    const formatter = new Intl.DateTimeFormat(locale, {
      hour: '2-digit',
      minute: '2-digit',
    })
    return Array.from({ length: slots }, (_, slot) => {
      const timestamp = (windowStart + slot * bucketSeconds) * 1000
      return { timestamp, label: formatter.format(timestamp) }
    })
  }, [locale, windowStart, bucketSeconds, slots])
  const legend = [
    { label: '100%', color: getSuccessRateDotClass(100) },
    { label: t('90% or more'), color: getSuccessRateDotClass(90) },
    { label: t('70% or more'), color: getSuccessRateDotClass(70) },
    { label: t('Below 70%'), color: getSuccessRateDotClass(0) },
    { label: t('No requests'), color: 'bg-muted' },
  ]

  return (
    <main className='mx-auto flex w-full max-w-[1280px] flex-col gap-6 px-3 pt-16 pb-10 sm:px-6 sm:pt-20 sm:pb-12 xl:px-8'>
      <header className='flex flex-col gap-3'>
        <h1 className='text-2xl font-semibold tracking-tight sm:text-3xl'>
          {t('Service Status')}
        </h1>
        <p className='text-muted-foreground max-w-3xl text-sm'>
          {t(
            'Request success rates per minute over the last hour, by group and model. Failures caused by the request itself, such as invalid parameters, insufficient balance, local rate limits or content moderation, do not count.'
          )}
        </p>
        <div className='text-muted-foreground flex flex-wrap items-center gap-x-5 gap-y-2 text-xs'>
          {data && (
            <time dateTime={new Date(status.dataUpdatedAt).toISOString()}>
              {t('Updated at {{time}}', {
                time: new Intl.DateTimeFormat(locale, {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                }).format(status.dataUpdatedAt),
              })}
            </time>
          )}
          <ul className='flex flex-wrap items-center gap-x-3 gap-y-1'>
            {legend.map(({ label, color }) => (
              <li key={label} className='flex items-center gap-1.5'>
                <span
                  className={cn('size-2.5 rounded-[2px]', color)}
                  aria-hidden='true'
                />
                {label}
              </li>
            ))}
          </ul>
        </div>
      </header>
      {status.isPending && <Skeleton className='h-48 w-full rounded-xl' />}
      {status.isError && (
        <ErrorState
          title={t('Unable to load service status')}
          onRetry={() => void status.refetch()}
        />
      )}
      {data &&
        (groups.length === 0 ? (
          <EmptyState
            icon={Activity}
            title={t('No requests in the last hour')}
            bordered
          />
        ) : (
          <div className='flex flex-col gap-4'>
            {hasVendors && (
              <GroupVendorFilter
                compact
                vendors={available}
                value={selectedVendor}
                onChange={(vendor) => setSelection(vendor ?? null)}
              />
            )}
            {visible.map((group) => (
              <GroupStatusCard
                key={group.group}
                group={group}
                shortWindow={data.short_window_minutes}
                times={times}
              />
            ))}
          </div>
        ))}
    </main>
  )
}
