'use client'

import { useId } from 'react'
import { Checkbox } from 'gencn'
import { defineBlock, useControl } from 'gencn/react'
import { Checkbox as Box } from '@/components/ui/checkbox'
import { FieldError } from '@/components/ui/field'
import { cn } from '@/lib/utils'

export const checkboxBlock = defineBlock(
  Checkbox,
  function CheckboxBlock(block) {
    const { props } = block
    const id = useId()
    const { value, set, problem } = useControl(block, 'checked', (on) => [
      on ? 'turnOn' : 'turnOff',
      'change',
    ])
    const description = props.description?.trim()

    return (
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-3">
          <Box
            id={id}
            checked={value ?? false}
            disabled={props.disabled || value === null || value === undefined}
            onCheckedChange={(next) => set(next === true)}
          />
          <label
            htmlFor={id}
            className={cn(
              'flex-1 text-sm transition-colors',
              value && 'text-muted-foreground line-through',
            )}
          >
            {props.label ?? '—'}
          </label>
          {description && (
            <span className="text-xs text-muted-foreground">{description}</span>
          )}
        </div>
        <FieldError>{problem}</FieldError>
      </div>
    )
  },
)
