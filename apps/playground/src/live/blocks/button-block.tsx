import type { BaseComponentProps } from '@json-render/react'
import { Button } from '@/components/ui/button'
import { usePress } from '../engine'
import { Problem } from './problem'

type ButtonProps = {
  label: string
  variant?: 'default' | 'secondary' | 'outline' | 'destructive'
}

export function ButtonBlock({ props, emit }: BaseComponentProps<ButtonProps>) {
  const { press, running, problem } = usePress(emit, 'press')
  return (
    <div className="flex flex-col items-start gap-1">
      <Button
        type="button"
        variant={props.variant ?? 'default'}
        aria-busy={running}
        className="aria-busy:opacity-60"
        onClick={() => void press()}
      >
        {props.label}
      </Button>
      <Problem>{problem}</Problem>
    </div>
  )
}
