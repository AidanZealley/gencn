import { useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { registry } from './blocks/registry'
import { useLiveView, type LiveSpec, type SourceStatus } from './engine'
import { host } from './pretend-world'

const clock = (at: number) => new Date(at).toLocaleTimeString()

/** The app's own words for how current a card is. */
function said(statuses: SourceStatus[]) {
  const old = statuses.find((status) => status.kind === 'stale')
  if (old) return `${old.problem} Last updated at ${clock(old.at)}.`
  const failed = statuses.find((status) => status.kind === 'failed')
  if (failed) return failed.problem
  if (statuses.some((status) => status.kind === 'loading')) return 'Loading…'
  return 'Live'
}

export function LiveCard({ spec, note }: { spec: LiveSpec; note: string }) {
  const { ref, view, statuses } = useLiveView(spec, { host, registry })
  const [showSpec, setShowSpec] = useState(false)
  const list = Object.values(statuses)
  const live = list.every((status) => status.kind === 'live')
  const old = list.some(
    (status) => status.kind === 'stale' || status.kind === 'failed',
  )

  return (
    <section ref={ref} className="flex min-w-0 flex-col gap-2">
      <div className={cn('transition-opacity', old && 'opacity-50')}>
        {view}
      </div>
      <div className="flex min-h-7 items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5" role="status" title={note}>
          <span
            aria-hidden
            className={cn(
              'size-1.5 shrink-0 rounded-full',
              live
                ? 'bg-emerald-500'
                : old
                  ? 'bg-destructive'
                  : 'bg-muted-foreground',
            )}
          />
          {said(list)}
        </span>
        <Button
          size="xs"
          variant="ghost"
          aria-expanded={showSpec}
          onClick={() => setShowSpec(!showSpec)}
        >
          <ChevronRight className={cn(showSpec && 'rotate-90')} />
          Spec
        </Button>
      </div>
      {showSpec && (
        <pre className="max-h-96 overflow-auto rounded-lg border bg-muted/40 p-3 text-xs">
          {JSON.stringify(spec, null, 2)}
        </pre>
      )}
    </section>
  )
}
