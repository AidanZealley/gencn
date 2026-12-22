import type { ComponentRegistry } from '@json-render/react'
import { badgeBlock } from '@/components/generative/badge-block'
import { cardBlock } from '@/components/generative/card-block'
import { gridBlock } from '@/components/generative/grid-block'
import { stackBlock } from '@/components/generative/stack-block'
import { statBlock } from '@/components/generative/stat-block'
import { ButtonBlock } from './button-block'
import { CheckboxBlock } from './checkbox-block'
import { ProgressBlock } from './progress-block'
import { SliderBlock } from './slider-block'
import { TextEntryBlock } from './text-entry-block'

// The blocks that only show things are the registry's, unchanged; the ones
// here replace its controls. json-render hands a component the element.
const views = {
  Badge: badgeBlock.view,
  Card: cardBlock.view,
  Grid: gridBlock.view,
  Stack: stackBlock.view,
  Stat: statBlock.view,
  Button: ButtonBlock,
  Checkbox: CheckboxBlock,
  Progress: ProgressBlock,
  Slider: SliderBlock,
  TextEntry: TextEntryBlock,
}

export const registry = Object.fromEntries(
  Object.entries(views).map(([name, view]) => {
    // Each block types its own props; the spec isn't checked in this prototype.
    const View = view as unknown as React.ComponentType<Record<string, unknown>>
    return [
      name,
      ({ element, ...rest }: { element: { props: unknown } }) => (
        <View {...rest} props={element.props} />
      ),
    ]
  }),
) as unknown as ComponentRegistry
