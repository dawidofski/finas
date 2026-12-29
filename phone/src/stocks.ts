import { addDays, addMonths, daysBetween } from '../../src/lib/dates'
import { fold } from '../../src/lib/text'
import { day, type Move, type Payment, type State } from './model'

/** What the owner has at Trading 212: money paid in, and what it is worth. Read only, totals only. Stocks.java does the asking. */

/** One movement of money as Trading 212 gives it. */
export interface Item { type?: unknown; dateTime?: unknown; amount?: unknown; currency?: unknown; reference?: unknown }
/** The answer of one visit. `fresh`: `items` is the whole history. `other`: it is a different account from the one before. */
export interface Got {
  n: number
  at: string
  fresh: boolean
  other: boolean
  value: { totalValue?: unknown; currency?: unknown; cash?: { availableToTrade?: unknown; inPies?: unknown; reservedForOrders?: unknown }; investments?: { currentValue?: unknown } }
  items: Item[]
}

const cents = (v: unknown): number | null => (typeof v === 'number' && Number.isSafeInteger(Math.round(v * 100)) ? Math.sign(v) * Math.round(Math.abs(v) * 100) : null)
/** The API calls it "total account value" in one place and "investments value" in another. If it is the stocks alone, the cash is added. */
function total(v: Got['value']): number | null {
  const all = cents(v.totalValue), stocks = cents(v.investments?.currentValue)
  if (all === null || all !== stocks) return all
  return all + [v.cash?.availableToTrade, v.cash?.inPies, v.cash?.reservedForOrders].reduce<number>((n, x) => n + (cents(x) ?? 0), 0)
}

