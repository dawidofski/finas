import { useState } from 'react'
import { isFixed, monthOf } from './figures'
import { lookAt } from './history'
import type { Payment } from './model'
import { only } from './payments'
import { bars, byCategory, compare, move, total, type Slice } from './periods'
import { Icon } from './tile'
import { Chip, eur, month, Num, type Screen } from './ui'

/** What is looked at. Kept while the app is open, so that opening a payment and coming back changes nothing. */
const M = { start: null as string | null, whole: false, pick: undefined as string | null | undefined }
const nameOf = (start: string, today: string): string => `${month(start)}${start.slice(0, 4) === today.slice(0, 4) ? '' : ` ${start.slice(0, 4)}`}`
const by = (d: number): string => (Math.abs(d) < 50 ? 'same' : `${d > 0 ? '+' : '−'}${eur(Math.abs(d), true)}`)

/** One month as a ring. Big slices carry their icon, since some colours are close to each other; the list below names them all. */
function Pie({ slices, name, tap }: { slices: Slice[]; name: string; tap: (id: string | null) => void }) {
  const all = slices.reduce((n, c) => n + c.cents, 0), shown = slices.filter((c) => c.cents > 0), one = shown.find((c) => c.id === M.pick)
  // Going around is 1000 long; every slice gives up a little so that the ground shows between them.
  let from = 0
  const parts = shown.map((c) => { const long = (c.cents / all) * 1000, at = from; from += long; return { ...c, at, long } })
  return (
    <figure style={{ flex: 1, maxWidth: 200, margin: 0, textAlign: 'center' }}><svg viewBox="0 0 160 160" width="100%" role="img" aria-label={`${name}: ${eur(all, true)}. ${shown.map((c) => `${c.name} ${eur(c.cents, true)}`).join(', ')}`}>
      {all === 0 && <circle cx="80" cy="80" r="63" fill="none" stroke="var(--grout)" strokeWidth="3" />}
      <g transform="rotate(-90 80 80)">{parts.map((c) => <circle key={c.id ?? ''} cx="80" cy="80" r="63" fill="none" stroke={`var(--${c.color})`} strokeWidth="30" pathLength="1000" strokeDasharray={parts.length === 1 ? undefined : `${Math.max(3, c.long - 6)} 1000`} strokeDashoffset={-c.at} opacity={M.pick === undefined || M.pick === c.id ? 1 : 0.22} style={{ cursor: 'pointer' }} onClick={() => tap(c.id)} />)}</g>
      {parts.filter((c) => c.long >= 80 && (M.pick === undefined || M.pick === c.id)).map((c) => { const a = ((c.at + c.long / 2) / 1000) * 2 * Math.PI; return <g key={c.id ?? ''} transform={`translate(${80 + 63 * Math.sin(a) - 11} ${80 - 63 * Math.cos(a) - 11})`} pointerEvents="none"><Icon of={c.id ?? 'ask'} color={c.color} size={22} /></g> })}
      <text x="80" y="87" textAnchor="middle" fontSize="21" fontWeight="700" fill="var(--ink)">{eur(M.pick === undefined ? all : one?.cents ?? 0, true)}</text></svg><figcaption className="sm">{name}</figcaption></figure>
  )
}

