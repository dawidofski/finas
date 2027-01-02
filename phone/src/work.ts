import { formatEur } from '../../src/lib/money'
import { fold } from '../../src/lib/text'
import { goalOf, isDaily, monday, monthFacts, incomeMonth, spentByDay, unusual, weekOf, addDays, addMonths } from './figures'
import { guess, keyOf } from './guess'
import { COLORS, day, type Is, type Payment, type State, type Unread } from './model'
import { amountOf, looksLikeAmount, read, teach, words } from './read'
import { goesThere } from './stocks'
import { subscriptions } from './subs'

/** One notification as the phone kept it. `n` only ever goes up. */
export interface Notice { n: number; id: string; at: string; title: string; text: string; src?: string; hidden?: boolean }
export interface Action { label: string; do: string }
/** Something the app puts in the phone's notification shade. */
export interface Tell { id: string; title: string; body: string; tile: boolean; open: string; actions: Action[] }

const REFUND = /\b(DEVOLUCION|REEMBOLSO|DEVUELTO|RETROCESION)\b/
const PAY = /\b(NOMINA|SALARIO|PENSION|PRESTACION)\b/
const OWN = /\b(TRASPASO|CUENTA NARANJA|ENTRE TUS CUENTAS|REDONDEO)\b/

/** What a payment is: what the owner said about this place, else what the bank's words make plain, else for money in: ask. */
export function isOf(s: State, key: string, cents: number, words: string): Is {
  const told = s.places[key]?.is
  if (told !== undefined && (cents > 0) === (told === 'income' || told === 'back' || (told === 'own' && cents > 0))) return told
  if (told === 'own') return 'own'
  const w = fold(words).toUpperCase().replace(/\bCUENTA NOMINA\b/g, 'CUENTA')
  if (OWN.test(w)) return 'own'
  if (cents < 0) return 'spend'
  return REFUND.test(w) ? 'back' : PAY.test(w) ? 'income' : 'ask'
}

export function paymentFrom(s: State, n: { id: string; at: string; title: string; text: string; from?: 'wallet' }, r: { cents: number; name: string; description: string }): Payment {
  const key = keyOf(r.description)
  const stocks = goesThere(s, key, `${r.name} ${n.title} ${n.text}`), is = stocks ? 'own' : isOf(s, key, r.cents, `${n.title} ${n.text}`)
  const g = is === 'spend' ? guess(s, key, `${n.title} ${r.description}`) : null
  return { id: n.id, at: n.at.replace(' ', 'T'), cents: r.cents, name: r.name, key, cat: g?.cat ?? null, ...(g?.sure === undefined ? {} : { sure: g.sure }), is, src: 'notice', raw: [n.title, n.text], ...(stocks ? { stocks } : {}), ...(n.from ? { from: n.from } : {}) }
}

const minutes = (at: string): number => Date.parse(`${at}:00Z`) / 60_000
/** "Mercadona" and "MERCADONA GRAN VIA", or "McDonald's" and "MCDONALDS SOL". */
function samePlace(a: Payment, b: Payment): boolean {
  const l = (p: Payment): string[] => p.key.split(' ').filter((w) => w.length > 2), x = a.key.replace(/[^\p{L}\p{N}]/gu, ''), y = b.key.replace(/[^\p{L}\p{N}]/gu, '')
  return l(a).some((w) => l(b).includes(w)) || (Math.min(x.length, y.length) > 4 && (x.startsWith(y) || y.startsWith(x)))
}
/**
 * Adds a payment, unless the other app has already told of it: ING and Google Wallet both announce one tap of the phone. The same
 * amount from the other app is the same payment within half a day at the same place, or within five minutes when the names differ.
 */