/** These change what the account is worth, not what was paid into it. */
const INSIDE = new Set(['FEE', 'INTEREST_ON_FREE_CASH', 'LENDING_INTEREST'])
const pad = (n: number): string => String(n).padStart(2, '0')
const local = (iso: string): string | null => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? null : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` }
function moveOf(x: Item): Move[] {
  const type = String(x.type), on = local(String(x.dateTime)), v = cents(x.amount)
  if (INSIDE.has(type)) return []
  const known = type === 'DEPOSIT' || type === 'WITHDRAW', id = [x.reference, type, x.dateTime, x.amount].join('|')
  // Without a day, an amount or a currency nothing can be added up: it stays in the list and keeps the sum unknown.
  return [{ id, on: on ?? '', cents: v === null ? 0 : type === 'WITHDRAW' ? -Math.abs(v) : v, currency: String(x.currency), as: known && on !== null && v !== null ? 1 : null }]
}

/** Takes in what was fetched. An answer without a proper total or currency changes nothing: what was there stays, with its time. */
export function takeStocks(s: State, all: readonly Got[]): State {
  let state = s
  for (const g of all) {
    const v = total(g.value), currency = g.value.currency
    // Only the newest movements, and nothing to add them to: a sum of those would be wrong.
    if (!g.fresh && !g.other && !state.stocks) continue
    if (v === null || typeof currency !== 'string' || !/^[A-Z]{3}$/.test(currency)) continue
    const was = g.other ? null : state.stocks, had = was?.moves ?? [], items = g.items.flatMap(moveOf)
    const said = new Map(had.map((m) => [m.id, m])), seen = new Set<string>()
    const moves = [...items.map((m) => said.get(m.id) ?? m), ...(g.fresh ? [] : had)].filter((m) => !seen.has(m.id) && seen.add(m.id)).sort((a, b) => (a.on < b.on ? -1 : a.on > b.on ? 1 : 0))
    const same = was !== null && was.currency === currency ? was.values : []
    state = { ...state, stocks: { currency, moves, values: [...same.filter((x) => x.at.slice(0, 10) !== g.at.slice(0, 10)), { at: g.at, cents: v }].sort((a, b) => (a.at < b.at ? -1 : 1)), fetched: g.at } }
  }
  return state
}

/** Movements of a kind the app does not know: only the owner can say whether money came in from outside. */
export const toAnswer = (s: State): Move[] => (s.stocks?.moves ?? []).filter((m) => m.as === null)
/** 1: paid in. -1: taken out. 0: neither, it moved between accounts there. */
export const answerMove = (s: State, id: string, as: 1 | -1 | 0): State =>
  s.stocks ? { ...s, stocks: { ...s.stocks, moves: s.stocks.moves.map((m) => (m.id === id ? { ...m, cents: as === 0 ? 0 : as * Math.abs(m.cents), as: 1 } : m)) } } : s

/** Money is on its way for this many days at most. */
const WAY = 5
/**
 * The day each movement counts for: the one on which the money left the bank, or came back to it, when the bank told of that. So money
 * on its way when a month ends is not missing from both sides.
 */
function days(s: State): Map<string, string> {
  const free = s.pays.filter((p) => isStocks(p) && p.src === 'notice'), out = new Map<string, string>()
  for (const m of s.stocks?.moves ?? []) {
    out.set(m.id, m.on)
    if (m.currency !== 'EUR' || m.on === '' || m.cents === 0) continue
    const i = free.findIndex((p) => { const d = m.cents > 0 ? daysBetween(day(p), m.on) : daysBetween(m.on, day(p)); return p.cents === -m.cents && d >= 0 && d <= WAY })
    if (i >= 0) out.set(m.id, day(free.splice(i, 1)[0] as Payment))
  }
  return out
}

const endOf = (month: string): string => addDays(`${addMonths(month, 1)}-01`, -1)
/** Everything paid in less everything taken out by the end of a month. Null when it is not known: the month was not over at the last visit, or a movement cannot be added. */
export function paidIn(s: State, month: string): number | null {
  const k = s.stocks, end = endOf(month)
  if (!k || k.fetched.slice(0, 10) <= end) return null
  const on = days(s), l = k.moves.filter((m) => (on.get(m.id) ?? '') <= end)
  return l.some((m) => m.as === null || m.currency !== k.currency) ? null : l.reduce((n, m) => n + m.cents, 0)
}

/** How long after a month's end a value still stands for it. */
const LATE = 3
/** What the account was worth when a month ended: the last value of its last day, else the first of the three days after. Trading 212 gives only today's, so the rest is not known. */
export function worth(s: State, month: string): { cents: number; at: string } | null {
  const end = endOf(month), l = s.stocks?.values ?? []
  return l.find((v) => v.at.slice(0, 10) >= end && v.at.slice(0, 10) <= addDays(end, LATE)) ?? null
}
/** The first month there is something to say about. */
export const firstStocks = (s: State): string | null => [s.stocks?.moves.find((m) => m.on !== '')?.on, s.stocks?.values[0]?.at].filter((d) => d !== undefined).map((d) => d.slice(0, 7)).sort()[0] ?? null

const NAME = /\bTRADING ?212\b/
export const isStocks = (p: Payment): boolean => p.is === 'own' && p.stocks === true
/** Money to or from Trading 212 by the words of the message, unless the owner said something else about this name; or by what they said. */
export function goesThere(s: State, key: string, words: string): boolean {
  const told = s.places[key]
  return told?.stocks ?? ((told?.is === undefined || told.is === 'own') && NAME.test(fold(words).toUpperCase()))
}
const there = (p: Payment): Payment => { const { sure: _, month: __, label: ___, plan: ____, worth: _____, said: ______, ...rest } = p; return { ...rest, is: 'own', cat: null, stocks: true } }
/** What was read before the app knew of this: such a payment was taken for spending, or for money to be explained. */
export function sweep(s: State): State {
  const hit = (p: Payment): boolean => !isStocks(p) && (p.is === 'spend' || p.is === 'ask' || p.is === 'own') && goesThere(s, p.key, [p.name, ...(p.raw ?? [])].join(' '))
  return s.pays.some(hit) ? { ...s, pays: s.pays.map((p) => (hit(p) ? there(p) : p)) } : s
}
/** The owner says so. It holds for every payment under that name, and for the ones to come. */
export function setStocks(s: State, id: string): State {
  const p = s.pays.find((x) => x.id === id)
  if (!p) return s
  return { ...s, places: { ...s.places, [p.key]: { ...s.places[p.key], is: 'own', stocks: true } }, pays: s.pays.map((x) => (x.id === id || (x.key === p.key && (x.is === 'spend' || x.is === 'ask' || x.is === 'own')) ? there(x) : x)) }
}
