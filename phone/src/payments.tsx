import { useState } from 'react'
import { fold } from '../../src/lib/text'
import { addDays, addMonths, incomeMonth, isDaily, monday, monthOf, unusual, weekend } from './figures'
import { guess, keyOf } from './guess'
import { isStocks, setStocks } from './stocks'
import { subscriptions } from './subs'
import { day, hour, recurs, sorted, type Every, type Is, type Payment, type State } from './model'
import { amountOf, looksLikeAmount, read, teach, words } from './read'
import { addCategory, fillIn, forAll, isPerson, note, onlyThis, readAgain, setCategory, setIs, split, turn, unreadAgain, worthDue } from './work'
import { phone, status } from './bridge'
import { isDelivery } from './detail'
import { From } from './savings'
import { Icon } from './tile'
import { Back, Chip, date, eur, look, month, Num, Row, save, typed, weekday, type Screen } from './ui'

/** What is chosen on the filter screen. Kept while the app is open, not longer: the list opens whole next time. */
const F = { when: 'month' as 'week' | 'month' | 'quarter' | 'all' | 'dates', from: '', to: '', day: 'all' as 'all' | 'wd' | 'we', time: new Set<string>(), cat: new Set<string>(), min: 0, max: Infinity, find: '', search: false }
const TIMES: Record<string, [number, number]> = { Morning: [5, 12], Afternoon: [12, 17], Evening: [17, 21], Night: [21, 29] }
const range = (today: string): [string, string] => F.when === 'week' ? [monday(today), today] : F.when === 'month' ? [`${monthOf(today)}-01`, today] : F.when === 'quarter' ? [`${addMonths(monthOf(today), -2)}-01`, today] : F.when === 'dates' ? (F.from && F.to && F.from > F.to ? [F.to, F.from] : [F.from || '0000', F.to || today]) : ['0000', '9999']
const inTime = (p: Payment): boolean => F.time.size === 0 || (p.src !== 'old' && [...F.time].some((t) => { const [a, b] = TIMES[t] as [number, number]; const h = hour(p) < 5 ? hour(p) + 24 : hour(p); return h >= a && h < b }))
/** What was typed in the search: a shop, a person, a category, or an amount ("12" finds 12,00 to 12,99). */
function found(s: State, p: Payment, find: string): boolean {
  if (find === '') return true
  const cents = typed(find), all = [p.name, p.twin?.name ?? '', look(s, p).label].some((t) => fold(t).toLowerCase().includes(find))
  return all || (cents !== null && (/[.,]\d{1,2}\s?€?$/.test(find) ? Math.abs(p.cents) === cents : Math.floor(Math.abs(p.cents) / 100) * 100 === cents))
}
function hits(s: State, today: string, noAmount = false): Payment[] {
  const [a, b] = range(today), find = fold(F.find).toLowerCase().trim(), low = Math.min(F.min, F.max), high = Math.max(F.min, F.max)
  return sorted(s.pays).filter((p) => day(p) >= a && day(p) <= b && (F.day === 'all' || (F.day === 'we') === weekend(day(p))) && inTime(p) && (F.cat.size === 0 || (p.is === 'spend' && F.cat.has(p.cat ?? 'none')) || (F.cat.has('again') && p.is === 'spend' && recurs(s, p.key)) || (F.cat.has('in') && p.cents > 0 && p.is !== 'own'))
    && (noAmount || (Math.abs(p.cents) >= low && Math.abs(p.cents) <= high)) && found(s, p, find))
}
/** The list opens on this month; a search looks through everything. */
const base = (): 'all' | 'month' => (F.search ? 'all' : 'month')
const clear = (): void => { F.when = base(); F.from = ''; F.to = ''; F.day = 'all'; F.time.clear(); F.cat.clear(); F.min = 0; F.max = Infinity }
/** The list, opened on one category between two days. */
export const only = (cat: string | null, from: string, to: string): void => { F.search = false; F.find = ''; clear(); F.when = 'dates'; F.from = from; F.to = to; F.cat.add(cat ?? 'none') }
const count = (): number => Number(F.when !== base()) + Number(F.day !== 'all') + F.time.size + F.cat.size + Number(F.min > 0 || F.max < Infinity)
const flip = <T,>(set: Set<T>, v: T): void => { if (!set.delete(v)) set.add(v) }

