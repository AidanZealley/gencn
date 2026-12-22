'use client'

import { useEffect } from 'react'
import type { Host, SourceStatus, Spec } from 'gencn'
import { useGencnView, type ViewBlocks } from 'gencn/react'
import { cn } from '@/lib/utils'

const clock = (at: number) => new Date(at).toLocaleTimeString()

/** How current a view is, by its worst source: the words are yours to edit. */
function statusOf(sources: SourceStatus[]) {
  const stale = sources.find((source) => source.kind === 'stale')
  if (stale) {
    return {
      kind: 'lost',
      text: `${stale.problem} Last updated at ${clock(stale.at)}.`,
    }
  }
  const failed = sources.find((source) => source.kind === 'failed')
  if (failed) return { kind: 'lost', text: failed.problem }
  return sources.some((source) => source.kind === 'loading')
    ? { kind: 'loading', text: 'Loading…' }
    : { kind: 'live', text: 'Live' }
}

export type ViewProps = {
  spec: Spec
  /** Your `createBlocks(catalog, [...])`. */
  blocks: ViewBlocks
  host: Host
  className?: string
}

/**
 * A generated view, and how current it is. Edit it, or build your own on
 * `useGencnView`, which gives you the same parts.
 */
export function View({ spec, blocks, host, className }: ViewProps) {
  const { ref, view, sources, problem } = useGencnView(spec, { blocks, host })
  // Written for whoever made the spec, not the person looking at it.
  useEffect(() => {
    if (problem !== undefined) console.error(problem)
  }, [problem])
  if (problem !== undefined) {
    return (
      <p role="alert" className={cn('text-sm text-destructive', className)}>
        This view can't be shown.
      </p>
    )
  }

  const statuses = Object.values(sources)
  const { kind, text } = statusOf(statuses)
  return (
    <div ref={ref} className={cn('flex flex-col gap-2', className)}>
      <div
        className={cn('transition-opacity', kind === 'lost' && 'opacity-50')}
      >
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
              'size-1.5 shrink-0 rounded-full bg-muted-foreground',
              kind === 'live' && 'bg-emerald-500',
              kind === 'lost' && 'bg-destructive',
            )}
          />
          {text}
        </p>
      )}
    </div>
  )
}