export function put(s: State, p: Payment): { state: State; same: boolean } {
  const far = (q: Payment): number => Math.abs(minutes(q.at) - minutes(p.at))
  const fits = p.cents >= 0 || p.alone || isPerson(p) ? [] : s.pays.filter((q) => q.src === 'notice' && q.from !== p.from && q.cents === p.cents && !q.twin && !q.alone && !isPerson(q) && far(q) <= (samePlace(p, q) ? 720 : 5))
  const q = fits.sort((a, b) => Number(samePlace(p, b)) - Number(samePlace(p, a)) || far(a) - far(b))[0]
  if (!q) return { state: { ...s, pays: [...s.pays, p] }, same: false }
  // The two apps may spell a shop differently: what the owner said about one spelling holds for the other.
  const here = s.places[q.key]?.cat, there = s.places[p.key]?.cat, near = samePlace(p, q)
  const { sure, ...rest } = q
  const joined: Payment = near && !s.places[q.key]?.mixed && here === undefined && there !== undefined && q.is === 'spend' && (q.cat === null || sure !== undefined) ? { ...rest, cat: there, twin: p } : { ...q, twin: p }
  const mixed = near && (s.places[q.key]?.mixed || s.places[p.key]?.mixed)
  const places = mixed ? { ...s.places, [q.key]: differs(s.places[q.key]), [p.key]: differs(s.places[p.key]) } : near && here !== undefined && there === undefined ? { ...s.places, [p.key]: { ...s.places[p.key], cat: here } } : s.places
  return { state: { ...s, places, pays: s.pays.map((x) => (x.id === q.id ? joined : x)) }, same: true }
}
/** The owner says the two were different payments after all. */
export function split(s: State, id: string): State {
  return { ...s, pays: s.pays.flatMap((p) => { if (p.id !== id || !p.twin) return [p]; const { twin, ...rest } = p; return [{ ...rest, alone: true as const }, { ...twin, alone: true as const }] }) }
}
/** Back to a sentence that has to be explained. What the other app said about it stands. */
export function unreadAgain(s: State, id: string): State {
  const p = s.pays.find((x) => x.id === id)
  if (!p?.raw) return s
  return { ...s, pays: [...s.pays.filter((x) => x.id !== id), ...(p.twin ? [p.twin] : [])], unread: [...s.unread, { id, at: p.at, title: p.raw[0], text: p.raw[1], ...(p.from ? { from: p.from } : {}) }] }
}

/** Takes in what the phone has kept since last time. Returns the new state and the payments that are new in it. */
export function take(s: State, notices: readonly Notice[]): { state: State; fresh: Payment[]; unread: Unread[] } {
  let state = s
  const fresh: Payment[] = [], unread: Unread[] = []
  for (const n of [...notices].sort((a, b) => a.n - b.n)) {
    if (n.n <= state.last) continue
    const from = n.src === 'wallet' ? { from: 'wallet' as const } : { from: undefined }
    const there = state.pays.some((p) => p.id === n.id || p.twin?.id === n.id) || state.unread.some((u) => u.id === n.id)
    const r = there ? { kind: 'ignore' as const } : n.hidden ? { kind: 'unread' as const } : read(n.title, n.text, state.taught, from.from)
    state = { ...state, last: n.n }
    if (r.kind === 'payment') {
      const p = paymentFrom(state, { ...n, ...from }, r), done = put(state, p)
      if (!done.same) fresh.push(p)
      state = done.state
    } else if (r.kind === 'unread') {
      const u = { id: n.id, at: n.at.replace(' ', 'T'), title: n.title, text: n.text, ...(from.from ? { from: from.from } : {}), ...(n.hidden ? { hidden: true as const } : {}) }
      unread.push(u); state = { ...state, unread: [...state.unread, u] }
    }
  }
  return { state, fresh, unread }
}

