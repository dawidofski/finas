import { fold } from '../../src/lib/text'
import { addDays, known, monthOf, weekOf } from './figures'
import { day, recurs, sorted, type Category, type Every, type Payment, type State } from './model'
import { subscriptions } from './subs'
import { isPerson } from './work'

/** One payment as another app gets it. Null is always "not known", never nothing or zero. */
export interface Single {
  id: string
  at: string
  timeKnown: boolean
  cents: number
  currency: 'EUR'
  kind: 'spend' | 'income' | 'refund' | 'own' | 'undecided'
  category: string | null
  categoryId: string | null
  fixed: boolean | null
  sure: boolean | null
  name: string
  key: string
  src: 'ing' | 'wallet' | 'cash' | 'import'
  refundOf: string | null
  recurringKey: string | null
  tags: ('delivery' | 'planned' | 'impulse')[]
  worthIt: 'yes' | 'no' | 'skip' | null
}
export interface Again {
  key: string
  name: string
  kind: 'subscription' | 'bill'
  cents: number
  currency: 'EUR'
  every: Every
  next: string | null
  last: string
  firstSeen: string
  stopped: boolean
  changes: { date: string; from: number; to: number }[]
}
/** `from` null: ever since. `to` null: still going on. */
export interface Unseen { from: string | null; to: string | null; why: 'before' | 'gap' | 'message' }
/** What Share.java keeps for the apps that may see single payments. */
export type Detail =
  | { date: string; hidden: true }
  | { date: string; hidden: false; reading: boolean; knownFrom: string | null; first: string | null; timesFrom: string | null; payments: Single[]; recurring: Again[]; cover: Unseen[] }

const DELIVERY = /\b(GLOVO(APP)?|JUST ?EAT|UBER ?EATS|DELIVEROO|BOLT FOOD|WOLT|RAPPI|FOODORA|LIEFERANDO|THUISBEZORGD|TAKEAWAY COM)\b/
export const isDelivery = (p: Payment): boolean => (p.is === 'spend' || p.is === 'back') && DELIVERY.test(fold(`${p.name} | ${p.key}`).toUpperCase().replace(/[^A-Z0-9|]+/g, ' '))

const REFUND_DAYS = 90
/**
 * The purchase a refund gives back: the one the web app had it linked to, else the only purchase at that place for exactly that
 * amount in the ninety days before. Two that fit, a part of the amount, or a person paying back: not known.
 */
export function purchaseOf(s: State, p: Payment): Payment | null {
  if (p.is !== 'back') return null
  if (p.of !== undefined) return s.pays.find((q) => q.id === p.of) ?? null
  if (isPerson(p)) return null
  const from = addDays(day(p), -REFUND_DAYS), fits = s.pays.filter((q) => q.is === 'spend' && q.key === p.key && q.cents === -p.cents && q.at <= p.at && day(q) >= from)
  return fits.length === 1 ? fits[0] ?? null : null
}
/** The category of a payment. A refund has none of its own: it gets that of the purchase, or of the place. */
export function categoryOf(s: State, p: Payment): Category | null {
  const id = p.is === 'spend' ? p.cat : p.is === 'back' ? purchaseOf(s, p)?.cat ?? s.places[p.key]?.cat ?? null : null
  return s.cats.find((c) => c.id === id) ?? null
}

/** What came back, beside the totals and not taken off them. `category` null: it could not be placed. */
export interface Refunded { today: number; week: number; month: number; days: { date: string; cents: number }[]; categories: { name: string | null; month: number }[] }
export function refunded(s: State, today: string): Refunded {
  const week = weekOf(today), back = s.pays.filter((p) => p.is === 'back'), sum = (l: Payment[]): number => l.reduce((n, p) => n + p.cents, 0)
  const from = addDays(today, -29), days = [...new Set(back.map(day))].filter((d) => d >= from && d <= today).sort(), month = back.filter((p) => monthOf(p.at) === monthOf(today)), by = new Map<string | null, number>()
  for (const p of month) { const c = categoryOf(s, p)?.name ?? null; by.set(c, (by.get(c) ?? 0) + p.cents) }
  return {
    today: sum(back.filter((p) => day(p) === today)), week: sum(back.filter((p) => week.includes(day(p)))), month: sum(month),
    days: days.map((date) => ({ date, cents: sum(back.filter((p) => day(p) === date)) })), categories: [...by].map(([name, cents]) => ({ name, month: cents })),
  }
}

