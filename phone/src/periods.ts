import { addDays, addMonths, isDaily, known, monday, monthOf } from './figures'
import type { Payment, Per, State } from './model'

/** The first day of the day, week, month or year that `iso` is in, and the same `n` further on. */
export const startOf = (per: Per, iso: string): string => per === 'day' ? iso : per === 'week' ? monday(iso) : per === 'month' ? `${monthOf(iso)}-01` : `${iso.slice(0, 4)}-01-01`
export const move = (per: Per, start: string, n: number): string =>
  per === 'day' ? addDays(start, n) : per === 'week' ? addDays(start, 7 * n) : per === 'month' ? `${addMonths(monthOf(start), n)}-01` : `${String(Number(start.slice(0, 4)) + n).padStart(4, '0')}-01-01`
export const endOf = (per: Per, start: string): string => addDays(move(per, start, 1), -1)
const between = (a: string, b: string): number => Math.round((Date.parse(b) - Date.parse(a)) / 864e5)

/** What was spent from the start of one day until a moment on a later one. */
const upTo = (pays: Payment[], from: string, to: string): Payment[] => pays.filter((p) => p.at >= from && p.at <= to)
export const total = (l: Payment[]): number => l.reduce((n, p) => n - p.cents, 0)

export interface Side { start: string; end: string; /** All of it. */ all: Payment[]; /** The part that is compared. */ part: Payment[]; seen: number; of: number }
export interface Compared { now: Side; then: Side; running: boolean }
/**
 * One period beside an earlier one. The one still running is compared up to the same moment: Wednesday 14:00 with last week's
 * Wednesday 14:00, never three days with seven. `seen` is how many of the compared days the app was counting on.
 */
export function compare(s: State, per: Per, start: string, back: number, now: string, fixed: boolean): Compared {
  const today = now.slice(0, 10), pays = s.pays.filter((p) => (fixed ? p.is === 'spend' : isDaily(s, p)))
  const running = startOf(per, today) === start
  const side = (from: string): Side => {
    const end = endOf(per, from), day = running ? [addDays(from, between(start, today)), end].sort()[0] as string : end
    let seen = 0, of = 0
    for (let d = from; d <= day; d = addDays(d, 1)) { of++; if (known(s, d)) seen++ }
    return { start: from, end, all: upTo(pays, from, `${end}T99`), part: upTo(pays, from, running ? `${day}T${now.slice(11, 16)}` : `${end}T99`), seen, of }
  }
  return { now: side(start), then: side(move(per, start, -back)), running }
}

export interface Slice { id: string | null; name: string; color: string; cents: number }
/** Payments by category, always in the same order, so that two months can be laid side by side. Null: no category, or one that is gone. */
export function byCategory(s: State, l: Payment[]): Slice[] {
  const of = (id: string | null): number => total(l.filter((p) => (id === null ? !s.cats.some((c) => c.id === p.cat) : p.cat === id)))
  return [...s.cats.map((c) => ({ id: c.id as string | null, name: c.name, color: c.color as string })), { id: null, name: 'Not answered yet', color: 'yolk' }].map((c) => ({ ...c, cents: of(c.id) }))
}

export interface Bar { start: string; cents: number; /** None of its days were seen, so nothing is known about it. */ blank: boolean }
export function bars(s: State, per: Per, today: string, fixed: boolean): Bar[] {
  const n = { day: 14, week: 12, month: 12, year: 5 }[per], here = startOf(per, today), first = move(per, here, 1 - n)
  const sums = new Map<string, number>()
  for (const p of s.pays) if (p.at >= first && (fixed ? p.is === 'spend' : isDaily(s, p))) { const k = startOf(per, p.at.slice(0, 10)); sums.set(k, (sums.get(k) ?? 0) - p.cents) }
  return Array.from({ length: n }, (_, i) => {
    const start = move(per, first, i), end = endOf(per, start)
    return { start, cents: sums.get(start) ?? 0, blank: !s.cover.some((c) => c.from <= end && (c.to === null || c.to >= start)) }
  })
}