/** What a message said whose words Android kept from the app, as the owner found it in the bank's own app. Null: it was no payment. */
export function fillIn(s: State, id: string, what: { cents: number; name: string } | null): State {
  const u = s.unread.find((x) => x.id === id)
  if (!u) return s
  const state = { ...s, unread: s.unread.filter((x) => x.id !== id) }
  if (!what) return state
  const { raw: _, ...p } = paymentFrom(state, { id, at: u.at, title: '', text: '', ...(u.from ? { from: u.from } : {}) }, { ...what, description: what.name })
  return put(state, { ...p, is: what.cents > 0 ? 'income' : 'spend' }).state
}

/**
 * The reader used to drop, unseen, a message whose amount has no word for euros. Those still on the phone are read once more. The
 * rest are left alone: a payment the owner removed must not come back.
 */
export const READER = 1
export function rescue(s: State, notices: readonly Notice[]): State {
  if (s.reader === READER) return s
  const missed = notices.filter((n) => n.n <= s.last && n.src !== 'wallet' && (n.hidden || !/€|\bEUR\b|\beuros?\b/i.test(`${n.title} ${n.text}`)))
  return { ...take({ ...s, last: 0 }, missed).state, last: s.last, reader: READER }
}

/** While the phone does not let the app read, days are unknown. Taking them for days without spending would be a lie. */
export function watch(s: State, access: boolean, today: string): State {
  const open = s.cover.some((c) => c.to === null)
  if (!s.set || open === access) return s
  if (access) return { ...s, cover: [...s.cover, { from: today, to: null }] }
  const until = addDays(today, -1)
  return { ...s, cover: s.cover.flatMap((c) => (c.to !== null ? [c] : c.from <= until ? [{ ...c, to: until }] : [])) }
}

/** Android had stopped the listener without a word. The days from when it last listened until it did again are not known after all. */
export function deafened(s: State, gap: { from: string; to: string } | undefined): State {
  const id = gap && `${gap.from}|${gap.to}`
  if (!gap || s.gap === id) return s
  const { from, to } = gap
  return { ...s, gap: id as string, cover: from >= to ? s.cover : s.cover.flatMap((c) => c.old || c.from >= to || (c.to !== null && c.to < from) ? [c] : [
    ...(c.from < from ? [{ from: c.from, to: addDays(from, -1) }] : []), ...(c.to === null || c.to >= to ? [{ from: to, to: c.to }] : [])]) }
}

/** After the owner explained a sentence: everything waiting that it now fits is read. */
export function readAgain(s: State): State {
  let state = s
  for (const u of s.unread) {
    if (u.hidden) continue
    const r = read(u.title, u.text, state.taught, u.from)
    if (r.kind === 'unread') continue
    state = { ...state, unread: state.unread.filter((x) => x.id !== u.id) }
    if (r.kind === 'payment') state = put(state, paymentFrom(state, u, r)).state
  }
  return state
}

const marked = (s: State, p: Payment, right: boolean, today: string): State => {
  if (p.sure === undefined) return s
  const w = monday(today), [n, ok] = s.score[w] ?? [0, 0]
  return { ...s, score: { ...s.score, [w]: [n + 1, ok + (right ? 1 : 0)] } }
}

type Place = State['places'][string]
const always = (v: Place | undefined, cat: string): Place => { const { mixed: _, ...rest } = v ?? {}; return { ...rest, cat } }
const differs = (v: Place | undefined): Place => { const { cat: _, ...rest } = v ?? {}; return { ...rest, mixed: true } }
/** The same for each name the place goes by: ING and Google Wallet may spell it differently. */
const placed = (s: State, p: Payment, f: (v: Place | undefined) => Place): State['places'] =>
  ({ ...s.places, [p.key]: f(s.places[p.key]), ...(p.twin && samePlace(p, p.twin) ? { [p.twin.key]: f(s.places[p.twin.key]) } : {}) })
const filed = (p: Payment, cat: string): Payment => { const { sure: _, ...rest } = p; return { ...rest, cat } }
const alike = (p: Payment) => (x: Payment): boolean => x.id !== p.id && x.key === p.key && x.is === 'spend'

