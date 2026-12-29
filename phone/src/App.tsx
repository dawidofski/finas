import { useEffect, useReducer, useState, type ReactNode } from 'react'
import { changeState, Safe, type Go } from './ui'
import { current } from './bridge'
import { catchUp, today } from './run'
import { History } from './history'
import { Goals, Home, Setup } from './home'
import { Cash, Detail, Filters, Payments, Teach } from './payments'
import { IfThen, Numbers, Subs } from './stats'
import { Invested } from './invested'
import { Payers, Savings } from './savings'
import { Backup, Cats, Learned, Share, Sources } from './settings'

const TABS = [['home', 'Today', 'M4 4h16v16H4zM4 12a8 8 0 0 0 8-8M12 20a8 8 0 0 1 8-8'], ['payments', 'Payments', 'M5 6h14M5 12h14M5 18h9'], ['stats', 'Patterns', 'M5 20V11M12 20V4M19 20v-6']] as const
const TAB: Record<string, string> = { payments: 'payments', filters: 'payments', payment: 'payments', cash: 'payments', stats: 'stats', history: 'stats', ifthen: 'stats', subs: 'stats' }
const here = (): string[] => location.hash.slice(1).split('/').map((x) => { try { return decodeURIComponent(x) } catch { return x } })

export function App() {
  const [, redraw] = useReducer((n: number) => n + 1, 0)
  const [at, setAt] = useState(here)
  useEffect(() => {
    const move = (): void => { setAt(here()); scrollTo(0, 0) }
    const wake = (): void => { if (document.visibilityState === 'visible') { catchUp(); redraw() } }
    changeState.on = redraw
    addEventListener('hashchange', move); document.addEventListener('visibilitychange', wake)
    const before = window.onPhone
    window.onPhone = (what, data) => { if (what === 'new' || what === 'status') { catchUp(); redraw() } else before?.(what, data); dispatchEvent(new CustomEvent('phone', { detail: [what, data] })) }
    const dark = matchMedia('(prefers-color-scheme: dark)')
    const paint = (): void => { document.documentElement.toggleAttribute('data-dark', dark.matches) }
    wake(); paint(); dark.addEventListener('change', paint)
    return () => { removeEventListener('hashchange', move); document.removeEventListener('visibilitychange', wake); window.onPhone = before; dark.removeEventListener('change', paint) }
  }, [])
  const s = current(), day = today(), [where = 'home', id = ''] = at
  const go: Go = (to) => { location.hash = to }
  const p = { s, today: day, go }
  if (!s.set && where !== 'backup') return <Setup {...p} />
  const screens: Record<string, () => ReactNode> = {
    home: () => <Home {...p} />, goal: () => <Goals {...p} />, payments: () => <Payments {...p} />, filters: () => <Filters {...p} />, payment: () => <Detail {...p} id={id} />, teach: () => <Teach {...p} id={id} key={id} />, cash: () => <Cash {...p} />,
    stats: () => <Numbers {...p} />, history: () => <History {...p} />, ifthen: () => <IfThen {...p} />, subs: () => <Subs {...p} />, sources: () => <Sources {...p} />, learned: () => <Learned {...p} />, share: () => <Share {...p} />, cats: () => <Cats {...p} />, savings: () => <Savings {...p} />, stocks: () => <Invested {...p} />, payers: () => <Payers {...p} />, backup: () => <Backup {...p} />,
  }
  const tab = TAB[where] ?? 'home'
  return (
    <>
      <Safe key={at.join('/')}>{(() => { const Now = screens[where] ?? screens.home; return Now?.() })()}</Safe>
      {where !== 'filters' && <nav aria-label="Main">{TABS.map(([h, t, d]) => <a key={h} href={`#${h}`} className={tab === h ? 'on' : ''} aria-current={tab === h ? 'page' : undefined}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>{t}</a>)}</nav>}
    </>
  )
}
