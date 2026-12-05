import { useTranslation } from 'react-i18next'

import { GroupBadge } from '@/components/group-badge'
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  formatUptimePct,
  getSuccessRateTextClass,
} from '@/features/performance-metrics/lib/format'
import { cn } from '@/lib/utils'

import type { GroupStatus, RateSummary } from '../api'
import { ModelStatusTimeline, type MinuteLabel } from './model-status-timeline'

function StatusRates(props: {
  value: RateSummary
  shortWindow: number
  prominent?: boolean
}) {
  const { t } = useTranslation()
  const rates = [
    {
      label: props.prominent
        ? t('Last {{minutes}} minutes', { minutes: props.shortWindow })
        : t('{{minutes}} min', { minutes: props.shortWindow }),
      rate: props.value.short_success_rate,
    },
    {
      label: props.prominent ? t('Last hour') : t('1 h'),
      rate: props.value.window_success_rate,
    },
  ]

  return (
    <dl
      className={cn(
        'flex items-start gap-3 text-right text-xs',
        props.prominent && 'sm:gap-5'
      )}
    >
      {rates.map(({ label, rate }) => (
        <div
          key={label}
          className={cn(!props.prominent && 'flex items-baseline gap-1')}
        >
          <dt className='text-muted-foreground whitespace-nowrap'>{label}</dt>
          <dd
            className={cn(
              'font-mono font-semibold tabular-nums',
              props.prominent && 'mt-0.5 text-sm sm:text-base',
              rate == null
                ? 'text-muted-foreground'
                : getSuccessRateTextClass(rate)
            )}
          >
            {rate == null ? '—' : formatUptimePct(rate)}
          </dd>
        </div>
      ))}
    </dl>
  )
}

export function GroupStatusCard(props: {
  group: GroupStatus
  shortWindow: number
  times: readonly MinuteLabel[]
}) {
  const { t } = useTranslation()

  return (
    <Card>
      <CardHeader className='border-b'>
        <CardTitle className='flex min-w-0' role='heading' aria-level={2}>
          <GroupBadge group={props.group.group} label={props.group.name} />
        </CardTitle>
        {props.group.description && (
          <CardDescription className='min-w-0 wrap-anywhere'>
            {t(props.group.description)}
          </CardDescription>
        )}
        <CardAction>
          <StatusRates
            value={props.group}
            shortWindow={props.shortWindow}
            prominent
          />
        </CardAction>
      </CardHeader>
      <CardContent>
        {props.group.models.length === 0 ? (
          <p className='text-muted-foreground text-sm'>
            {t('No requests in the last hour')}
          </p>
        ) : (
          <ul className='flex flex-col gap-3'>
            {props.group.models.map((model) => (
              <li
                key={model.model_name}
                className='grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 md:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_auto]'
              >
                <span
                  className='truncate font-mono text-sm'
                  title={model.model_name}
                >
                  {model.model_name}
                </span>
                <ModelStatusTimeline model={model} times={props.times} />
                <StatusRates value={model} shortWindow={props.shortWindow} />
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