/**
 * The owner says what a payment is for. The first answer about a place is taken for the place: payments there without a category
 * get it, and so do the ones to come. An answer never changes the category another payment already has. When it differs from one,
 * different things are bought there, and from then on each payment is filed by itself. A person is not a place: money sent to
 * someone is always filed one payment at a time.
 */
export function setCategory(s: State, id: string, cat: string, today: string): State {
  const p = s.pays.find((x) => x.id === id)
  if (!p) return s
  const state = marked(s, p, p.cat === cat, today), here = s.pays.filter(alike(p))
  // What the bank of the web app's days called it says little about the place, unless the owner's answer was the same.
  const mixed = s.places[p.key]?.mixed === true || here.some((x) => x.cat !== null && x.cat !== cat && (x.src !== 'old' || x.cat === s.places[p.key]?.cat))
  const follow = !mixed && !isPerson(p)
  return {
    ...state,
    places: isPerson(p) ? state.places : placed(state, p, (v) => (mixed ? differs(v) : always(v, cat))),
    pays: state.pays.map((x) => (x.id === id ? { ...filed(x, cat), said: true } : follow && alike(p)(x) && (x.cat === null || x.cat === cat) ? filed(x, cat) : x)),
  }
}
/** The owner says the answer holds for the whole place after all. Payments they filed one by one stay as they are. */
export function forAll(s: State, id: string): State {
  const p = s.pays.find((x) => x.id === id), cat = p?.cat
  if (!p || !cat || isPerson(p)) return s
  return { ...s, places: placed(s, p, (v) => always(v, cat)), pays: s.pays.map((x) => (x.id === id || (alike(p)(x) && !x.said) ? filed(x, cat) : x)) }
}
/** The owner says the answer was for this payment only. The ones that had followed it are guesses again, or have no category. */
export function onlyThis(s: State, id: string): State {
  const p = s.pays.find((x) => x.id === id), was = p && s.places[p.key]?.cat
  if (!p || isPerson(p)) return s
  const followed = (x: Payment): boolean => alike(p)(x) && !x.said && x.cat !== null && x.cat === was && x.cat === p.cat
  const state: State = { ...s, places: placed(s, p, differs), pays: s.pays.map((x) => (x.id === id ? { ...x, said: true } : x)) }
  const rest = { ...state, pays: state.pays.filter((x) => !followed(x)) }
  return { ...state, pays: state.pays.map((x) => {
    if (!followed(x)) return x
    const g = guess(rest, x.key, `${x.raw?.[0] ?? ''} ${x.name}`), { sure: _, ...bare } = x
    return g ? { ...bare, cat: g.cat, ...(g.sure === undefined ? {} : { sure: g.sure }) } : x.src === 'old' ? x : { ...bare, cat: null }
  }) }
}
/** Payments to look back on: a week old or more, above the owner's amount, no fixed cost, not answered. After five weeks they are let go. */
export const worthDue = (s: State, today: string): Payment[] => {
  const over = s.worthOver, from = addDays(today, -35), to = addDays(today, -7)
  return over === null ? [] : s.pays.filter((p) => isDaily(s, p) && -p.cents > over && p.worth === undefined && day(p) >= from && day(p) <= to).sort((a, b) => (a.at < b.at ? -1 : 1))
}
/** Changes what the owner said about one payment. Undefined takes it back. */
export const note = (s: State, id: string, what: { plan?: Payment['plan'] | undefined; worth?: Payment['worth'] | undefined }): State =>
  ({ ...s, pays: s.pays.map((p) => { if (p.id !== id) return p; const { plan, worth, ...rest } = { ...p, ...what }; return { ...rest, ...(plan ? { plan } : {}), ...(worth ? { worth } : {}) } }) })
export const isPerson = (p: Payment): boolean => /^(BIZUM|TRANSFERENCIA)\b/.test(p.key)

