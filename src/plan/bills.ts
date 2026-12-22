import { addDays } from '../lib/dates'
import { recurringPreview, type RecurringView } from '../recurring/store'
import { payeeName } from '../recurring/store'
import { db } from '../db/db'

export interface Bill { id: string; name: string; date: string; cents: number; late: boolean }

/** A payment to plan around: still running, with a date. A weekly one is a habit unless the owner has said it recurs. */
const isBill = (v: RecurringView): boolean =>
  !v.cancelled && !v.lapsed && v.expectedNextDate !== null && (v.frequency !== 'weekly' || v.confirmedByUser)

const STEP: Record<string, number> = { weekly: 7, monthly: 30, quarterly: 91, annual: 365 }

/** The bills expected from today up to, and not including, `until`; one that is late counts as due today. Soonest first. */
export async function billsUntil(today: string, until: string): Promise<Bill[]> {
  const views = (await recurringPreview(today)).filter(isBill)
  const merchants = new Map((await db.merchants.toArray()).map((m) => [m.id, m.canonicalName]))
  const bills: Bill[] = []
  for (const v of views) {
    let date = v.expectedNextDate as string
    const late = date < today
    if (late) date = today
    for (let i = 0; date < until && i < 60; i++) {
      bills.push({ id: `${v.id}|${i}`, name: merchants.get(v.merchantId) ?? payeeName(v.merchantId), date, cents: v.amountCents, late: late && i === 0 })
      date = addDays(date, STEP[v.frequency] ?? 366)
    }
  }
  return bills.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.name < b.name ? -1 : 1))
}
