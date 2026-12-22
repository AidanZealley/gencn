import { useId } from 'react'
import type { BaseComponentProps } from '@json-render/react'
import { Checkbox } from '@/components/ui/checkbox'
import { cn } from '@/lib/utils'
import { emitValue, useControl } from '../engine'
import { Problem } from './problem'

type CheckboxProps = {
  label: string
  description?: string
  checked?: boolean | null
}

export function CheckboxBlock({
  props,
  emit,
}: BaseComponentProps<CheckboxProps>) {
  const id = useId()
  const { value, ask, problem } = useControl(props.checked ?? false, (next) =>
    emitValue(emit, 'change', next),
  )
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-3">
        <Checkbox
          id={id}
          checked={value}
          disabled={props.checked == null}
          onCheckedChange={ask}
        />
        <label
          htmlFor={id}
          className={cn(
            'flex-1 text-sm transition-colors',
            value && 'text-muted-foreground line-through',
          )}
        >
          {props.label}
        </label>
        {props.description?.trim() && (
          <span className="text-xs text-muted-foreground">
            {props.description}
          </span>
        )}
      </div>
      <Problem>{problem}</Problem>
    </div>
  )
}
