import { addDays, addMonths, daysBetween } from '../../src/lib/dates'
import { day, hour, type Payment, type State, recurs } from './model'
import { subscriptions } from './subs'

export const weekend = (iso: string): boolean => { const d = new Date(`${iso}T00:00:00Z`).getUTCDay(); return d === 0 || d === 6 }
export const monday = (iso: string): string => addDays(iso, -((new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7))
export const goalOf = (s: State, iso: string): number => (weekend(iso) ? s.goal.we : s.goal.wd)
export const monthOf = (iso: string): string => iso.slice(0, 7)
export function daysOf(month: string): string[] {
  const out: string[] = []
  for (let d = `${month}-01`; monthOf(d) === month; d = addDays(d, 1)) out.push(d)
  return out
}
export const known = (s: State, iso: string): boolean => s.cover.some((c) => c.from <= iso && (c.to === null || iso <= c.to))

/** Money spent on ordinary days: the daily goal is about this. Bills and confirmed subscriptions are not; they are fixed costs. */
export const isFixed = (s: State, p: Payment): boolean => recurs(s, p.key) || s.cats.some((c) => c.id === p.cat && c.fixed)
export const isDaily = (s: State, p: Payment): boolean => p.is === 'spend' && !isFixed(s, p)
const sum = (l: Payment[]): number => l.reduce((n, p) => n + p.cents, 0)

export function spentByDay(s: State): Map<string, number> {
  const out = new Map<string, number>()
  for (const p of s.pays) if (isDaily(s, p)) out.set(day(p), (out.get(day(p)) ?? 0) - p.cents)
  return out
}

/** Money that arrives in the last days of a month is that work's pay for the next one, unless the owner says otherwise. */
export const PAYDAY = 25
export const incomeMonth = (p: Payment): string => p.month ?? (Number(p.at.slice(8, 10)) >= PAYDAY ? addMonths(monthOf(p.at), 1) : monthOf(p.at))

export interface Month {
  month: string
  /** What came in for it, or null when nothing has yet. */
  income: number | null
  /** The income the sums use: what came in or, before it does, the lowest of the last three months. Null when there is nothing to go by. */
  counted: number | null
  fixed: number
  days: number
  /** What the days come to if every one meets its goal exactly. */
  plan: number
  kept: number | null
  planned: number | null
  /** Days of this month before the app was counting. They are taken at their goal. */
  unknown: number
}

export function monthFacts(s: State, month: string, today: string, spent = spentByDay(s)): Month {
  const inOf = (m: string): number | null => { const l = s.pays.filter((p) => p.is === 'income' && incomeMonth(p) === m); return l.length > 0 ? sum(l) : null }
  const income = inOf(month)
  const before = [1, 2, 3].flatMap((n) => { const v = inOf(addMonths(month, -n)); return v === null ? [] : [v] })
  // More than a week of it unseen: the pay may well have come in then, so there is nothing honest to say about savings.
  const blind = daysOf(month).filter((d) => d < today && !known(s, d)).length > 7
  const counted = blind ? null : income ?? (before.length > 0 ? Math.min(...before) : null)
  const inMonth = s.pays.filter((p) => monthOf(p.at) === month)
  const paid = -sum(inMonth.filter((p) => p.is === 'spend' && isFixed(s, p)))
  const { subs, bills } = subscriptions(s, today)
  const due = [...subs, ...bills].filter((x) => monthOf(x.next) === month && x.next >= today && x.last < x.next).reduce((n, x) => n + x.cents, 0)
  const back = sum(inMonth.filter((p) => p.is === 'back'))
  const all = daysOf(month)
  const plan = all.reduce((n, d) => n + goalOf(s, d), 0)
  let days = 0, unknown = 0
  for (const d of all) {
    const v = spent.get(d) ?? 0, g = goalOf(s, d)
    if (d < today && known(s, d)) days += v
    else { if (d < today) unknown++; days += Math.max(v, g) }
  }
  const fixed = paid + due
  return { month, income, counted, fixed, days, plan, unknown, kept: counted === null ? null : counted + back - fixed - days, planned: counted === null ? null : counted - fixed - plan }
}

/** What is saved: what the owner filled in, and what each finished month since then kept. */
export function savedNow(s: State, today: string): number | null {
  if (!s.saved) return null
  let total = s.saved.cents
  for (let m = s.saved.month; m < monthOf(today); m = addMonths(m, 1)) {
    const f = monthFacts(s, m, today)
    if (f.income !== null && f.kept !== null) total += f.kept
  }
  return total
}

export function streak(s: State, today: string, spent = spentByDay(s)): number {
  let n = 0
  for (let d = addDays(today, -1); known(s, d) && (spent.get(d) ?? 0) <= goalOf(s, d); d = addDays(d, -1)) n++
  return n
}

export interface Forecast { low: number; high: number; under: number; of: number }
export const FORECAST_DAYS = 14
/**
 * What today will probably cost: what is spent already, and what days of the same kind still cost after this hour. The middle
 * six of every ten of them give the range. Null until there are enough such days.
 */
export function forecast(s: State, today: string, now: number): Forecast | null {
  const start = addDays(today, -120)
  const like: string[] = []
  for (let d = start; d < today; d = addDays(d, 1)) if (known(s, d) && weekend(d) === weekend(today)) like.push(d)
  if (like.length < (weekend(today) ? 6 : 10)) return null
  const later = new Map<string, number>()
  for (const p of s.pays) if (isDaily(s, p) && hour(p) > now) later.set(day(p), (later.get(day(p)) ?? 0) - p.cents)
  const rest = like.map((d) => later.get(d) ?? 0).sort((a, b) => a - b)
  const already = spentByDay(s).get(today) ?? 0
  const at = (q: number): number => already + (rest[Math.min(rest.length - 1, Math.floor(q * rest.length))] ?? 0)
  return { low: at(0.2), high: at(0.8), under: rest.filter((r) => already + r <= goalOf(s, today)).length, of: rest.length }
}

/** A payment far above what the owner usually pays at that place, or in that category. Null when it is ordinary or there is too little to say. */
export function unusual(s: State, p: Payment): { usual: number } | null {
  if (p.is !== 'spend') return null
  const others = (f: (q: Payment) => boolean): number[] => s.pays.filter((q) => q.id !== p.id && q.is === 'spend' && q.at < p.at && f(q)).map((q) => -q.cents).sort((a, b) => a - b)
  let list = others((q) => q.key === p.key)
  if (list.length < 5) list = others((q) => q.cat !== null && q.cat === p.cat)
  if (list.length < 5) return null
  const mid = list[Math.floor(list.length / 2)] ?? 0
  const spread = list.map((v) => Math.abs(v - mid)).sort((a, b) => a - b)[Math.floor(list.length / 2)] ?? 0
  return -p.cents > Math.max(mid * 2, mid + 5 * spread, mid + 1000) ? { usual: mid } : null
}

export const weekOf = (today: string): string[] => Array.from({ length: 7 }, (_, i) => addDays(monday(today), i))
export { addDays, addMonths, daysBetween }
