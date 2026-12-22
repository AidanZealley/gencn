import { useId, useState } from 'react'
import type { BaseComponentProps } from '@json-render/react'
import { Slider } from '@/components/ui/slider'
import { emitValue, useControl } from '../engine'
import { Problem } from './problem'

type SliderProps = {
  label: string
  value?: number | null
  min?: number
  max?: number
  step?: number
  unit?: string
}

/** Base UI reports one thumb's value as a number or a one-item list. */
const single = (value: number | readonly number[]) =>
  typeof value === 'number' ? value : (value[0] ?? 0)

export function SliderBlock({ props, emit }: BaseComponentProps<SliderProps>) {
  const id = useId()
  const min = props.min ?? 0
  const missing = props.value == null
  const { value, ask, problem } = useControl(props.value ?? min, (next) =>
    emitValue(emit, 'change', next),
  )
  // Where the thumb is while it's held, whatever the source says meanwhile.
  const [held, setHeld] = useState<number>()
  const position = held ?? value

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <label id={id} className="font-medium">
          {props.label}
        </label>
        <output className="text-muted-foreground tabular-nums">
          {missing ? '—' : `${position}${props.unit ?? ''}`}
        </output>
      </div>
      <Slider
        aria-labelledby={id}
        min={min}
        max={props.max ?? 100}
        step={props.step ?? 1}
        value={[missing ? min : position]}
        disabled={missing}
        onValueChange={(next) => setHeld(single(next))}
        onValueCommitted={(next, { event }) => {
          setHeld(undefined)
          const cancelled =
            event.type === 'pointercancel' || event.type === 'touchcancel'
          if (!cancelled) ask(single(next))
        }}
      />
      <Problem>{problem}</Problem>
    </div>
  )
}
