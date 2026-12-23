import { useState } from 'react'
import { fold } from '../../src/lib/text'
import { addDays, addMonths, incomeMonth, isDaily, monday, monthOf, unusual, weekend } from './figures'
import { guess, keyOf } from './guess'
import { day, hour, sorted, type Is, type Payment, type State } from './model'
import { amountOf, looksLikeAmount, read, teach, words } from './read'
import { isPerson, readAgain, setCategory, setIs } from './work'
import { phone, status } from './bridge'
import { Icon } from './tile'
import { Back, Chip, date, eur, look, month, Num, Row, save, typed, weekday, type Screen } from './ui'

/** What is chosen on the filter screen. Kept while the app is open, not longer: the list opens whole next time. */
const F = { when: 'month' as 'week' | 'month' | 'quarter' | 'all' | 'dates', from: '', to: '', day: 'all' as 'all' | 'wd' | 'we', time: new Set<string>(), cat: new Set<string>(), min: 0, max: Infinity, find: '' }
const TIMES: Record<string, [number, number]> = { Morning: [5, 12], Afternoon: [12, 17], Evening: [17, 21], Night: [21, 29] }
const range = (today: string): [string, string] => F.when === 'week' ? [monday(today), today] : F.when === 'month' ? [`${monthOf(today)}-01`, today] : F.when === 'quarter' ? [`${addMonths(monthOf(today), -2)}-01`, today] : F.when === 'dates' ? [F.from || '0000', F.to || today] : ['0000', '9999']
const inTime = (p: Payment): boolean => F.time.size === 0 || (p.src !== 'old' && [...F.time].some((t) => { const [a, b] = TIMES[t] as [number, number]; const h = hour(p) < 5 ? hour(p) + 24 : hour(p); return h >= a && h < b }))
function hits(s: State, today: string, noAmount = false): Payment[] {
  const [a, b] = range(today), find = fold(F.find).toLowerCase()
  return sorted(s.pays).filter((p) => day(p) >= a && day(p) <= b && (F.day === 'all' || (F.day === 'we') === weekend(day(p))) && inTime(p) && (F.cat.size === 0 || (p.is === 'spend' && F.cat.has(p.cat ?? 'none')) || (F.cat.has('in') && p.cents > 0 && p.is !== 'own'))
    && (noAmount || (Math.abs(p.cents) >= F.min && Math.abs(p.cents) <= F.max)) && (find === '' || fold(p.name).toLowerCase().includes(find)))
}
const count = (): number => Number(F.when !== 'month') + Number(F.day !== 'all') + F.time.size + F.cat.size + Number(F.min > 0 || F.max < Infinity)
const flip = <T,>(set: Set<T>, v: T): void => { if (!set.delete(v)) set.add(v) }

function Bars({ s, list, today }: { s: State; list: Payment[]; today: string }) {
  const first = list[0] ? day(list[0]) : today, from = F.when === 'all' ? first : range(today)[0] === '0000' ? first : range(today)[0], to = F.when === 'dates' && F.to ? F.to : today
  const days: string[] = []
  for (let d = from; d <= to && days.length < 800; d = addDays(d, 1)) days.push(d)
  // Over a longer stretch a bar is a week or a month, so it can still be seen.
  const by = days.length > 200 ? monthOf : days.length > 45 ? monday : (d: string): string => d
  const keys = [...new Set(days.map(by))], sums = new Map<string, number>()
  for (const p of list) if (p.is === 'spend') sums.set(by(day(p)), (sums.get(by(day(p))) ?? 0) - p.cents)
  // Rent would flatten every other bar, so the scale is that of ordinary days; a taller bar is cut and marked.
  const daily = new Map<string, number>()
  for (const p of list) if (isDaily(s, p)) daily.set(by(day(p)), (daily.get(by(day(p))) ?? 0) - p.cents)
  const top = daily.size > 0 ? Math.max(1, ...daily.values()) : Math.max(1, ...sums.values()), w = 320 / Math.max(keys.length, 7)
  return <svg viewBox="0 0 320 74" width="100%" role="img" aria-label="Spending over this time">{keys.map((k, i) => { const v = sums.get(k) ?? 0, h = Math.max(2, Math.min(1, v / top) * 58); return <g key={k}><rect x={i * w} y={60 - h} width={w * 0.8} height={h} fill={v > 0 ? (by(k) === k && days.length <= 45 && weekend(k) ? 'var(--leaf)' : 'var(--cobalt)') : 'var(--grout)'} />{v > top && <path d={`M${i * w} 14l${w * 0.8} -5`} stroke="var(--glaze)" strokeWidth="3" />}</g> })}
    <text x="0" y="73" fontSize="12" fill="var(--soft)">{date(from)}</text><text x="320" y="73" fontSize="12" textAnchor="end" fill="var(--soft)">{to === today ? 'Today' : date(to)}</text></svg>
}