/**
 * Whether the category is certain: the owner said so. False is a guess. An imported payment has the bank's own category and cash
 * without an answer went to "Something else"; which of them the owner looked at was not kept, so those are null.
 */
function sureOf(s: State, p: Payment): boolean | null {
  if (p.is === 'back') return categoryOf(s, p) ? false : null
  if (p.is !== 'spend' || p.cat === null) return null
  if (p.sure !== undefined) return false
  if (p.said) return true
  return (p.src === 'old' || (p.src === 'cash' && p.cat === 'other')) && s.places[p.key]?.cat !== p.cat ? null : true
}

const KIND = { spend: 'spend', income: 'income', back: 'refund', own: 'own', ask: 'undecided' } as const
const timed = (p: Payment): boolean => p.src !== 'old'

function single(s: State, p: Payment, again: ReadonlySet<string>): Single {
  const c = categoryOf(s, p), spend = p.is === 'spend'
  return {
    id: p.id, at: p.at, timeKnown: timed(p), cents: p.cents, currency: 'EUR', kind: KIND[p.is], category: c?.name ?? null, categoryId: c?.id ?? null, fixed: c?.fixed ?? null, sure: sureOf(s, p),
    name: p.name, key: p.key, src: p.src === 'old' ? 'import' : p.src === 'cash' ? 'cash' : p.from ?? 'ing', refundOf: purchaseOf(s, p)?.id ?? null, recurringKey: spend && again.has(p.key) ? p.key : null,
    tags: [...(isDelivery(p) ? ['delivery' as const] : []), ...(spend && p.plan ? [p.plan] : [])], worthIt: spend ? p.worth ?? null : null,
  }
}

function again(s: State, today: string): Again[] {
  const { subs, bills, over } = subscriptions(s, today), paid = new Map<string, Payment[]>()
  for (const p of sorted(s.pays)) if (p.is === 'spend' && p.cents < 0) paid.set(p.key, [...(paid.get(p.key) ?? []), p])
  return [...subs.map((x) => ({ x, stopped: false })), ...bills.map((x) => ({ x, stopped: false })), ...over.map((x) => ({ x, stopped: true }))].map(({ x, stopped }) => {
    const l = paid.get(x.key) ?? []
    return {
      key: x.key, name: x.name, kind: recurs(s, x.key) ? 'subscription' as const : 'bill' as const, cents: x.cents, currency: 'EUR' as const, every: x.every, next: stopped ? null : x.next, last: x.last, firstSeen: l[0] ? day(l[0]) : x.last, stopped,
      changes: l.flatMap((p, i) => { const q = l[i - 1]; return q && q.cents !== p.cents ? [{ date: day(p), from: -q.cents, to: -p.cents }] : [] }),
    }
  })
}

/** The days on which spending is not, or not wholly, known. */
export function unseen(s: State, today: string): Unseen[] {
  const out: Unseen[] = []
  let next: string | null = null, open = false
  for (const c of [...s.cover].sort((a, b) => (a.from < b.from ? -1 : 1))) {
    if (next === null) out.push({ from: null, to: addDays(c.from, -1), why: 'before' })
    else if (next < c.from) out.push({ from: next, to: addDays(c.from, -1), why: 'gap' })
    if (c.to === null) { open = true; break }
    const end = addDays(c.to, 1)
    if (next === null || end > next) next = end
  }
  if (!open) out.push(next === null ? { from: null, to: null, why: 'before' } : { from: next, to: null, why: 'gap' })
  // A message still waiting for the owner may be a payment that is not counted.
  for (const d of [...new Set(s.unread.map(day))].sort()) if (known(s, d)) out.push({ from: d, to: d, why: 'message' })
  return out
}

/** Everything the single-payment answers are made of. With amounts hidden there is nothing in it. */
export function detailOf(s: State, today: string, reading: boolean): Detail {
  if (s.hide) return { date: today, hidden: true }
  const l = sorted(s.pays), recurring = again(s, today), keys = new Set(recurring.map((r) => r.key)), time = l.find(timed)
  return {
    date: today, hidden: false, reading, knownFrom: s.cover.map((c) => c.from).sort()[0] ?? null, first: l[0] ? day(l[0]) : null, timesFrom: time ? day(time) : null,
    payments: l.map((p) => single(s, p, keys)), recurring, cover: unseen(s, today),
  }
}
