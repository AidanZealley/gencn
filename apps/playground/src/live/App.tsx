import { GencnLogo } from '@/components/gencn-logo'
import { ThemeToggle } from '@/components/theme-toggle'
import { Badge } from '@/components/ui/badge'
import { Controls } from './controls'
import { LiveCard } from './live-card'
import { specs } from './specs'

/** A prototype of live views: two cards, and a panel to disturb them. */
export function App() {
  return (
    <div className="min-h-svh">
      <header className="flex h-14 items-center gap-3 border-b px-4">
        <GencnLogo />
        <Badge variant="secondary">Live prototype</Badge>
        <div className="ml-auto">
          <ThemeToggle />
        </div>
      </header>
      <main className="mx-auto grid max-w-6xl gap-8 p-4 md:grid-cols-[1fr_18rem] md:p-8">
        <div className="grid min-w-0 content-start gap-8 lg:grid-cols-2">
          <LiveCard spec={specs.printer} note="Pushed by the printer" />
          <LiveCard spec={specs.shopping} note="Read every 10 seconds" />
        </div>
        <Controls />
      </main>
    </div>
  )
}