export function Payments({ s, today, go }: Screen) {
  const [, again] = useState(0), [show, setShow] = useState(60), [finding, setFinding] = useState(F.find !== '')
  const redo = (f: () => void) => () => { f(); setShow(60); again((n) => n + 1) }
  const list = hits(s, today), spends = list.filter((p) => p.is === 'spend'), total = -spends.reduce((a, p) => a + p.cents, 0), on = count()
  const seen = [...list].reverse().slice(0, show), days = [...new Set(seen.map(day))]
  return (
    <><div className="top"><h1>Payments</h1><button aria-label="Search" aria-expanded={finding} onClick={() => { if (finding) redo(() => { F.find = '' })(); setFinding(!finding) }}><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6" /><path d="M15 15l5 5" /></svg></button></div>
      {finding && <input type="text" autoFocus aria-label="Find a shop or person" placeholder="Shop or person" value={F.find} style={{ marginBottom: 12 }} onChange={(e) => redo(() => { F.find = e.target.value })()} />}
      <div className="chips"><Chip on={on > 0} tap={() => go('filters')}>{on > 0 ? `Filters, ${on} on` : 'All filters'}</Chip><Chip on={F.day === 'we'} tap={redo(() => { F.day = F.day === 'we' ? 'all' : 'we' })}>Weekends</Chip><Chip on={F.day === 'wd'} tap={redo(() => { F.day = F.day === 'wd' ? 'all' : 'wd' })}>Weekdays</Chip>{s.cats.map((c) => <Chip key={c.id} on={F.cat.has(c.id)} tap={redo(() => flip(F.cat, c.id))}>{c.name}</Chip>)}</div>
      <div className="row" style={{ margin: '20px 0 10px' }}><Num size={34}>{s.hide ? '•••' : eur(total)}</Num><span className="soft sm">{spends.length} {spends.length === 1 ? 'payment' : `payments${s.hide || spends.length === 0 ? '' : `, ${eur(total / spends.length)} each`}`}</span></div><Bars s={s} list={list} today={today} />
      {days.map((d) => { const l = seen.filter((p) => day(p) === d), out = -l.filter((p) => p.is === 'spend').reduce((a, p) => a + p.cents, 0); return <section key={d}><div className="day"><span>{d === today ? 'Today' : d === addDays(today, -1) ? 'Yesterday' : `${weekday(d)} ${date(d)}${d.slice(0, 4) === today.slice(0, 4) ? '' : ` ${d.slice(0, 4)}`}`}</span><span>{out > 0 && !s.hide ? eur(out) : ''}</span></div>{l.map((p) => <Row key={p.id} s={s} p={p} go={go} />)}</section> })}
      {list.length === 0 && <p style={{ padding: '24px 0' }}>{on > 0 || F.find ? 'Nothing matches. Take a filter off to see more.' : 'No payments this month yet.'}</p>}
      {list.length > show && <button className="link" onClick={() => setShow(show + 100)}>Show more</button>}
      <button className="link" onClick={() => go('cash')}>Add a cash payment</button></>
  )
}

