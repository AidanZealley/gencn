import { useMemo, useState, useSyncExternalStore } from 'react'
import { checkData, checkSpec, type Spec } from 'gencn'
import { BookOpen } from 'lucide-react'
import { GencnLogo } from '@/components/gencn-logo'
import { ThemeToggle } from '@/components/theme-toggle'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import { catalog } from './views/catalog'
import { Controls } from './views/controls'
import { pretend, valueOf, type Approval } from './views/pretend-world'
import { specs } from './views/specs'
import { ViewCard } from './views/view-card'

const pretty = (spec: Spec) => JSON.stringify(spec, null, 2)

/** The spec as written, or why it can't render: what a host checks first. */
function read(text: string): { spec: Spec; said?: string } | { error: string } {
  let spec: Spec
  try {
    spec = JSON.parse(text)
  } catch (error) {
    return { error: String(error) }
  }
  const error = checkSpec(catalog, spec)
  if (error) return { error }
  const values = Object.fromEntries(
    Object.entries(spec.data ?? {}).map(([name, source]) => [
      name,
      valueOf(source),
    ]),
  )
  const { wrong, missing } = checkData(catalog, spec, values)
  return { spec, said: [wrong, missing].filter(Boolean).join('\n\n') }
}

type Example = keyof typeof specs
const examples = Object.keys(specs) as Example[]

/**
 * A workbench: the spec, its render, and a panel that makes things happen to
 * what it shows, side by side at desktop widths. Narrower, it stacks.
 */
export function App() {
  const [text, setText] = useState(pretty(specs.Printer))
  const result = useMemo(() => read(text), [text])
  // Each new spec is a new view. getRandomValues, unlike randomUUID, works
  // over plain HTTP, as on a LAN address.
  const key = useMemo(
    () => crypto.getRandomValues(new Uint32Array(1))[0],
    [result],
  )
  const { approval } = useSyncExternalStore(pretend.subscribe, pretend.get)
  // The example showing, if the spec is still one, unedited.
  const example = examples.find((name) => pretty(specs[name]) === text)

  return (
    <div className="flex min-h-svh flex-col lg:h-svh">
      <header className="flex min-h-14 shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b px-4 py-2">
        <GencnLogo />
        <Badge variant="secondary">Playground</Badge>
        {/* Below sm, the examples take a row of their own, under the rest. */}
        <nav className="order-last flex w-full items-center gap-1 overflow-x-auto rounded-lg bg-muted p-0.5 sm:order-none sm:ml-auto sm:w-auto">
          {examples.map((name) => (
            <button
              key={name}
              aria-pressed={example === name}
              onClick={() => setText(pretty(specs[name]))}
              className={cn(
                'flex-1 shrink-0 rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground sm:flex-none',
                example === name && 'bg-background text-foreground shadow-sm',
              )}
            >
              {name}
            </button>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-1 sm:ml-0">
          <Button
            variant="ghost"
            size="sm"
            nativeButton={false}
            render={<a href="/gencn/docs/getting-started/" target="_top" />}
          >
            <BookOpen />
            {/* The narrowest phones keep the top row to one line. */}
            <span className="max-[359px]:sr-only">Docs</span>
          </Button>
          <ThemeToggle />
        </div>
      </header>

      <main className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[minmax(0,24rem)_1fr_19rem]">
        <section className="flex h-96 flex-col border-b lg:h-auto lg:min-h-0 lg:border-r lg:border-b-0">
          <div className="flex h-10 shrink-0 items-center justify-between border-b px-4">
            <span className="font-mono text-xs text-muted-foreground">
              spec.json
            </span>
            <span
              className={cn(
                'inline-flex items-center gap-1.5 text-xs',
                'spec' in result ? 'text-muted-foreground' : 'text-destructive',
              )}
            >
              <span
                className={cn(
                  'size-1.5 rounded-full',
                  'spec' in result ? 'bg-emerald-500' : 'bg-destructive',
                )}
              />
              {'spec' in result ? 'Valid spec' : 'Invalid spec'}
            </span>
          </div>
          <Textarea
            aria-label="Spec"
            spellCheck={false}
            value={text}
            onChange={(event) => setText(event.target.value)}
            // A fixed box that scrolls, not one that grows with the spec.
            className="[field-sizing:fixed] min-h-0 flex-1 resize-none rounded-none border-0 p-4 font-mono text-xs leading-relaxed focus-visible:ring-0 md:text-xs dark:bg-transparent"
          />
        </section>

        <section className="flex min-h-0 flex-col">
          <div className="min-h-0 flex-1 overflow-auto bg-[radial-gradient(var(--border)_1px,transparent_1px)] [background-size:16px_16px] p-4 md:p-6">
            {'spec' in result ? (
              <div className="mx-auto flex max-w-md flex-col gap-4">
                <ViewCard key={key} spec={result.spec} />
                {approval && <ApprovalCard approval={approval} />}
              </div>
            ) : (
              <pre className="mx-auto max-w-3xl rounded-lg border border-destructive/30 bg-background p-4 text-xs whitespace-pre-wrap text-destructive">
                {result.error}
              </pre>
            )}
          </div>
          {'spec' in result && result.said && (
            <pre className="max-h-40 shrink-0 overflow-auto border-t p-4 text-xs whitespace-pre-wrap text-muted-foreground">
              {result.said}
            </pre>
          )}
        </section>

        <Controls />
      </main>
    </div>
  )
}

/** The app's own approval, which its host's `run` waits on. */
function ApprovalCard({ approval }: { approval: Approval }) {
  return (
    <Card size="sm" role="group" aria-label={`Allow ${approval.tool}?`}>
      <CardHeader>
        <CardTitle>Allow {approval.tool}?</CardTitle>
        <CardDescription>The view wants to make this call.</CardDescription>
      </CardHeader>
      <CardContent>
        <pre className="text-xs text-muted-foreground">
          {JSON.stringify(approval.args, null, 2)}
        </pre>
      </CardContent>
      <CardFooter className="gap-2">
        <Button size="sm" onClick={() => approval.answer(true)}>
          Allow
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() => approval.answer(false)}
        >
          Don't allow
        </Button>
      </CardFooter>
    </Card>
  )
}

export default App