function Bars({ s, list, today }: { s: State; list: Payment[]; today: string }) {
  const first = list[0] ? day(list[0]) : today, from = F.when === 'all' ? first : range(today)[0] === '0000' ? first : range(today)[0], to = F.when === 'dates' ? range(today)[1] : today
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

function Search({ today, redo }: { today: string; redo: (f: () => void) => () => void }) {
  const show = (c: number): string => (c === 0 || c === Infinity ? '' : (c / 100).toFixed(c % 100 ? 2 : 0).replace('.', ','))
  const [low, setLow] = useState(show(F.min)), [high, setHigh] = useState(show(F.max)), bad = [low, high].some((t) => t.trim() !== '' && typed(t) === null)
  const dates = (k: 'from' | 'to', v: string): void => { F[k] = v; F.when = F.from || F.to ? 'dates' : 'all' }
  return (
    <div className="find"><input type="text" autoFocus aria-label="Shop, person, category or amount" placeholder="Shop, person or amount" value={F.find} onChange={(e) => redo(() => { F.find = e.target.value })()} />
      <div className="pair"><span>Between</span><input type="text" inputMode="decimal" aria-label="Amount from, in €" placeholder="0 €" value={low} onChange={(e) => { setLow(e.target.value); redo(() => { F.min = typed(e.target.value) ?? 0 })() }} /><span>and</span><input type="text" inputMode="decimal" aria-label="Amount to, in €" placeholder="any €" value={high} onChange={(e) => { setHigh(e.target.value); redo(() => { F.max = typed(e.target.value) ?? Infinity })() }} /></div>
      {bad && <p className="sm">Write an amount like 12 or 12,50.</p>}
      <div className="pair dates"><input type="date" aria-label="From this day" max={today} value={F.from} onChange={(e) => redo(() => dates('from', e.target.value))()} /><span>to</span><input type="date" aria-label="To this day" max={today} value={F.to} onChange={(e) => redo(() => dates('to', e.target.value))()} /></div></div>
  )
}

export function Payments({ s, today, go }: Screen) {
  const [, again] = useState(0), [show, setShow] = useState(60)
  const redo = (f: () => void) => () => { f(); setShow(60); again((n) => n + 1) }
  const list = hits(s, today), spends = list.filter((p) => p.is === 'spend'), total = -spends.reduce((a, p) => a + p.cents, 0), on = count()
  const seen = [...list].reverse().slice(0, show), days = [...new Set(seen.map(day))]
  return (
    <><div className="top"><h1>Payments</h1><button aria-label={F.search ? 'Close the search' : 'Search'} aria-expanded={F.search} onClick={redo(() => { if (F.search) { F.find = ''; F.search = false; clear() } else { F.search = true; if (F.when === 'month') F.when = 'all' } })}><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">{F.search ? <path d="M6 6l12 12M18 6L6 18" /> : <><circle cx="10.5" cy="10.5" r="6" /><path d="M15 15l5 5" /></>}</svg></button></div>
      {F.search && <Search today={today} redo={redo} />}
      <div className="chips"><Chip on={on > 0} tap={() => go('filters')}>{on > 0 ? `Filters, ${on} on` : 'All filters'}</Chip><Chip on={F.day === 'we'} tap={redo(() => { F.day = F.day === 'we' ? 'all' : 'we' })}>Weekends</Chip><Chip on={F.day === 'wd'} tap={redo(() => { F.day = F.day === 'wd' ? 'all' : 'wd' })}>Weekdays</Chip>{s.cats.map((c) => <Chip key={c.id} on={F.cat.has(c.id)} tap={redo(() => flip(F.cat, c.id))}>{c.name}</Chip>)}</div>
      <div className="row" style={{ margin: '20px 0 10px' }}><Num size={34}>{s.hide ? '•••' : eur(total)}</Num><span className="soft sm">{F.search ? `${list.length} found${spends.length === list.length ? '' : `, ${spends.length} spent`}` : <>{spends.length} {spends.length === 1 ? 'payment' : `payments${s.hide || spends.length === 0 ? '' : `, ${eur(total / spends.length)} each`}`}</>}</span></div><Bars s={s} list={list} today={today} />
      {days.map((d) => { const l = seen.filter((p) => day(p) === d), out = -l.filter((p) => p.is === 'spend').reduce((a, p) => a + p.cents, 0); return <section key={d}><div className="day"><span>{d === today ? 'Today' : d === addDays(today, -1) ? 'Yesterday' : `${weekday(d)} ${date(d)}${d.slice(0, 4) === today.slice(0, 4) ? '' : ` ${d.slice(0, 4)}`}`}</span><span>{out > 0 && !s.hide ? eur(out) : ''}</span></div>{l.map((p) => <Row key={p.id} s={s} p={p} go={go} />)}</section> })}
      {list.length === 0 && <p style={{ padding: '24px 0' }}>{F.search ? 'Nothing matches.' : on > 0 ? 'Nothing matches. Take a filter off to see more.' : 'No payments this month yet.'}</p>}
      {list.length > show && <button className="link" onClick={() => setShow(show + 100)}>Show more</button>}
      <button className="link" onClick={() => go('cash')}>Add a payment</button></>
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
      <h2>Category</h2><div className="chips wrap">{[...s.cats.map((c) => [c.id, c.name]), ['none', 'No category'], ['again', 'Recurring'], ['in', 'Money in']].map(([id = '', name]) => <Chip key={id} on={F.cat.has(id)} tap={redo(() => flip(F.cat, id))}>{name}</Chip>)}</div>
      <div className="row"><h2>Amount</h2><span className="sm r">{eur(F.min, F.min % 100 === 0)} {F.max === Infinity ? 'and up' : `to ${eur(F.max, F.max % 100 === 0)}`}</span></div>
      <svg viewBox="0 0 320 46" width="100%" aria-hidden="true">{bins.map((v, i) => <rect key={i} x={i * 16} y={46 - (v / most) * 44} width="14" height={(v / most) * 44} fill={(i + 1) * step > F.min && i * step < F.max ? 'var(--cobalt)' : 'var(--grout)'} />)}</svg>
      <label className="sm soft">At least<input type="range" min="0" max="20" value={Math.min(20, F.min / step)} aria-valuetext={eur(F.min, true)} onChange={(e) => redo(() => { F.min = Math.round(Number(e.target.value) * step); if (F.max < F.min) F.max = F.min })()} /></label>
      <label className="sm soft">At most<input type="range" min="0" max="20" value={F.max === Infinity ? 20 : Math.min(20, F.max / step)} aria-valuetext={F.max === Infinity ? 'No limit' : eur(F.max, true)} onChange={(e) => redo(() => { const v = Number(e.target.value); F.max = v === 20 ? Infinity : Math.round(v * step); if (F.min > F.max) F.min = F.max })()} /></label>
      <div className="foot"><button className="link" onClick={redo(() => { clear() })}>Clear</button><button className="main" onClick={() => go('payments')}>Show {n} {n === 1 ? 'payment' : 'payments'}</button></div></>
  )
}

/** The categories to choose from, and room to make one that is missing. */
function Pick({ s, on, tap }: { s: State; on: string | null; tap: (id: string) => void }) {
  const [name, setName] = useState<string | null>(null)
  const add = (): void => { if (!name?.trim()) return; let id = ''; save((x) => { const r = addCategory(x, name); id = r.id; return r.state }); setName(null); tap(id) }
  return <><div className="chips wrap">{s.cats.map((c) => <Chip key={c.id} on={on === c.id} tap={() => tap(c.id)}>{c.name}</Chip>)}{name === null && <button className="chip new" onClick={() => setName('')}>+ New category</button>}</div>
    {name !== null && <form onSubmit={(e) => { e.preventDefault(); add() }}><label className="field"><span>Name of the new category</span><input type="text" autoFocus value={name} maxLength={24} enterKeyHint="done" onChange={(e) => setName(e.target.value)} /></label><div style={{ display: 'flex', gap: 16, marginTop: 10, alignItems: 'center' }}><button className="main" type="submit" disabled={name.trim() === ''}>Add and use it</button><button className="link" type="button" onClick={() => setName(null)}>Cancel</button></div></form>}</>
}

export function Detail({ s, today, go, id }: Screen & { id: string }) {
  const [sure, setSure] = useState(false)
  const p = s.pays.find((x) => x.id === id)
  if (!p) return <><Back title="Payment" /><p>This payment is no longer here.</p></>
  const l = look(s, p), same = s.pays.filter((x) => x.key === p.key && x.id !== p.id), odd = unusual(s, p)
  const { subs, bills } = subscriptions(s, today), known = s.subs[p.key], often: Every | 'no' = [...subs, ...bills].find((x) => x.key === p.key)?.every ?? (known === undefined || known === 'no' ? 'no' : known === 'yes' ? 'month' : known)
  const is = (v: Is | 'in' | 'out' | 'stocks'): void => { save((x) => (v === 'stocks' ? setStocks(x, p.id) : v === 'in' ? turn(x, p.id, 'income') : v === 'out' ? turn(x, p.id, 'spend') : setIs(x, p.id, v))); phone.untell(p.id) }
  return (
    <><Back title={p.name} />
      <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}><Icon of={l.icon} color={l.color} size={52} /><div><Num size={36}>{p.cents > 0 ? '+' : ''}{eur(p.cents > 0 ? p.cents : -p.cents)}</Num><p className="soft sm" style={{ marginTop: 6 }}>{weekday(day(p))} {date(day(p))}{p.src === 'old' ? '' : `, ${p.at.slice(11)}`}{isDelivery(p) ? ', food delivery' : ''}</p></div></div>
      {odd && <p style={{ marginTop: 14 }}>You usually pay about {eur(odd.usual)}.</p>}
      {p.is === 'spend' && <><h2>{s.places[p.key]?.mixed ? 'What was it for?' : 'What kind of place is it?'}</h2><Pick s={s} on={p.cat} tap={(c) => { save((x) => setCategory(x, p.id, c, today)); phone.untell(p.id) }} />
        {(p.sure !== undefined || isPerson(p)) && <p className="sm soft" style={{ marginTop: 10 }}>{p.sure !== undefined ? `This was a guess, ${p.sure}% sure. Tap to confirm or change it.` : 'Only for this payment: money sent to a person can be for anything.'}</p>}
        {p.sure === undefined && p.cat !== null && !isPerson(p) && <><h2>For which {p.name} payments?</h2><div className="chips wrap"><Chip on={s.places[p.key]?.mixed === true} tap={() => save((x) => onlyThis(x, p.id))}>Only this one</Chip><Chip on={s.places[p.key]?.cat === p.cat} tap={() => save((x) => forAll(x, p.id))}>All of them</Chip></div>
          {(s.places[p.key]?.mixed || s.places[p.key]?.cat === p.cat) && <p className="sm soft" style={{ marginTop: 10 }}>{s.places[p.key]?.mixed ? 'You are asked about each new one.' : 'New ones too. The ones you set yourself stay as they are.'}</p>}</>}</>}
      {isDaily(s, p) && <><h2>Planned or impulse?</h2><div className="chips wrap">{([['planned', 'Planned'], ['impulse', 'Impulse']] as const).map(([k, t]) => <Chip key={k} on={p.plan === k} tap={() => save((x) => note(x, p.id, { plan: p.plan === k ? undefined : k }))}>{t}</Chip>)}</div></>}
      {p.is === 'spend' && (p.worth !== undefined || worthDue(s, today).some((x) => x.id === p.id)) && <><h2>Worth it?</h2><div className="chips wrap">{([['yes', 'Yes'], ['no', 'No'], ['skip', 'Skip']] as const).map(([k, t]) => <Chip key={k} on={p.worth === k} tap={() => save((x) => note(x, p.id, { worth: p.worth === k ? undefined : k }))}>{t}</Chip>)}</div></>}
      <h2>{p.cents > 0 ? 'What was this money?' : 'Is it spending?'}</h2><div className="chips wrap">{(p.cents > 0 ? ([['income', 'Income'], ['back', 'Paid back'], ['own', 'From my own account'], ['stocks', 'From Trading 212'], ['out', 'No, I paid this']] as const) : ([['spend', 'Yes'], ['in', 'No, it is income'], ['own', 'No, to my own account'], ['stocks', 'No, to Trading 212']] as const)).map(([k, t]) => <Chip key={k} on={k === 'stocks' ? isStocks(p) : p.is === k && !isStocks(p)} tap={() => is(k)}>{t}</Chip>)}</div>
      {p.is === 'spend' && <><h2>Is it recurring?</h2><div className="chips wrap">{([['no', 'No'], ['week', 'Every week'], ['month', 'Every month'], ['quarter', 'Every 3 months'], ['year', 'Every year']] as const).map(([k, t]) => <Chip key={k} on={often === k} tap={() => save((x) => ({ ...x, subs: { ...x.subs, [p.key]: k } }))}>{t}</Chip>)}</div>
        {often !== 'no' && <p className="sm soft" style={{ marginTop: 10 }}>Every {p.name} payment is kept out of the daily goal, and listed under Patterns, Subscriptions.</p>}</>}
      {p.is === 'income' && <><h2>For which month?</h2><div className="chips wrap">{[monthOf(p.at), addMonths(monthOf(p.at), 1)].map((m) => <Chip key={m} on={incomeMonth(p) === m} tap={() => save((x) => ({ ...x, pays: x.pays.map((q) => (q.id === p.id ? { ...q, month: m } : q)) }))}>{month(m)}</Chip>)}</div></>}
      {p.is === 'income' && <From key={p.id} s={s} p={p} />}
      {same.length > 0 && <><h2>{same.length} more here</h2>{sorted(same).reverse().slice(0, 5).map((x) => <Row key={x.id} s={s} p={x} go={go} />)}</>}
      {p.raw && <><h2>What {p.from ? 'Google Wallet' : 'ING'} said</h2><p className="soft">{p.raw.join(' ').trim()}</p><button className="link" onClick={() => { save((x) => unreadAgain(x, p.id)); location.replace(`#teach/${encodeURIComponent(p.id)}`) }}>It was read wrong</button></>}
      {p.twin && <><h2>{p.twin.from ? 'Google Wallet' : 'ING'} told of it too</h2><p className="soft">{p.twin.raw?.join(' ').trim()}</p><p className="sm soft" style={{ marginTop: 6 }}>Taken for the same payment, so it is counted once.</p><button className="link" onClick={() => save((x) => split(x, p.id))}>These were two payments</button></>}
      <div style={{ marginTop: 24 }}>{sure ? <><p>Delete this payment for good? Every total is worked out again without it.</p><button className="link" onClick={() => { save((x) => ({ ...x, pays: x.pays.filter((q) => q.id !== p.id) })); history.back() }}>Delete it</button><button className="link" onClick={() => setSure(false)}>Keep it</button></> : <button className="link" onClick={() => setSure(true)}>Delete this payment</button>}</div></>
  )
}

