import type { BaseComponentProps } from '@json-render/react'
import { Progress } from '@/components/ui/progress'

type ProgressProps = {
  label?: string
  /** From 0 to 1. */
  value?: number | null
}

export function ProgressBlock({ props }: BaseComponentProps<ProgressProps>) {
  const percent = props.value == null ? null : Math.round(props.value * 100)
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="truncate">{props.label ?? '—'}</span>
        <span className="text-muted-foreground tabular-nums">
          {percent === null ? '—' : `${percent}%`}
        </span>
      </div>
      <Progress aria-label={props.label ?? 'Progress'} value={percent ?? 0} />
    </div>
  )
}
