import { useState } from 'react'
import { status } from './bridge'
import type { Payment, Per, State } from './model'
import { bars, compare, move, startOf, total, type Side } from './periods'
import { Icon } from './tile'
import { Chip, date, eur, month, Num, Tabs, weekday, type Screen } from './ui'

const PERS: [Per, string][] = [['day', 'Day'], ['week', 'Week'], ['month', 'Month'], ['year', 'Year']]
/** What is looked at. Kept while the app is open, so that opening a payment and coming back changes nothing. */
const H = { per: 'week' as Per, start: null as string | null, back: 1, fixed: false }

function nameOf(per: Per, start: string, today: string): string {
  const y = start.slice(0, 4) === today.slice(0, 4) ? '' : ` ${start.slice(0, 4)}`, here = startOf(per, today)
  if (per === 'day') return start === here ? 'Today' : start === move(per, here, -1) ? 'Yesterday' : `${weekday(start)} ${date(start)}${y}`
  if (per === 'week') return start === here ? 'This week' : start === move(per, here, -1) ? 'Last week' : `Week of ${date(start)}${y}`
  return per === 'month' ? `${month(start)}${y}` : start.slice(0, 4)
}
/** Inside a sentence only a month or a day of the week keeps its capital. */
const said = (t: string): string => t.replace(/^(Today|Yesterday|This|Last|Week)/, (w) => w.toLowerCase())
const short = (per: Per, start: string): string => per === 'day' || per === 'week' ? String(Number(start.slice(8))) : per === 'month' ? month(start).slice(0, 1) : start.slice(0, 4)

/** Both periods adding up from nothing, over the same stretch of time. */
function Lines({ per, a, b, running, now, label }: { per: Per; a: Side; b: Side; running: boolean; now: string; label: string }) {
  const ms = (t: string): number => Date.parse(`${t.length === 10 ? `${t}T00:00` : t}:00Z`), long = Math.max(...[a, b].map((x) => ms(x.end) + 864e5 - ms(x.start)))
  const top = Math.max(100, total(a.all), total(b.all)), x = (side: Side, at: string): number => ((ms(at) - ms(side.start)) / long) * 312 + 2, y = (v: number): number => 108 - (v / top) * 98
  const path = (side: Side, l: Payment[], until: number): string => { let v = 0, d = `M2 ${y(0)}`; for (const p of [...l].sort((m, n) => (m.at < n.at ? -1 : 1))) { d += `H${x(side, p.at).toFixed(1)}`; v -= p.cents; d += `V${y(v).toFixed(1)}` } return `${d}H${until.toFixed(1)}` }
  const stop = running ? x(a, now) : ((ms(a.end) + 864e5 - ms(a.start)) / long) * 312 + 2, full = ((ms(b.end) + 864e5 - ms(b.start)) / long) * 312 + 2
  const marks: [number, string][] = per === 'day' ? [0, 6, 12, 18, 24].map((h) => [h / 24, `${h}:00`]) : per === 'week' ? ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((t, i) => [(i + 0.5) / 7, t]) : per === 'month' ? [1, 10, 20, 30].map((d) => [(d - 0.5) / 31, String(d)]) : ['Jan', 'Apr', 'Jul', 'Oct'].map((t, i) => [i / 4 + 0.03, t])
  return (
    <svg viewBox="0 0 320 130" width="100%" role="img" aria-label={label}><rect y="108" width="320" height="2" fill="var(--grout)" />
      <path d={path(b, b.all, full)} fill="none" stroke="var(--clay)" strokeWidth="2.5" strokeDasharray="5 4" /><path d={path(a, a.part, stop)} fill="none" stroke="var(--cobalt)" strokeWidth="4" strokeLinejoin="round" />{running && <circle cx={stop} cy={y(total(a.part))} r="5.5" fill="var(--cobalt)" />}
      {marks.map(([f, t], i) => <text key={i} x={f * 312 + 2} y="126" fontSize="12.5" textAnchor={f === 0 ? 'start' : f === 1 ? 'end' : 'middle'} fill="var(--soft)">{t}</text>)}</svg>
  )
}