/** ING or Google Wallet sent a sentence the app cannot read. The owner taps the amount and the name in it; the pattern is remembered. */
export function Teach(p: Screen & { id: string }) {
  return p.s.unread.find((x) => x.id === p.id)?.hidden ? <Hidden {...p} /> : <Explain {...p} />
}
function Explain({ s, go, id }: Screen & { id: string }) {
  const u = s.unread.find((x) => x.id === id)
  const all = u ? words(u.title, u.text) : [], amounts = all.flatMap((w, i) => (looksLikeAmount(w) ? [i] : [])), euro = amounts.filter((i) => /€|eur/i.test(all[i] ?? '') || /^(€|EUR|euros?)[.,;]?$/i.test(all[i + 1] ?? ''))
  const [amount, setAmount] = useState<number | null>(euro[0] ?? amounts[0] ?? null), [name, setName] = useState<[number, number] | null>(null), [way, setWay] = useState<-1 | 1 | 2 | null>(null)
  if (!u) return <><Back title="This sentence" /><p>This one has been read.</p></>
  const pick = (i: number): void => {
    if (amounts.includes(i)) return setAmount(i)
    setName(name === null || (name[0] === i && name[1] === i) ? (name ? null : [i, i]) : i < name[0] ? [i, name[1]] : i > name[1] ? [name[0], i] : [i, i])
  }
  const clash = name !== null && amount !== null && amount >= name[0] && amount <= name[1]
  const taught = way !== null && amount !== null && (name !== null || way === 2) && !clash ? teach(u.title, u.text, amount, name, way === -1 ? -1 : 1, name === null ? 'Income' : undefined) : null
  const seen = taught ? read(u.title, u.text, [taught]) : null
  const rest = all.length > 0
  const done = (t: ReturnType<typeof teach>): void => {
    let ask = false
    save((x) => { const y = readAgain({ ...x, taught: [t, ...x.taught.filter((z) => z.re !== t.re)] }), z = way === 2 && t.way === 1 ? setIs(y, u.id, 'income') : y; ask = z.pays.some((p) => p.id === u.id && p.is === 'ask'); return z })
    phone.untell(u.id); go(ask ? `payment/${encodeURIComponent(u.id)}` : 'home')
  }
  return (
    <><Back title="Help it read this" /><p>{u.from ? 'Google Wallet' : 'ING'} wrote this on {date(u.at.slice(0, 10))}. Tap the words that are the shop or person. The amount is yellow; tap another number if that is wrong.</p>
      <div style={{ margin: '18px 0' }}>{all.map((w, i) => <button key={i} aria-pressed={i === amount || (name !== null && i >= name[0] && i <= name[1])} className={`word ${i === amount ? 'a' : name !== null && i >= name[0] && i <= name[1] ? 'n' : ''}`} onClick={() => pick(i)}>{w}</button>)}</div>
      <h2>Which way did the money go?</h2><div className="chips wrap"><Chip on={way === -1} tap={() => setWay(-1)}>I paid</Chip><Chip on={way === 2} tap={() => setWay(2)}>Income</Chip><Chip on={way === 1} tap={() => setWay(1)}>Other money in</Chip></div>
      {way === 2 && name === null && <p className="soft sm" style={{ marginTop: 10 }}>If it says who it is from, tap that. If not, leave it.</p>}
      {clash && <p style={{ marginTop: 14 }}>The amount is inside the name. Tap one word to start the name again.</p>}
      {seen?.kind === 'payment' && <p style={{ marginTop: 18 }}>So: <b>{eur(Math.abs(seen.cents))}</b> {seen.cents < 0 ? 'to' : 'from'} <b>{seen.name}</b>.</p>}
      <button className="main" style={{ width: '100%', marginTop: 18 }} disabled={seen?.kind !== 'payment'} onClick={() => taught && done(taught)}>Read it like this from now on</button>
      {rest && <button className="link" style={{ marginTop: 8 }} onClick={() => done(teach(u.title, u.text, null, null, 0))}>This is not a payment</button>}
      <p className="soft sm" style={{ marginTop: 12 }}>{amount !== null && amountOf(all[amount] ?? '') === null ? 'That number is not an amount.' : 'Sentences like it are then read by themselves, whatever the shop and the amount.'}</p></>
  )
}

