import { useMemo } from 'react'
import { addDays, addMonths, daysOf, goalOf, isDaily, known, monthFacts, monthOf, spentByDay, weekend } from './figures'
import { day, hour } from './model'
import { patterns, type Rule } from './patterns'
import { subscriptions, type Sub } from './subs'
import { Icon } from './tile'
import { date, eur, month, Num, save, Tabs, weekday, type Screen } from './ui'

const Head = ({ at }: { at: string }) => <><div className="top"><h1>Patterns</h1></div><Tabs at={at} /></>

export function Numbers({ s, today }: Screen) {
  const m = monthOf(today), spent = spentByDay(s)
  let days = daysOf(m).filter((d) => d < today && known(s, d)), title = month(today)
  if (days.length < 3) { const before = daysOf(addMonths(m, -1)).filter((d) => known(s, d)); if (before.length >= 3) { days = before; title = month(addMonths(m, -1)) } }
  const which = days[0] ? monthOf(days[0]) : m
  const w = 320 / Math.max(days.length, 10), top = Math.max(1, ...days.map((d) => spent.get(d) ?? 0))
  let run = 0; const ground = days.map((d) => (run += goalOf(s, d) - (spent.get(d) ?? 0))), deep = Math.max(1000, ...ground.map(Math.abs))
  const inMonth = s.pays.filter((p) => monthOf(p.at) === which && p.is === 'spend'), last = s.pays.filter((p) => monthOf(p.at) === addMonths(which, -1) && p.is === 'spend' && Number(day(p).slice(8)) <= (which === m ? Number(today.slice(8)) : 31))
  const wasKnown = known(s, `${addMonths(which, -1)}-01`), of = (l: typeof inMonth, id: string | null): number => -l.filter((p) => p.cat === id).reduce((a, p) => a + p.cents, 0)
  const cats = [...s.cats.map((c) => ({ id: c.id as string | null, name: c.name, color: c.color as string })), { id: null, name: 'Not answered yet', color: 'yolk' }].map((c) => ({ ...c, v: of(inMonth, c.id), d: of(inMonth, c.id) - of(last, c.id) })).filter((c) => c.v > 0).sort((a, b) => b.v - a.v)
  const total = cats.reduce((a, c) => a + c.v, 0)
  const months = [5, 4, 3, 2, 1, 0].map((n) => monthFacts(s, addMonths(m, -n), today, spent)).filter((f) => f.income !== null && f.kept !== null), high = Math.max(1, ...months.map((f) => f.income ?? 0))
  const times = [['Morning', 5, 12], ['Afternoon', 12, 17], ['Evening', 17, 21], ['Night', 21, 29]] as const, live = s.pays.filter((p) => isDaily(s, p) && p.src !== 'old' && day(p) >= addDays(today, -84))
  const at = (dow: number, a: number, b: number): number => -live.filter((p) => { const h = hour(p), d = h < 5 ? addDays(day(p), -1) : day(p); return (new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7 === dow && (h < 5 ? h + 24 : h) >= a && (h < 5 ? h + 24 : h) < b }).reduce((x, p) => x + p.cents, 0)
  const cells = times.map(([, a, b]) => [0, 1, 2, 3, 4, 5, 6].map((d) => at(d, a, b))), hot = Math.max(1, ...cells.flat())
  const [hr, hd] = cells.reduce<[number, number]>((best, r, i) => r.reduce<[number, number]>((b, v, j) => (v > (cells[b[0]]?.[b[1]] ?? 0) ? [i, j] : b), best), [0, 0]), enough = new Set(live.map(day)).size >= 10
  if (s.hide) return <><Head at="stats" /><p>Amounts are hidden. You can show them again in settings.</p></>
  return (
    <><Head at="stats" />
      <h2 style={{ marginTop: 0 }}>Spend less, keep more</h2>
      {days.length === 0 ? <p className="soft">This fills in from tomorrow.</p> : <><p className="soft sm" style={{ marginBottom: 12 }}>{title}. Above the line: what each day cost. Below it: what those days left over against your goal.</p>
        <svg viewBox="0 0 320 172" width="100%" role="img" aria-label={`${title}: ${eur(Math.abs(run), true)} ${run >= 0 ? 'left over' : 'over your goals'}`}>
          {days.map((d, i) => { const v = spent.get(d) ?? 0, h = (v / top) * 74; return <rect key={d} x={i * w} y={78 - h} width={w * 0.8} height={h} fill={v > goalOf(s, d) ? 'var(--clay)' : weekend(d) ? 'var(--leaf)' : 'var(--cobalt)'} /> })}<rect y="79" width="320" height="2" fill="var(--ink)" />
          {ground.map((v, i) => <rect key={i} x={i * w} y="82" width={w + 0.4} height={(Math.abs(v) / deep) * 66} fill={v >= 0 ? 'var(--yolk)' : 'var(--clay2)'} />)}
          <text x="0" y="168" fontSize="12" fill="var(--soft)">{date(days[0] as string)}</text><text x="320" y="168" textAnchor="end" fontSize="12" fill="var(--soft)">{date(days[days.length - 1] as string)}</text></svg><p><b>{eur(Math.abs(run), true)}</b> {run >= 0 ? 'left over so far.' : 'over your goals so far.'}</p></>}
      {months.length > 0 && <><h2>What came in, what you kept</h2><p className="soft sm" style={{ marginBottom: 12 }}>The full bar is the month's income. Yellow is the part you kept{months.some((f) => f.month === m) ? `, for ${month(today)} the forecast` : ''}.</p>
        <svg viewBox="0 0 320 150" width="100%" role="img" aria-label={months.map((f) => `${month(f.month)}: ${eur(f.income ?? 0, true)} in, ${eur(f.kept ?? 0, true)} kept`).join('. ')}>{months.map((f, j) => { const x = j * 54, h = ((f.income ?? 0) / high) * 104, g = (Math.max(0, Math.min(f.kept ?? 0, f.income ?? 0)) / high) * 104, on = f.month === m; return <g key={f.month}><rect x={x} y={126 - h} width="46" height={Math.max(0, h - g)} fill={on ? 'var(--cobalt)' : 'var(--pale)'} /><rect x={x} y={126 - g} width="46" height={g} fill="var(--yolk)" /><text x={x + 23} y={119 - h} textAnchor="middle" fontSize="12.5" fill="var(--ink)">{eur(f.income ?? 0, true).replace(/\s?€/, '')}</text><text x={x + 23} y="144" textAnchor="middle" fontSize="13" fontWeight={on ? 700 : 400} fill={on ? 'var(--ink)' : 'var(--soft)'}>{month(f.month).slice(0, 3)}</text></g> })}</svg></>}
      {total > 0 && <><h2>Where it went</h2><div style={{ display: 'flex', gap: 2, height: 36 }} aria-hidden="true">{cats.map((c) => <i key={c.id ?? ''} style={{ flex: c.v, background: `var(--${c.color})`, minWidth: 2 }} />)}</div>
        {cats.map((c) => <div key={c.id ?? ''} className="row" style={{ padding: '9px 0 0', alignItems: 'center' }}><span style={{ display: 'flex', gap: 10, alignItems: 'center' }}><Icon of={c.id ?? 'ask'} color={c.color} size={26} />{c.name}</span><span className="r"><b>{eur(c.v, true)}</b>{wasKnown && <span className="soft sm" style={{ display: 'inline-block', width: 92 }}>{Math.abs(c.d) < 50 ? 'same as' : `${c.d > 0 ? '+' : '−'}${eur(Math.abs(c.d), true)} vs`} {month(addMonths(which, -1)).slice(0, 3)}</span>}</span></div>)}
        {wasKnown && which === m && <p className="soft sm" style={{ marginTop: 10 }}>Compared with the same days of {month(addMonths(m, -1))}.</p>}</>}
      <h2>When you spend</h2>{!enough ? <p className="soft">After ten days with payments you see here which hours cost you most.</p> : <><svg viewBox="0 0 320 172" width="100%" role="img" aria-label="Spending by day of the week and time of day">{times.map(([t], r) => <g key={t}><text x="0" y={r * 36 + 22} fontSize="13" fill="var(--soft)">{t}</text>{cells[r]?.map((v, d) => <rect key={d} x={74 + d * 35.5} y={r * 36} width="33.5" height="34" fill={d > 4 ? 'var(--leaf)' : 'var(--cobalt)'} opacity={0.08 + (v / hot) * 0.92} />)}</g>)}{['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <text key={i} x={90 + i * 35.5} y="162" fontSize="13" textAnchor="middle" fill="var(--soft)">{d}</text>)}</svg>
        <p className="sm">{weekday(addDays('2026-12-21', hd))} {times[hr]?.[0].toLowerCase()}s cost you the most.</p></>}</>
  )
}

const mean = (l: number[]): number => l.reduce((a, b) => a + b, 0) / l.length
function RuleView({ r }: { r: Rule }) {
  const top = Math.max(100, ...r.yes.values, ...r.no.values), x = (v: number): number => 5 + (v / top) * 308
  return (
    <div style={{ padding: '20px 0', borderBottom: '3px solid var(--grout)' }}><p className="num" style={{ fontSize: 21, lineHeight: 1.25 }}>If {r.when}, then {r.then.replace('{€}', eur(Math.abs(r.diff), true))}.</p>
      <svg viewBox="0 0 320 112" width="100%" style={{ marginTop: 14 }} role="img" aria-label={`${r.yes.label}: ${eur(mean(r.yes.values), true)} on average. ${r.no.label}: ${eur(mean(r.no.values), true)}.`}>{[{ ...r.yes, c: 'clay' }, { ...r.no, c: 'cobalt' }].map((g, i) => <g key={i} transform={`translate(0,${i * 56})`}><text x="0" y="11" fontSize="13" fill="var(--soft)">{g.label}</text><text x="320" y="11" textAnchor="end" fontSize="14" fontWeight="700" fill="var(--ink)">{eur(mean(g.values), true)}</text><rect y="30" width="320" height="2" fill="var(--grout)" />{g.values.map((v, j) => <circle key={j} cx={x(v)} cy={23 + (j % 3) * 8} r="4.5" fill={`var(--${g.c})`} opacity=".75" />)}<rect x={x(mean(g.values)) - 1.5} y="14" width="3" height="34" fill="var(--ink)" /></g>)}</svg>
      <p className="soft sm">{r.yes.values.length + r.no.values.length} {r.unit}. {r.strength === 'strong' ? 'Strong.' : 'Early: this may still be chance.'}</p></div>
  )
}
export function IfThen({ s, today }: Screen) {
  const found = useMemo(() => patterns(s, today), [s, today]), days = s.cover.reduce((n, c) => { let k = n; for (let d = c.from; d <= (c.to ?? today); d = addDays(d, 1)) k++; return k }, 0)
  if (s.hide) return <><Head at="ifthen" /><p>Amounts are hidden. You can show them again in settings.</p></>
  return <><Head at="ifthen" />{found.length > 0 ? <p className="soft sm">Each dot is one day or week, the dark line is the average. Two things that go together, not proof that one causes the other.</p> : <><h2 style={{ marginTop: 0 }}>Nothing sure yet</h2><p>The app checks ten questions about your days, such as whether a Friday out makes Saturday dearer. It has seen {days} {days === 1 ? 'day' : 'days'}. Most need about eight weeks, and it says nothing rather than guess.</p></>}{found.map((r) => <RuleView key={r.id} r={r} />)}</>
}

const EVERY = { week: 'Every week', month: 'Every month', quarter: 'Every three months', year: 'Once a year' }
export function Subs({ s, today }: Screen) {
  const { subs, maybe, bills } = subscriptions(s, today), total = subs.reduce((a, x) => a + x.perMonth, 0), here = [...subs, ...bills].filter((x) => x.every !== 'week')
  const answer = (key: string, v: 'yes' | 'no') => () => save((x) => ({ ...x, subs: { ...x.subs, [key]: v } }))
  const one = (x: Sub, i: number, bill: boolean) => <div className="pay" key={x.key}><Icon of={bill ? 'home' : 'fun'} color={(['cobalt', 'leaf', 'clay', 'plum'] as const)[i % 4] as string} size={40} /><div><p><b>{x.name}</b></p><p className={`sm ${x.was !== null && x.cents > x.was ? '' : 'soft'}`} style={x.was !== null && x.cents > x.was ? { color: 'var(--clay2)', fontWeight: 600 } : undefined}>{x.was !== null && !s.hide ? `${x.cents > x.was ? 'Went up' : 'Went down'} from ${eur(x.was)}` : EVERY[x.every]}</p>{!bill && <button className="link sm" style={{ minHeight: 32 }} onClick={answer(x.key, 'no')}>Stop watching</button>}</div><div className="r"><b>{s.hide ? '•••' : eur(x.cents)}</b><p className="soft sm">{x.next === today ? 'Today' : x.next < today ? 'Any day now' : date(x.next)}</p></div></div>
  return (
    <><Head at="subs" /><div className="row"><Num size={38}>{s.hide ? '•••' : eur(total)}</Num><span className="soft">a month</span></div>{total > 0 && !s.hide && <p style={{ marginTop: 4 }}>{eur(total * 12, true)} a year.{s.goal.wd > 0 && ` That is ${(total / s.goal.wd).toFixed(1).replace('.', ',')} weekdays of your goal, every month.`}</p>}
      {here.length > 0 && <svg viewBox="0 0 320 78" width="100%" style={{ marginTop: 18 }} role="img" aria-label="When they are charged in the month"><rect y="46" width="320" height="3" fill="var(--ink)" />{here.map((x) => { const d = Number(x.next.slice(8)), h = 12 + Math.min(1, x.cents / 5000) * 28; return <g key={x.key}><rect x={(d - 1) * 10.3} y={46 - h} width="9" height={h} fill={monthOf(x.next) === monthOf(today) ? 'var(--yolk)' : 'var(--cobalt)'} /><text x={Math.max(8, Math.min(312, (d - 1) * 10.3 + 4.5))} y="66" textAnchor="middle" fontSize="13" fill="var(--soft)">{d}</text></g> })}<rect x={(Number(today.slice(8)) - 1) * 10.3 + 3} y="0" width="2" height="54" fill="var(--clay)" /></svg>}
      {maybe.map((x) => <div className="note" key={x.key}><b>Is {x.name} a subscription?</b><p className="sm">{s.hide ? '' : `${eur(x.cents)} `}on {x.dates.map(date).join(' and ')}.</p><button onClick={answer(x.key, 'yes')}>Yes, keep watch</button><button onClick={answer(x.key, 'no')}>No</button></div>)}
      {subs.map((x, i) => one(x, i, false))}{bills.length > 0 && <><h2>Bills</h2>{bills.map((x, i) => one(x, i, true))}</>}
      {subs.length === 0 && maybe.length === 0 && <p className="soft" style={{ marginTop: 16 }}>None yet. The app asks as soon as something is charged a second time, or the first time for names it knows.</p>}</>
  )
}
