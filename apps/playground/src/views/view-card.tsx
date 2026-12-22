import type { SourceStatus, Spec } from 'gencn'
import { useGencnView } from 'gencn/react'
import { cn } from '@/lib/utils'
import { blocks } from './blocks'
import { host } from './pretend-world'

const clock = (at: number) => new Date(at).toLocaleTimeString()

/** The app's own words for how current a view is. */
function said(statuses: SourceStatus[]) {
  const old = statuses.find((status) => status.kind === 'stale')
  if (old) return `${old.problem} Last updated at ${clock(old.at)}.`
  const failed = statuses.find((status) => status.kind === 'failed')
  if (failed) return failed.problem
  if (statuses.some((status) => status.kind === 'loading')) return 'Loading…'
  return 'Live'
}

/** A view drawn by the app on gencn's hook, with how current it is. */
export function ViewCard({ spec }: { spec: Spec }) {
  const { ref, view, sources } = useGencnView(spec, { blocks, host })
  const statuses = Object.values(sources)
  const live = statuses.every((status) => status.kind === 'live')
  const old = statuses.some(
    (status) => status.kind === 'stale' || status.kind === 'failed',
  )

  return (
    <div ref={ref} className="flex flex-col gap-2">
      <div className={cn('transition-opacity', old && 'opacity-50')}>
        {view}
      </div>
      {statuses.length > 0 && (
        <p
          role="status"
          className="flex items-center gap-1.5 text-xs text-muted-foreground"
        >
          <span
            aria-hidden
            className={cn(
              'size-1.5 shrink-0 rounded-full',
              live && 'bg-emerald-500',
              old && 'bg-destructive',
              !live && !old && 'bg-muted-foreground',
            )}
          />
          {said(statuses)}
        </p>
      )}
    </div>
  )
}
