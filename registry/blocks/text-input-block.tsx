'use client'

import { useId, useState } from 'react'
import { TextInput } from 'gencn'
import { defineBlock, useAction, useControl } from 'gencn/react'
import { Button } from '@/components/ui/button'
import { Field, FieldError, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'

export const textInputBlock = defineBlock(
  TextInput,
  function TextInputBlock(block) {
    const { props, bindings } = block
    const id = useId()
    const field = useControl(block, 'value')
    const { run, problem } = useAction(block, 'submit')
    const [typed, setTyped] = useState(props.value ?? '')

    // A field of a form: a Button elsewhere sends it.
    if (bindings?.value) {
      return (
        <Field data-disabled={props.disabled}>
          <FieldLabel htmlFor={id}>{props.label}</FieldLabel>
          <Input
            id={id}
            value={field.value ?? ''}
            placeholder={props.placeholder}
            disabled={props.disabled}
            onChange={(event) => field.set(event.currentTarget.value)}
          />
        </Field>
      )
    }

    // Empties at once, ready for the next. If sending fails, the text comes
    // back, unless something else has been typed.
    const submit = async () => {
      const text = typed.trim()
      if (!text) return
      setTyped('')
      if (!(await run(text))) setTyped((now) => now || text)
    }

    return (
      <form
        className="flex flex-col gap-1"
        onSubmit={(event) => {
          event.preventDefault()
          void submit()
        }}
      >
        <div className="flex items-center gap-2">
          <Input
            aria-label={props.label}
            value={typed}
            placeholder={props.placeholder ?? props.label}
            disabled={props.disabled}
            onChange={(event) => setTyped(event.currentTarget.value)}
          />
          <Button type="submit" variant="secondary" disabled={props.disabled}>
            {props.submitLabel ?? 'Add'}
          </Button>
        </div>
        <FieldError>{problem}</FieldError>
      </form>
    )
  },
)
