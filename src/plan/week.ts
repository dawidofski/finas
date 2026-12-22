import { unusualIn } from '../analytics/unusual'
import { addDays } from '../lib/dates'
import { payeeLabel } from '../lib/payee'
import { medianOf } from '../lib/stats'
import { readMoney, totalOf } from './read'

export interface Week {
  /** The seven days ending on the last day the records reach. */
  from: string
  to: string
  spentCents: number
  /** The middle of the weeks before it; null with fewer than four of them on record. */
  usualCents: number | null
  /** The places most was spent at. */
  top: Array<{ label: string; cents: number }>
  /** Purchases well above what is usual for their category. */
  unusual: Array<{ id: string; label: string; cents: number; usualCents: number }>
}

const WEEKS_BEFORE = 8
const MIN_WEEKS = 4
const MIN_SAMPLE = 8

/** The latest week of records against the weeks before it. Null when there is nothing recorded in the window. */
export async function latestWeek(today: string): Promise<Week | null> {
  const money = await readMoney(today, 6)
  if (money.newest === null) return null
  const to = money.newest
  const from = addDays(to, -6)
  const within = (a: string, b: string) => money.spent.filter((r) => r.date >= a && r.date <= b)
  const rows = within(from, to)
  const oldest = money.spent.reduce<string | null>((o, r) => (o === null || r.date < o ? r.date : o), null)
  const before: number[] = []
  for (let i = 1; i <= WEEKS_BEFORE; i++) {
    const start = addDays(from, -7 * i)
    if (oldest === null || start < oldest) break
    before.push(totalOf(within(start, addDays(start, 6))))
  }
  const byPlace = new Map<string, number>()
  for (const r of rows) byPlace.set(payeeLabel(r.description), (byPlace.get(payeeLabel(r.description)) ?? 0) + r.cents)
  const inWeek = new Map(rows.map((r) => [r.id, r]))
  const unusual = unusualIn(money.spent.map((r) => ({ id: r.id, categoryId: r.categoryId, cents: r.cents, month: r.date.slice(0, 7) })), MIN_SAMPLE)
    .flatMap((u) => { const r = inWeek.get(u.transactionId); return r && u.cents > u.medianCents ? [{ id: r.id, label: payeeLabel(r.description), cents: r.cents, usualCents: u.medianCents }] : [] })
  return {
    from, to, spentCents: totalOf(rows), usualCents: before.length < MIN_WEEKS ? null : medianOf(before),
    top: [...byPlace].map(([label, cents]) => ({ label, cents })).sort((a, b) => b.cents - a.cents || (a.label < b.label ? -1 : 1)).slice(0, 3),
    unusual: unusual.sort((a, b) => b.cents - a.cents).slice(0, 3),
  }
}