/** Android took the message for a security code, so only that there was one is known. The owner types what it said, or that it was nothing. */
function Hidden({ s, go, id }: Screen & { id: string }) {
  const u = s.unread.find((x) => x.id === id), [text, setText] = useState(''), [name, setName] = useState(''), cents = typed(text), bank = u?.from ? 'Google Wallet' : 'ING'
  if (!u) return null
  const next = (what: { cents: number; name: string } | null): void => {
    let more: string | undefined
    save((x) => { const y = fillIn(x, id, what); more = y.unread.find((v) => v.hidden)?.id; return y })
    phone.untell(id); if (more) location.replace(`#teach/${encodeURIComponent(more)}`); else go('home')
  }
  return (
    <><Back title="A hidden message" /><p>{bank} sent this on <b>{date(u.at.slice(0, 10))} at {u.at.slice(11, 16)}</b>. Android took it for a security code and kept the words from this app. Look it up in {bank}.</p>
      <label className="field"><span>How much, in €</span><input type="text" inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} /></label><label className="field"><span>Shop, company or person</span><input type="text" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} /></label>
      <button className="main" style={{ width: '100%', marginTop: 18 }} disabled={!cents || name.trim() === ''} onClick={() => cents && next({ cents: -cents, name: name.trim() })}>I paid this</button>
      <button className="main" style={{ width: '100%', marginTop: 10 }} disabled={!cents} onClick={() => cents && next({ cents, name: name.trim() || 'Income' })}>This was income</button>
      <button className="link" style={{ marginTop: 8 }} onClick={() => next(null)}>It was not a payment</button>
      <h2>Stop this happening</h2><p>Turn off <b>Enhanced notifications</b>, or choose <b>None</b> if Android asks which app. Some Samsung phones do not have this setting.</p><button className="link" onClick={() => phone.ask('assistant')}>Open notification settings</button>
      <p className="soft sm">Every app you let read notifications can then see security codes too. To allow only Finance, run this once from a computer, then turn reading off and on in Settings:</p><p className="sm" style={{ overflowWrap: 'anywhere', userSelect: 'all', marginTop: 8 }}>adb shell appops set io.github.dawidofski.finas RECEIVE_SENSITIVE_NOTIFICATIONS allow</p></>
  )
}