/** The owner says what money in (or out) was. Remembered for the sender, so it is asked once. */
export function setIs(s: State, id: string, is: Is): State {
  const p = s.pays.find((x) => x.id === id)
  if (!p) return s
  return {
    ...s, places: { ...s.places, [p.key]: { ...s.places[p.key], is, stocks: false } },
    pays: s.pays.map((x) => { if (x.id !== id && (x.key !== p.key || x.is !== 'ask' || x.cents <= 0)) return x; const { stocks: _, ...rest } = x; return { ...rest, is } }),
  }
}

/**
 * The app had the direction wrong: what it took for spending was money coming in, or the other way round. That sentence from that
 * same sender is read right from now on. Only from that sender: the bank may use the same words for money going out to others.
 */
export function turn(s: State, id: string, is: Is): State {
  const p = s.pays.find((x) => x.id === id)
  if (!p) return s
  const key = keyOf(p.name), way = p.cents < 0 ? 1 : -1
  const said = p.raw ? words(...p.raw) : [], at = said.findIndex((w) => looksLikeAmount(w) && amountOf(w) === Math.abs(p.cents))
  const t = p.raw && at >= 0 ? teach(...p.raw, at, null, way, p.name) : null
  const same = (x: Payment): boolean => t !== null && x.raw !== undefined && x.from === p.from && Math.sign(x.cents) === Math.sign(p.cents) && (x.cat === null || x.sure !== undefined) && new RegExp(t.re, 'u').test(words(...x.raw).join(' '))
  return {
    ...s, taught: t ? [t, ...s.taught.filter((x) => x.re !== t.re)] : s.taught, places: { ...s.places, [key]: { ...s.places[key], is, stocks: false } },
    pays: s.pays.map((x) => {
      if (x.id !== id && !same(x)) return x
      const { sure: _, month: __, stocks: ___, said: ____, ...rest } = x
      return { ...rest, key, cents: -x.cents, is, cat: is === 'spend' ? s.places[key]?.cat ?? null : null }
    }),
  }
}

/** A category of the owner's own. A name that is there already gives that one, not a second. */
export function addCategory(s: State, name: string): { state: State; id: string } {
  const said = name.trim(), there = s.cats.find((c) => fold(c.name).toLowerCase() === fold(said).toLowerCase())
  if (there) return { state: s, id: there.id }
  let n = Date.now()
  while (s.cats.some((c) => c.id === `own.${n}`)) n++
  const used = (k: string): number => s.cats.filter((c) => c.color === k).length
  const color = [...COLORS].sort((a, b) => used(a) - used(b))[0] ?? 'teal'
  return { state: { ...s, cats: [...s.cats, { id: `own.${n}`, name: said, color, budget: null, fixed: false }] }, id: `own.${n}` }
}

export const apply = (s: State, what: string, today: string): State => {
  const [verb = '', id = '', arg = ''] = what.split('|')
  if (verb === 'cat') return setCategory(s, id, arg, today)
  if (verb === 'is' && ['income', 'back', 'own', 'spend'].includes(arg)) return setIs(s, id, arg as Is)
  if (verb === 'sub' && (arg === 'yes' || arg === 'no')) return { ...s, subs: { ...s.subs, [id]: arg } }
  return s
}

const eur = formatEur
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export const monthName = (m: string): string => MONTHS[Number(m.slice(5, 7)) - 1] ?? m

export function leftToday(s: State, today: string): number { return goalOf(s, today) - (spentByDay(s).get(today) ?? 0) }
export const leftText = (cents: number): string => (cents >= 0 ? `${eur(cents)} left today` : `${eur(-cents)} over today`)

