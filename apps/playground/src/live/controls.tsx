import { useId, useState, useSyncExternalStore } from 'react'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { themes, type ThemeName } from '../demo/script'
import { pretend, type Settings } from './pretend-world'

const switches: { key: keyof Settings; label: string; hint: string }[] = [
  {
    key: 'printerOffline',
    label: 'Printer off',
    hint: 'Topsail still answers, and says so.',
  },
  {
    key: 'disconnected',
    label: 'Lose the connection',
    hint: 'Nothing answers. Cards keep their last values, marked as old.',
  },
  { key: 'failing', label: 'Actions fail', hint: 'Every tool call fails.' },
  { key: 'slow', label: 'Actions are slow', hint: 'Each takes 2.5 seconds.' },
]

/** Makes things happen to the pretend printer and shopping list. */
export function Controls() {
  const { settings, calls, reads } = useSyncExternalStore(
    pretend.subscribe,
    pretend.get,
  )
  const [theme, setTheme] = useState<ThemeName>('neutral')

  return (
    <aside className="flex flex-col gap-6 text-sm">
      <Section title="Theme">
        <div className="flex flex-wrap gap-2">
          {themes.map(({ name, label }) => (
            <Button
              key={name}
              size="sm"
              variant={theme === name ? 'default' : 'outline'}
              aria-pressed={theme === name}
              onClick={() => {
                document.documentElement.dataset.theme = name
                setTheme(name)
              }}
            >
              {label}
            </Button>
          ))}
        </div>
      </Section>

      <Section title="Make things go wrong">
        {switches.map(({ key, label, hint }) => (
          <Setting
            key={key}
            label={label}
            hint={hint}
            on={settings[key]}
            onChange={(on) => pretend.set({ [key]: on })}
          />
        ))}
      </Section>

      <Section title="Someone else">
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={pretend.someoneAdds}>
            Adds an item
          </Button>
          <Button size="sm" variant="outline" onClick={pretend.someoneTicks}>
            Ticks an item
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          Shows within 10 seconds, or as soon as you change something.
        </p>
      </Section>

      <Section title={`Tool calls (${calls.length})`}>
        <ol className="flex max-h-56 flex-col gap-1 overflow-auto font-mono text-xs">
          {calls.toReversed().map((call) => (
            <li key={call.id} className="flex justify-between gap-2">
              <span className="break-all">{call.text}</span>
              <span className="text-muted-foreground">{call.result}</span>
            </li>
          ))}
        </ol>
        <p className="text-xs text-muted-foreground">
          Shopping list read {reads} times.
        </p>
      </Section>
    </aside>
  )
}

type SectionProps = { title: string; children: React.ReactNode }

function Section({ title, children }: SectionProps) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-medium">{title}</h2>
      {children}
    </section>
  )
}

type SettingProps = {
  label: string
  hint: string
  on: boolean
  onChange: (on: boolean) => void
}

function Setting({ label, hint, on, onChange }: SettingProps) {
  const id = useId()
  return (
    <div className="flex items-start justify-between gap-3">
      <label htmlFor={id} className="flex flex-col gap-0.5">
        {label}
        <span className="text-xs text-muted-foreground">{hint}</span>
      </label>
      <Switch id={id} checked={on} onCheckedChange={onChange} />
    </div>
  )
}