/** A payment no notification told of: cash, or one the app missed. */
export function Cash({ s, today, go }: Screen) {
  const [text, setText] = useState(''), [name, setName] = useState(''), [cat, setCat] = useState<string | null>(null), [how, setHow] = useState<'cash' | 'card' | 'in'>('cash'), [on, setOn] = useState(today), [time, setTime] = useState('')
  const cents = typed(text), who = name.trim() || (how === 'cash' ? 'Cash' : how === 'in' ? 'Income' : ''), day0 = on || today, ready = !!cents && who !== '' && day0 <= today
  const twice = cents ? s.pays.find((p) => day(p) === day0 && Math.abs(p.cents) === cents && p.src !== 'old') : undefined
  const add = (): void => {
    if (!cents || !ready) return
    const now = status().now.slice(0, 16), at = `${day0}T${time || (day0 === today ? now.slice(11) : '12:00')}`
    save((x) => {
      const key = keyOf(who), base = { id: `${how === 'cash' ? 'cash' : 'typed'}.${Date.now()}`, at, name: who, key, src: how === 'cash' ? 'cash' as const : 'notice' as const }
      if (how === 'in') return { ...x, pays: [...x.pays, { ...base, cents, cat: null, is: 'income' }] }
      const g = cat === null ? guess(x, key, who) : null
      return { ...x, pays: [...x.pays, { ...base, cents: -cents, cat: cat ?? g?.cat ?? (how === 'cash' ? 'other' : null), ...(cat === null ? {} : { said: true as const }), ...(g?.sure === undefined ? {} : { sure: g.sure }), is: 'spend' }] }
    })
    go('home')
  }
  return (
    <><Back title="Add a payment" /><div className="chips wrap">{([['cash', 'Cash'], ['card', 'Card or bank'], ['in', 'Money in']] as const).map(([k, t]) => <Chip key={k} on={how === k} tap={() => setHow(k)}>{t}</Chip>)}</div>
      <label className="field"><span>How much, in €</span><input type="text" inputMode="decimal" autoFocus value={text} onChange={(e) => setText(e.target.value)} /></label><label className="field"><span>{how === 'cash' ? 'Where (you can leave this out)' : how === 'card' ? 'Shop, company or person' : 'From whom (you can leave this out)'}</span><input type="text" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} /></label>
      <div style={{ display: 'flex', gap: 12, marginTop: 14 }}><label style={{ flex: 3 }}><span className="sm">Day</span><input type="date" value={on} max={today} onChange={(e) => setOn(e.target.value)} /></label><label style={{ flex: 2 }}><span className="sm">Time, if known</span><input type="time" value={time} onChange={(e) => setTime(e.target.value)} /></label></div>
      {how !== 'in' && <><h2>For what?</h2><Pick s={s} on={cat} tap={setCat} /></>}
      {twice && <p style={{ marginTop: 18 }}>There is already one of {eur(Math.abs(twice.cents))} that day: <b>{twice.name}</b>. Add it only if this is another.</p>}
      <button className="main" style={{ width: '100%', marginTop: 24 }} disabled={!ready} onClick={add}>Add {cents ? eur(cents) : 'it'}</button><p className="soft sm" style={{ marginTop: 10 }}>{how === 'cash' ? 'Taking cash out of a machine is counted when ING reports it, so add only cash you had already.' : 'Only for what Finance missed. What ING tells it is added by itself.'}</p></>
  )
}