export function tellPayment(s: State, p: Payment, today: string): Tell {
  const base = { id: p.id, tile: isDaily(s, p), open: `payment/${p.id}` }
  if (p.is === 'ask') return { ...base, title: `${eur(p.cents)} came in`, body: `${p.name}. Is this income, or money paid back?`, actions: [{ label: 'Income', do: `is|${p.id}|income` }, { label: 'Paid back', do: `is|${p.id}|back` }, { label: 'My own', do: `is|${p.id}|own` }] }
  if (p.is === 'income') {
    const m = incomeMonth(p), f = monthFacts(s, m, today)
    return { ...base, title: `${eur(p.cents)} came in`, body: `Counted as ${monthName(m)} income.${f.kept === null ? '' : ` With your goals you keep about ${eur(Math.round(f.kept / 100) * 100).replace(',00', '')}.`}`, actions: [{ label: 'Not income', do: `is|${p.id}|back` }] }
  }
  if (p.is !== 'spend') return { ...base, title: `${eur(Math.abs(p.cents))} ${p.cents > 0 ? 'came back' : 'moved'}`, body: p.name, actions: [] }
  const odd = unusual(s, p)
  const title = isDaily(s, p) ? leftText(leftToday(s, today)) : `${eur(-p.cents)} paid`
  const cat = s.cats.find((c) => c.id === p.cat)
  const said = `${p.name}, ${eur(-p.cents)}.${odd ? ` You usually pay about ${eur(odd.usual)}.` : ''}`
  if (cat && p.sure === undefined) return { ...base, title, body: `${said} ${cat.name}.`, actions: [] }
  const first = cat ? [{ label: 'Right', do: `cat|${p.id}|${cat.id}` }] : []
  // The ones used most come first, so a category the owner made gets a button too. Those used at this very place come before all.
  const used = (id: string): number => s.pays.filter((x) => x.cat === id && x.sure === undefined).reduce((a, x) => a + (x.key === p.key ? 1e6 : 1), 0)
  const usual = s.cats.filter((c) => c.id !== p.cat && !c.fixed).sort((a, b) => used(b.id) - used(a.id)).slice(0, cat ? 1 : 2).map((c) => ({ label: c.name, do: `cat|${p.id}|${c.id}` }))
  return { ...base, title, body: cat ? `${said} ${cat.name}?` : `${said} ${s.places[p.key]?.mixed ? 'What was it for?' : 'What kind of place is it?'}`, actions: [...first, ...usual, { label: 'More', do: `open|payment/${p.id}` }] }
}

/** Once a day: what is about to be charged, and what looks like a new subscription. Each is said a single time. */
export function morning(s: State, today: string): { state: State; tells: Tell[] } {
  const { subs, maybe } = subscriptions(s, today)
  const all: Tell[] = [
    ...subs.filter((x) => x.next === addDays(today, 1)).map((x) => ({ id: `due|${x.key}|${x.next}`, title: `${x.name} tomorrow`, body: `${eur(x.cents)}${x.every === 'year' ? ', once a year. Cancel today if you no longer want it.' : '.'}`, tile: false, open: 'subs', actions: [] })),
    ...maybe.map((x) => ({ id: `maybe|${x.key}`, title: `Is ${x.name} a subscription?`, body: `${eur(x.cents)}, ${x.dates.length === 1 ? 'paid once so far' : `paid ${x.dates.length} times`}.`, tile: false, open: 'subs', actions: [{ label: 'Yes, keep watch', do: `sub|${x.key}|yes` }, { label: 'No', do: `sub|${x.key}|no` }] })),
  ].filter((t) => !s.told.includes(t.id))
  return { state: all.length === 0 ? s : { ...s, told: [...s.told, ...all.map((t) => t.id)].slice(-200) }, tells: all }
}

/** What the widget needs to draw itself, and to go on being right after midnight without the app being opened. */
export function widgetOf(s: State, today: string): { date: string; wd: number; we: number; hide: boolean; set: boolean; last: number; days: { d: string; spent: number }[] } {
  const spent = spentByDay(s)
  return { date: today, wd: s.goal.wd, we: s.goal.we, hide: s.hide, set: s.set, last: s.last, days: weekOf(today).map((d) => ({ d, spent: spent.get(d) ?? 0 })) }
}
export { addMonths, day }
