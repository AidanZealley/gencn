import { useState } from 'react'
import type { BaseComponentProps } from '@json-render/react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { emitValue, problemOf } from '../engine'
import { Problem } from './problem'

type TextEntryProps = { label: string; submitLabel?: string }

/**
 * Text sent with Enter or its button. It empties at once, ready for the
 * next, and gives the text back if sending fails and nothing's been typed.
 */
export function TextEntryBlock({
  props,
  emit,
}: BaseComponentProps<TextEntryProps>) {
  const [text, setText] = useState('')
  const [problem, setProblem] = useState<string>()

  const submit = async () => {
    const value = text.trim()
    if (!value) return
    setText('')
    setProblem(undefined)
    try {
      await emitValue(emit, 'submit', value)
    } catch (error) {
      setText((typed) => typed || value)
      setProblem(problemOf(error))
    }
  }

  return (
    <form
      className="flex flex-col gap-1"
      onSubmit={(event) => {
        event.preventDefault()
        void submit()
      }}
    >
      <div className="flex gap-2">
        <Input
          aria-label={props.label}
          placeholder={props.label}
          value={text}
          onChange={(event) => setText(event.currentTarget.value)}
        />
        <Button type="submit" variant="secondary">
          {props.submitLabel ?? 'Add'}
        </Button>
      </div>
      <Problem>{problem}</Problem>
    </form>
  )
}