function Cats({ s, a, b }: { s: State; a: Side; b: Side }) {
  const of = (x: Side, id: string | null): number => total(x.part.filter((p) => (id === null ? !s.cats.some((c) => c.id === p.cat) : p.cat === id)))
  const rows = [...s.cats.map((c) => ({ id: c.id as string | null, name: c.name, color: c.color as string })), { id: null, name: 'Not answered yet', color: 'yolk' }]
    .map((c) => ({ ...c, a: of(a, c.id), b: of(b, c.id) })).filter((c) => c.a > 0 || c.b > 0).sort((m, n) => Math.abs(n.a - n.b) - Math.abs(m.a - m.b))
  const top = Math.max(1, ...rows.flatMap((r) => [r.a, r.b]))
  if (rows.length === 0) return null
  return <><h2>What changed</h2>{rows.map((r) => { const d = r.a - r.b; return (
    <div key={r.id ?? ''} style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '9px 0' }}><Icon of={r.id ?? 'ask'} color={r.color} size={34} />
      <div style={{ flex: 1, minWidth: 0 }}><div className="row"><span>{r.name}</span><b className="r">{Math.abs(d) < 50 ? 'Same' : `${d > 0 ? '+' : '−'}${eur(Math.abs(d), true)}`}</b></div>
        <div role="img" aria-label={`${eur(r.a, true)}, before ${eur(r.b, true)}`} style={{ marginTop: 5 }}><div style={{ height: 8, width: `${(r.a / top) * 100}%`, background: 'var(--cobalt)' }} /><div style={{ height: 5, width: `${(r.b / top) * 100}%`, background: 'var(--clay)', marginTop: 2 }} /></div></div></div>) })}</>
}

