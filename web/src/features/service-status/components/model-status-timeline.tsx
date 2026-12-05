import { useId, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { useTranslation } from 'react-i18next'

import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import {
  formatUptimePct,
  getSuccessRateDotClass,
} from '@/features/performance-metrics/lib/format'
import { cn } from '@/lib/utils'

import type { ModelStatus } from '../api'

export type MinuteLabel = { timestamp: number; label: string }

export function ModelStatusTimeline(props: {
  model: ModelStatus
  times: readonly MinuteLabel[]
}) {
  const { t } = useTranslation()
  const triggerId = useId()
  const [inspected, setInspected] = useState<number | null>(null)
  const last = props.model.minutes.length - 1
  const active = Math.min(inspected ?? last, last)
  const rate = props.model.minutes[active]
  const outcome =
    rate == null
      ? t('No requests')
      : `${t('Success rate')} ${formatUptimePct(rate)}`
  const detail = `${props.times[active].label} · ${outcome}`

  function inspectPointer(event: PointerEvent<HTMLElement>) {
    const slot = (event.target as HTMLElement).dataset.minute
    if (slot !== undefined) setInspected(Number(slot))
  }

  function inspectKeyboard(event: KeyboardEvent<HTMLElement>) {
    let next = active
    switch (event.key) {
      case 'Escape':
        setInspected(null)
        return
      case 'ArrowLeft':
      case 'ArrowDown':
        next--
        break
      case 'ArrowRight':
      case 'ArrowUp':
        next++
        break
      case 'Home':
        next = 0
        break
      case 'End':
        next = last
        break
      default:
        return
    }
    event.preventDefault()
    setInspected(Math.max(0, Math.min(next, last)))
  }

  return (
    <Tooltip open={inspected !== null} triggerId={triggerId}>
      <TooltipTrigger
        id={triggerId}
        render={
          <div
            role='slider'
            aria-label={t('Minute-by-minute success rate for {{model}}', {
              model: props.model.model_name,
            })}
            aria-valuemin={0}
            aria-valuemax={last}
            aria-valuenow={active}
            aria-valuetext={detail}
            tabIndex={0}
            className='focus-visible:ring-ring col-span-2 row-start-2 flex h-6 w-full min-w-0 gap-px rounded-sm outline-none focus-visible:ring-2 md:col-span-1 md:row-start-auto'
            onKeyDown={inspectKeyboard}
            onBlur={() => setInspected(null)}
            onPointerOver={inspectPointer}
            onPointerDown={inspectPointer}
            onPointerLeave={(event) => {
              if (event.pointerType !== 'touch') setInspected(null)
            }}
          />
        }
      >
        {props.times.map(({ timestamp }, slot) => {
          const minute = props.model.minutes[slot]
          return (
            <span
              key={timestamp}
              aria-hidden='true'
              data-minute={slot}
              className={cn(
                'min-w-0 flex-1 rounded-[2px]',
                minute == null ? 'bg-muted' : getSuccessRateDotClass(minute),
                slot === inspected && 'outline-foreground outline-1'
              )}
            />
          )
        })}
      </TooltipTrigger>
      <TooltipContent role='tooltip'>{detail}</TooltipContent>
    </Tooltip>
  )
}
