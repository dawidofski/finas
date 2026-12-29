import { Component, type ReactNode } from 'react'
import { formatEur } from '../../src/lib/money'
import { change } from './bridge'
import { recurs, type Payment, type State } from './model'
import { show } from './run'
import { Icon } from './tile'

export type Go = (to: string) => void
export interface Screen { s: State; today: string; go: Go }
export const changeState = { on: (): void => {} }
/** Saves a change made on a screen, redraws it, and keeps the widgets in step. */
export function save(f: (s: State) => State): void {
  change(f); show(); changeState.on()
}

/** 12,30 € in full, 12 € when whole euros are enough. */
export const eur = (cents: number, whole = false): string => (whole ? formatEur(Math.round(cents / 100) * 100).replace(/,00/, '') : formatEur(Math.round(cents)))
/** Another currency than the euro is shown as it is, with its code. */
export const inCurrency = (cents: number, code: string | null): string => (code === null || code === 'EUR' ? eur(cents) : `${eur(cents).replace(/\s*€/, '')} ${code}`)
const D = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const M = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export const weekday = (iso: string): string => D[new Date(`${iso}T00:00:00Z`).getUTCDay()] ?? ''
export const month = (iso: string): string => M[Number(iso.slice(5, 7)) - 1] ?? ''
export const date = (iso: string): string => `${Number(iso.slice(8, 10))} ${month(iso)}`

/** If a screen breaks, the rest of the app and the payments are still there. */
export class Safe extends Component<{ children: ReactNode }, { broken: string | null }> {
  override state = { broken: null as string | null }
  static getDerivedStateFromError(e: unknown): { broken: string } { return { broken: e instanceof Error ? e.message : String(e) } }
  override render(): ReactNode {
    return this.state.broken === null ? this.props.children : <><div className="top"><h1>This screen broke</h1></div><p>Your payments are safe on the phone. Go to another screen, or tell Claude this:</p><p className="soft sm" style={{ marginTop: 10 }}>{this.state.broken}</p></>
  }
}
export const Num = ({ children, size }: { children: ReactNode; size: number }) => <span className="num" style={{ fontSize: size, lineHeight: 1, whiteSpace: 'nowrap' }}>{children}</span>
export const Back = ({ title }: { title: string }) => (
  <div className="top"><button style={{ margin: '0 6px 0 -14px' }} aria-label="Back" onClick={() => (history.length > 1 ? history.back() : (location.hash = 'home'))}><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg></button><h1 style={{ flex: 1 }}>{title}</h1></div>
)
export const Chip = ({ on, children, tap }: { on: boolean; children: ReactNode; tap: () => void }) => <button className={`chip ${on ? 'on' : ''}`} aria-pressed={on} onClick={tap}>{children}</button>
export const Switch = ({ on, label, tap }: { on: boolean; label: string; tap: () => void }) => <button className={`sw ${on ? 'on' : ''}`} role="switch" aria-checked={on} aria-label={label} onClick={tap} />
export const Tabs = ({ at }: { at: string }) => <div className="seg">{[['stats', 'Numbers'], ['history', 'History'], ['ifthen', 'If, then'], ['subs', 'Subscriptions']].map(([h, t]) => <a key={h} href={`#${h}`} className={at === h ? 'on' : ''} aria-current={at === h ? 'page' : undefined}>{t}</a>)}</div>

export function look(s: State, p: Payment): { icon: string; color: string; label: string } {
  if (p.is === 'ask') return { icon: 'ask', color: 'yolk', label: 'What was this?' }
  if (p.is === 'income') return { icon: 'in', color: 'leaf', label: 'Income' }
  if (p.is === 'back') return { icon: 'in', color: 'leaf', label: 'Paid back' }
  if (p.is === 'own') return { icon: 'move', color: 'slate', label: p.stocks ? `${p.cents < 0 ? 'To' : 'From'} Trading 212` : 'Between your accounts' }
  const c = s.cats.find((x) => x.id === p.cat)
  return c ? { icon: c.id, color: c.color, label: c.name } : { icon: 'ask', color: 'yolk', label: 'What kind of place?' }
}
export function Row({ s, p, go }: { s: State; p: Payment; go: Go }) {
  const l = look(s, p)
  return (
    <button className="pay" onClick={() => go(`payment/${encodeURIComponent(p.id)}`)}><Icon of={l.icon} color={l.color} />
      <div><p><b>{p.name}</b></p><p className="soft sm">{l.label}{p.is === 'spend' && recurs(s, p.key) ? ', recurring' : ''}{p.src === 'old' ? '' : `, ${p.at.slice(11)}`}</p></div>
      <b className="r">{s.hide ? '•••' : `${p.cents > 0 ? '+' : ''}${eur(Math.abs(p.cents))}`}</b></button>
  )
}
/** "12,50" as whole cents, or null. */
export const typed = (t: string): number | null => {
  const m = /^(\d{1,7})(?:[.,](\d{1,2}))?$/.exec(t.trim().replace(/\s|€/g, '').replace(/\.(?=\d{3}(?:\D|$))/g, ''))
  return m ? Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0')) : null
}