export function History({ s, today }: Screen) {
  const [, again] = useState(0), set = (f: () => void) => () => { f(); again((n) => n + 1) }
  const now = status().now, per = H.per, here = startOf(per, today), start = H.start ?? here, back = per === 'day' ? H.back : 1
  const head = <><div className="top"><h1>Patterns</h1></div><Tabs at="history" /></>
  if (s.hide) return <>{head}<p>Amounts are hidden. You can show them again in settings.</p></>
  const { now: a, then: b, running } = compare(s, per, start, back, now, H.fixed), va = total(a.part), vb = total(b.part), d = va - vb
  const list = bars(s, per, today, H.fixed), top = Math.max(1, ...list.map((x) => x.cents)), w = 320 / list.length, first = list[0]?.start ?? here
  const name = nameOf(per, start, today), other = nameOf(per, b.start, today), when = !running ? '' : per === 'day' ? ' by this time' : per === 'week' ? ` up to ${weekday(today)}` : per === 'month' ? ` up to day ${Number(today.slice(8))}` : ` up to ${date(today)}`
  const old = [...a.all, ...b.all].some((p) => p.src === 'old')
  return (
    <>{head}
      <div className="chips wrap">{PERS.map(([k, t]) => <Chip key={k} on={per === k} tap={set(() => { H.per = k; H.start = null })}>{t}</Chip>)}</div>
      <div className="row" style={{ alignItems: 'center', marginTop: 14 }}><button className="step" aria-label="Earlier" disabled={start <= first} onClick={set(() => { H.start = move(per, start, -1) })}>‹</button><h2 style={{ margin: 0 }}>{name}</h2><button className="step" aria-label="Later" disabled={start >= here} onClick={set(() => { H.start = move(per, start, 1) })}>›</button></div>
      <div style={{ textAlign: 'center', margin: '8px 0 16px' }}><Num size={42}>{eur(va)}</Num>
        <p style={{ marginTop: 8 }}>{b.seen === 0 ? `The app was not counting ${per === 'day' ? 'on' : 'in'} ${said(other)}, so there is nothing to compare with.` : Math.abs(d) < 50 ? `The same as ${said(other)}${when}.` : <><b style={{ color: d > 0 ? 'var(--clay2)' : 'var(--leaf)' }}>{eur(Math.abs(d))} {d > 0 ? 'more' : 'less'}</b> than {said(other)}{when}.</>}</p>
        {b.seen > 0 && b.seen < b.of && <p className="soft sm">The app counted only {b.seen} of those {b.of} days.</p>}</div>
      {per === 'day' && <div className="chips wrap" style={{ marginBottom: 14 }}><Chip on={H.back === 1} tap={set(() => { H.back = 1 })}>With the day before</Chip><Chip on={H.back === 7} tap={set(() => { H.back = 7 })}>With a week earlier</Chip></div>}
      {b.seen > 0 && <><Lines per={per} a={a} b={b} running={running} now={now} label={`${name} ${eur(va)}, ${other} ${eur(vb)}${when}`} />
        <div className="row sm" style={{ justifyContent: 'flex-start', gap: 20 }}><span><i className="key" style={{ background: 'var(--cobalt)' }} />{name}</span><span><i className="key" style={{ background: 'var(--clay)' }} />{other}, {eur(total(b.all), true)}{running ? ' in all' : ''}</span></div>
        {per === 'day' && old && <p className="soft sm">Payments from the web app have no time, so they are drawn at noon.</p>}</>}
      <h2>{per === 'day' ? 'The last 14 days' : per === 'week' ? 'The last 12 weeks' : per === 'month' ? 'The last 12 months' : 'The last 5 years'}</h2>
      <svg viewBox="0 0 320 128" width="100%" role="group" aria-label="Tap a bar to look at it">{list.map((x, i) => { const h = Math.max(2, (x.cents / top) * 88), on = x.start === start, was = x.start === b.start; return (
        <g key={x.start} role="button" tabIndex={0} aria-pressed={on} aria-label={`${nameOf(per, x.start, today)}: ${x.blank ? 'not counted' : eur(x.cents)}`} style={{ cursor: 'pointer' }} onClick={set(() => { H.start = x.start })} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); set(() => { H.start = x.start })() } }}>
          <rect x={i * w} width={w} height="128" fill="transparent" />{x.blank ? <rect x={i * w + 1} y="104" width={w - 3} height="2" fill="var(--grout)" /> : <rect x={i * w + 1} y={106 - h} width={w - 3} height={h} fill={on ? 'var(--cobalt)' : was ? 'var(--clay)' : 'var(--slate)'} opacity={on || was ? 1 : 0.35} />}
          {(on || was) && !x.blank && x.cents > 0 && <text x={Math.max(16, Math.min(304, (i + 0.5) * w))} y={100 - h} textAnchor="middle" fontSize="12" fontWeight="700" fill="var(--ink)">{on !== was && Math.abs(list.findIndex((q) => q.start === start) - list.findIndex((q) => q.start === b.start)) === 1 && was && w < 30 ? '' : eur(x.cents, true).replace(/\s?€/, '')}</text>}
          <text x={(i + 0.5) * w} y="123" textAnchor="middle" fontSize="12" fontWeight={on ? 700 : 400} fill={on ? 'var(--ink)' : 'var(--soft)'}>{short(per, x.start)}</text></g>) })}</svg>
      <p className="soft sm">Tap a bar to look at it. {per === 'week' ? 'The number is the Monday it starts on. ' : ''}A flat line means the app was not counting then.</p>
      <div className="chips wrap" style={{ marginTop: 14 }}><Chip on={!H.fixed} tap={set(() => { H.fixed = false })}>Everyday</Chip><Chip on={H.fixed} tap={set(() => { H.fixed = true })}>With bills and subscriptions</Chip></div>
      {b.seen > 0 && <Cats s={s} a={a} b={b} />}</>
  )
}