export function Filters({ s, today, go }: Screen) {
  const [, again] = useState(0), redo = (f: () => void) => () => { f(); again((n) => n + 1) }
  const all = hits(s, today, true).map((p) => Math.abs(p.cents)), top = Math.max(5000, Math.ceil((all.sort((a, b) => a - b)[Math.floor(all.length * 0.97)] ?? 0) / 1000) * 1000), step = top / 20
  const bins = Array.from({ length: 20 }, (_, i) => all.filter((v) => v >= i * step && (i === 19 || v < (i + 1) * step)).length), most = Math.max(1, ...bins), n = hits(s, today).length
  return (
    <><Back title="Filters" /><h2 style={{ marginTop: 4 }}>When</h2><div className="chips wrap">{([['week', 'This week'], ['month', 'This month'], ['quarter', '3 months'], ['all', 'Everything'], ['dates', 'Pick dates']] as const).map(([k, t]) => <Chip key={k} on={F.when === k} tap={redo(() => { F.when = k })}>{t}</Chip>)}</div>
      {F.when === 'dates' && <div style={{ display: 'flex', gap: 12, marginTop: 12 }}>{(['from', 'to'] as const).map((k) => <label key={k} style={{ flex: 1 }}><span className="sm">{k === 'from' ? 'From' : 'To'}</span><input type="date" value={F[k]} max={today} onChange={(e) => redo(() => { F[k] = e.target.value })()} /></label>)}</div>}
      <h2>Days</h2><div className="chips wrap">{([['all', 'Every day'], ['wd', 'Weekdays'], ['we', 'Weekends']] as const).map(([k, t]) => <Chip key={k} on={F.day === k} tap={redo(() => { F.day = k })}>{t}</Chip>)}</div>
      <h2>Time of day</h2><div className="chips wrap">{Object.keys(TIMES).map((t) => <Chip key={t} on={F.time.has(t)} tap={redo(() => flip(F.time, t))}>{t}</Chip>)}</div>{F.time.size > 0 && s.pays.some((p) => p.src === 'old') && <p className="soft sm" style={{ marginTop: 8 }}>Payments from the web app have no time, so they are left out.</p>}
      <h2>Category</h2><div className="chips wrap">{[...s.cats.map((c) => [c.id, c.name]), ['none', 'No category'], ['in', 'Money in']].map(([id = '', name]) => <Chip key={id} on={F.cat.has(id)} tap={redo(() => flip(F.cat, id))}>{name}</Chip>)}</div>
      <div className="row"><h2>Amount</h2><span className="sm r">{eur(F.min, true)} {F.max === Infinity ? 'and up' : `to ${eur(F.max, true)}`}</span></div>
      <svg viewBox="0 0 320 46" width="100%" aria-hidden="true">{bins.map((v, i) => <rect key={i} x={i * 16} y={46 - (v / most) * 44} width="14" height={(v / most) * 44} fill={(i + 1) * step > F.min && i * step < F.max ? 'var(--cobalt)' : 'var(--grout)'} />)}</svg>
      <label className="sm soft">At least<input type="range" min="0" max="20" value={Math.min(20, F.min / step)} aria-valuetext={eur(F.min, true)} onChange={(e) => redo(() => { F.min = Math.round(Number(e.target.value) * step); if (F.max < F.min) F.max = F.min })()} /></label>
      <label className="sm soft">At most<input type="range" min="0" max="20" value={F.max === Infinity ? 20 : Math.min(20, F.max / step)} aria-valuetext={F.max === Infinity ? 'No limit' : eur(F.max, true)} onChange={(e) => redo(() => { const v = Number(e.target.value); F.max = v === 20 ? Infinity : Math.round(v * step); if (F.min > F.max) F.min = F.max })()} /></label>
      <div className="foot"><button className="link" onClick={redo(() => { F.when = 'month'; F.day = 'all'; F.time.clear(); F.cat.clear(); F.min = 0; F.max = Infinity })}>Clear</button><button className="main" onClick={() => go('payments')}>Show {n} {n === 1 ? 'payment' : 'payments'}</button></div></>
  )
}

