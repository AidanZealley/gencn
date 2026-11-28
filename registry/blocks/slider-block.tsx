'use client'

import { useId } from 'react'
import { Slider } from 'gencn'
import { defineBlock, useDraftBinding } from 'gencn/react'
import { Field, FieldLabel } from '@/components/ui/field'
import { Slider as Range } from '@/components/ui/slider'

/** Base UI reports one thumb's value as a number or a one-item list. */
const single = (value: number | readonly number[]) =>
  Array.isArray(value) ? (value[0] ?? 0) : (value as number)

export const sliderBlock = defineBlock(
  Slider,
  function SliderBlock({ props, bindings, emit }) {
    const id = useId()
    const min = props.min ?? 0
    const max = props.max ?? 100
    const { value, edit, commit, cancel } = useDraftBinding(
      props.value ?? min,
      bindings?.value,
    )

    return (
      <Field data-disabled={props.disabled}>
        <div className="flex items-baseline justify-between gap-2">
          <FieldLabel htmlFor={id}>{props.label}</FieldLabel>
          <output
            htmlFor={id}
            className="text-sm text-muted-foreground tabular-nums"
          >
            {value}
            {props.unit}
          </output>
        </div>
        <Range
          id={id}
          min={min}
          max={max}
          step={props.step ?? 1}
          value={[value]}
          disabled={props.disabled}
          onValueChange={(next) => edit(single(next))}
          onValueCommitted={(next, { event }) => {
            if (
              event.type === 'pointercancel' ||
              event.type === 'touchcancel'
            ) {
              cancel()
              return
            }
            commit(single(next))
            emit('change')
          }}
        />
      </Field>
    )
  },
)
