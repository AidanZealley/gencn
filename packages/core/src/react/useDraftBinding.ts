import { useState } from 'react'
import { useBoundProp } from '@json-render/react'

/** A control supplies its native edit, commit and cancel events. */
export function useDraftBinding<T>(value: T, bindingPath?: string) {
  const [, write] = useBoundProp(value, bindingPath)
  const [local, setLocal] = useState(value)
  const [draft, setDraft] = useState<{ value: T } | null>(null)

  return {
    value: draft ? draft.value : bindingPath ? value : local,
    edit: (next: T) => setDraft({ value: next }),
    commit: (next: T) => {
      if (bindingPath) write(next)
      else setLocal(next)
      setDraft(null)
    },
    cancel: () => setDraft(null),
  }
}