export function Detail({ s, today, go, id }: Screen & { id: string }) {
  const [sure, setSure] = useState(false)
  const p = s.pays.find((x) => x.id === id)
  if (!p) return <><Back title="Payment" /><p>This payment is no longer here.</p></>
  const l = look(s, p), same = s.pays.filter((x) => x.key === p.key && x.id !== p.id), odd = unusual(s, p)
  const is = (v: Is): void => { save((x) => setIs(x, p.id, v)); phone.untell(p.id) }
  return (
    <><Back title={p.name} />
      <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}><Icon of={l.icon} color={l.color} size={52} /><div><Num size={36}>{p.cents > 0 ? '+' : ''}{eur(p.cents > 0 ? p.cents : -p.cents)}</Num><p className="soft sm" style={{ marginTop: 6 }}>{weekday(day(p))} {date(day(p))}{p.src === 'old' ? '' : `, ${p.at.slice(11)}`}</p></div></div>
      {odd && <p style={{ marginTop: 14 }}>You usually pay about {eur(odd.usual)}.</p>}
      {p.is === 'spend' && <><h2>What kind of place is it?</h2><div className="chips wrap">{s.cats.map((c) => <Chip key={c.id} on={p.cat === c.id} tap={() => { save((x) => setCategory(x, p.id, c.id, today)); phone.untell(p.id) }}>{c.name}</Chip>)}</div>
        <p className="sm soft" style={{ marginTop: 10 }}>{p.sure !== undefined ? `This was a guess, ${p.sure}% sure. Tap to confirm or change it.` : isPerson(p) ? 'Only for this payment: money sent to a person can be for anything.' : `Every ${p.name} payment follows this answer.`}</p></>}
      <h2>{p.cents > 0 ? 'What was this money?' : 'Is it spending?'}</h2><div className="chips wrap">{(p.cents > 0 ? ([['income', 'Income'], ['back', 'Paid back'], ['own', 'From my own account']] as const) : ([['spend', 'Yes'], ['own', 'No, to my own account']] as const)).map(([k, t]) => <Chip key={k} on={p.is === k} tap={() => is(k)}>{t}</Chip>)}</div>
      {p.is === 'income' && <><h2>For which month?</h2><div className="chips wrap">{[monthOf(p.at), addMonths(monthOf(p.at), 1)].map((m) => <Chip key={m} on={incomeMonth(p) === m} tap={() => save((x) => ({ ...x, pays: x.pays.map((q) => (q.id === p.id ? { ...q, month: m } : q)) }))}>{month(m)}</Chip>)}</div></>}
      {same.length > 0 && <><h2>{same.length} more here</h2>{sorted(same).reverse().slice(0, 5).map((x) => <Row key={x.id} s={s} p={x} go={go} />)}</>}
      {p.raw && <><h2>What ING said</h2><p className="soft">{p.raw.join(' ').trim()}</p><button className="link" onClick={() => { save((x) => ({ ...x, pays: x.pays.filter((q) => q.id !== p.id), unread: [...x.unread, { id: p.id, at: p.at, title: p.raw?.[0] ?? '', text: p.raw?.[1] ?? '' }] })); location.replace(`#teach/${encodeURIComponent(p.id)}`) }}>It was read wrong</button></>}
      <div style={{ marginTop: 24 }}>{sure ? <><p>Remove this payment? It cannot be brought back.</p><button className="link" onClick={() => { save((x) => ({ ...x, pays: x.pays.filter((q) => q.id !== p.id) })); history.back() }}>Remove it</button><button className="link" onClick={() => setSure(false)}>Keep it</button></> : <button className="link" onClick={() => setSure(true)}>Remove this payment</button>}</div></>
  )
}