/** All that was spent in a month, bills included, beside the month before. */
export function MonthTotal({ s, today, now, go }: Screen & { now: string }) {
  const [, again] = useState(0), set = (f: () => void) => () => { f(); again((n) => n + 1) }
  const list = bars(s, 'month', today, true), first = list.find((x) => !x.blank || x.cents > 0)?.start ?? `${monthOf(today)}-01`, here = `${monthOf(today)}-01`, start = M.start ?? here
  const { now: a, then: b, running } = compare(s, 'month', start, 1, now, true), whole = running && M.whole, before = whole ? b.all : b.part, name = nameOf(start, today), other = nameOf(b.start, today), day = Number(today.slice(8))
  const mine = byCategory(s, a.part), theirs = byCategory(s, before), beside = b.seen > 0 || (whole && b.all.length > 0), va = total(a.part), vb = total(before), d = va - vb
  const fixed = (l: Payment[]): number => total(l.filter((p) => isFixed(s, p)))
  const rows = mine.map((c, i) => ({ ...c, was: theirs[i]?.cents ?? 0 })).filter((c) => c.cents > 0 || (beside && c.was > 0)).sort((x, y) => y.cents - x.cents || y.was - x.was)
  const tap = (id: string | null): void => set(() => { M.pick = M.pick === id ? undefined : id })()
  const step = (n: number) => set(() => { M.start = move('month', start, n); M.pick = undefined }), open = a.part.filter((p) => p.is === 'spend').length > 0
  const asked = s.pays.filter((p) => p.is === 'ask' && p.cents < 0 && p.at >= a.start && p.at <= `${a.end}T99`), end = a.end < today ? a.end : today
  const than = (x: number) => beside && <span className="soft sm" style={{ display: 'inline-block', width: 64 }}>{by(x)}</span>
  return (
    <><div className="row" style={{ alignItems: 'center' }}><button className="step" aria-label="Earlier month" disabled={start <= first} onClick={step(-1)}>‹</button><h2 style={{ margin: 0 }}>{name}</h2><button className="step" aria-label="Later month" disabled={start >= here} onClick={step(1)}>›</button></div>
      <div style={{ textAlign: 'center', margin: '6px 0 14px' }}><Num size={42}>{eur(va)}</Num><p style={{ marginTop: 6 }}>spent{running ? ' so far' : ''}, bills included</p>
        <p style={{ marginTop: 6 }}>{!beside ? `The app was not counting in ${other}, so there is nothing to compare with.` : Math.abs(d) < 50 ? `The same as ${whole ? 'all of ' : ''}${other}${running && !whole ? ` up to day ${day}` : ''}.` : <><b style={{ color: d > 0 ? 'var(--clay2)' : 'var(--leaf)' }}>{eur(Math.abs(d), true)} {d > 0 ? 'more' : 'less'}</b> than {whole ? 'all of ' : ''}{other}{running && !whole ? ` up to day ${day}` : ''}.</>}</p>
        {b.seen > 0 && b.seen < b.of && <p className="soft sm">The app counted only {b.seen} of those {b.of} days.</p>}
        {asked.length > 0 && <p className="soft sm">{asked.length === 1 ? 'One payment is' : `${asked.length} payments are`} not in here until you say what {asked.length === 1 ? 'it was' : 'they were'}.</p>}</div>
      {running && b.all.length > 0 && <div className="chips wrap" style={{ justifyContent: 'center', marginBottom: 14 }}><Chip on={!whole} tap={set(() => { M.whole = false })}>{`Up to day ${day}`}</Chip><Chip on={whole} tap={set(() => { M.whole = true })}>{`All of ${month(b.start)}`}</Chip></div>}
      {open || (beside && vb > 0) ? <><div style={{ display: 'flex', gap: 14, justifyContent: 'center' }}><Pie slices={mine} name={name} tap={tap} />{beside && <Pie slices={theirs} name={running && !whole ? `${other}, to day ${day}` : other} tap={tap} />}</div>
        <div style={{ margin: '18px 0 8px', borderBottom: '3px solid var(--grout)', paddingBottom: 12 }}>{([['Everyday', va - fixed(a.part), vb - fixed(before)], ['Bills and subscriptions', fixed(a.part), fixed(before)]] as const).map(([t, x, y]) => <div key={t} className="row" style={{ padding: '4px 0' }}><span>{t}</span><span className="r"><b>{eur(x, true)}</b>{than(x - y)}</span></div>)}</div>
        {rows.map((c) => <div key={c.id ?? ''}><button className="row" aria-pressed={M.pick === c.id} onClick={() => tap(c.id)} style={{ width: '100%', padding: 0, textAlign: 'left', alignItems: 'center', fontSize: 16, fontWeight: M.pick === c.id ? 700 : 400 }}><span style={{ display: 'flex', gap: 10, alignItems: 'center', minWidth: 0 }}><Icon of={c.id ?? 'ask'} color={c.color} size={26} />{c.name}</span><span className="r"><b>{eur(c.cents, true)}</b>{than(c.cents - c.was)}</span></button>
          {M.pick === c.id && c.cents > 0 && <button className="link" onClick={() => { only(c.id, a.start, end); go('payments') }}>See these payments</button>}</div>)}
        {beside && <p className="soft sm" style={{ marginTop: 8 }}>The small number is the difference with {other}. Tap a category to see it in the {vb > 0 ? 'pies' : 'pie'}.</p>}
        <button className="link" style={{ marginTop: 4 }} onClick={() => { lookAt('month', start); go('history') }}>Compare day by day</button></> : <p className="soft" style={{ textAlign: 'center' }}>Nothing spent yet.</p>}</>
  )
}