/** ING sent a sentence the app cannot read. The owner taps the amount and the name in it; the pattern is remembered. */
export function Teach({ s, go, id }: Screen & { id: string }) {
  const u = s.unread.find((x) => x.id === id)
  const all = u ? words(u.title, u.text) : [], amounts = all.flatMap((w, i) => (looksLikeAmount(w) ? [i] : [])), euro = amounts.filter((i) => /€|eur/i.test(all[i] ?? '') || /^(€|EUR|euros?)[.,;]?$/i.test(all[i + 1] ?? ''))
  const [amount, setAmount] = useState<number | null>(euro[0] ?? amounts[0] ?? null), [name, setName] = useState<[number, number] | null>(null), [way, setWay] = useState<-1 | 1 | null>(null)
  if (!u) return <><Back title="ING's sentence" /><p>This one has been read.</p></>
  const pick = (i: number): void => {
    if (amounts.includes(i)) return setAmount(i)
    setName(name === null || (name[0] === i && name[1] === i) ? (name ? null : [i, i]) : i < name[0] ? [i, name[1]] : i > name[1] ? [name[0], i] : [i, i])
  }
  const clash = name !== null && amount !== null && amount >= name[0] && amount <= name[1]
  const taught = way !== null && amount !== null && name !== null && !clash ? teach(u.title, u.text, amount, name, way) : null
  const seen = taught ? read(u.title, u.text, [taught]) : null
  const rest = all.length > 0
  const done = (t: ReturnType<typeof teach>): void => { save((x) => readAgain({ ...x, taught: [t, ...x.taught.filter((y) => y.re !== t.re)] })); go('home') }
  return (
    <><Back title="Help it read this" /><p>ING wrote this on {date(u.at.slice(0, 10))}. Tap the words that are the shop or person. The amount is yellow; tap another number if that is wrong.</p>
      <div style={{ margin: '18px 0' }}>{all.map((w, i) => <button key={i} aria-pressed={i === amount || (name !== null && i >= name[0] && i <= name[1])} className={`word ${i === amount ? 'a' : name !== null && i >= name[0] && i <= name[1] ? 'n' : ''}`} onClick={() => pick(i)}>{w}</button>)}</div>
      <h2>Which way did the money go?</h2><div className="chips wrap"><Chip on={way === -1} tap={() => setWay(-1)}>I paid</Chip><Chip on={way === 1} tap={() => setWay(1)}>I received</Chip></div>
      {clash && <p style={{ marginTop: 14 }}>The amount is inside the name. Tap one word to start the name again.</p>}
      {seen?.kind === 'payment' && <p style={{ marginTop: 18 }}>So: <b>{eur(Math.abs(seen.cents))}</b> {seen.cents < 0 ? 'to' : 'from'} <b>{seen.name}</b>.</p>}
      <button className="main" style={{ width: '100%', marginTop: 18 }} disabled={seen?.kind !== 'payment'} onClick={() => taught && done(taught)}>Read it like this from now on</button>
      {rest && <button className="link" style={{ marginTop: 8 }} onClick={() => done(teach(u.title, u.text, null, null, 0))}>This is not a payment</button>}
      <p className="soft sm" style={{ marginTop: 12 }}>{amount !== null && amountOf(all[amount] ?? '') === null ? 'That number is not an amount.' : 'Sentences like it are then read by themselves, whatever the shop and the amount.'}</p></>
  )
}

export function Cash({ s, today, go }: Screen) {
  const [text, setText] = useState(''), [name, setName] = useState(''), [cat, setCat] = useState<string | null>(null), cents = typed(text), who = name.trim() || 'Cash'
  const add = (): void => {
    if (!cents) return
    save((x) => { const key = keyOf(who); return { ...x, pays: [...x.pays, { id: `cash.${Date.now()}`, at: status().now.slice(0, 16), cents: -cents, name: who, key, cat: cat ?? guess(x, key, who)?.cat ?? 'other', is: 'spend', src: 'cash' }] } })
    go('home')
  }
  return (
    <><Back title="Cash payment" /><label className="field"><span>How much, in €</span><input type="text" inputMode="decimal" autoFocus value={text} onChange={(e) => setText(e.target.value)} /></label><label className="field"><span>Where (you can leave this out)</span><input type="text" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} /></label>
      <h2>For what?</h2><div className="chips wrap">{s.cats.map((c) => <Chip key={c.id} on={cat === c.id} tap={() => setCat(c.id)}>{c.name}</Chip>)}</div>
      <button className="main" style={{ width: '100%', marginTop: 24 }} disabled={!cents} onClick={add}>Add {cents ? eur(cents) : 'it'}</button><p className="soft sm" style={{ marginTop: 10 }}>Counted today, {date(today)}. Taking cash out of a machine is counted when ING reports it, so add only cash you had already.</p></>
  )
}
