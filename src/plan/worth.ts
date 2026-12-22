import Dexie from 'dexie'
import { db } from '../db/db'
import { investmentEvents } from '../investments/store'
import { summarise } from '../investments/trading212'
import { addDays, addMonths, formatMonthTitle } from '../lib/dates'

export interface WorthPoint { month: string; label: string; cents: number }

/**
 * What everything came to at the end of each of the last `months` months and now: the bank's own balance beside the last
 * movement of each account up to then, plus what the Trading 212 holdings had cost by then. A month before any account has
 * a movement is left out rather than drawn as nothing.
 */
export async function worthOverTime(today: string, months = 12): Promise<WorthPoint[]> {
  const accounts = (await db.accounts.toArray()).filter((a) => !a.archived)
  const events = await investmentEvents()
  const month = today.slice(0, 7)
  const points: WorthPoint[] = []
  for (let i = months; i >= 0; i--) {
    const m = addMonths(month, -i)
    const end = i === 0 ? today : addDays(`${addMonths(m, 1)}-01`, -1)
    let cents = 0
    let known = false
    for (const a of accounts) {
      const last = await db.transactions.where('[accountId+valueDate]').between([a.id, Dexie.minKey], [a.id, end], true, true).last()
      if (!last) continue
      const day = await db.transactions.where('[accountId+valueDate]').equals([a.id, last.valueDate]).toArray()
      // The newest row of a day is the one nearest the top of the newest file, as in accountBalances.
      cents += day.reduce((b, r) => (r.createdAt > b.createdAt || (r.createdAt === b.createdAt && r.fileSeq < b.fileSeq) ? r : b), last).balanceCents
      known = true
    }
    const held = events.filter((e) => e.date <= end)
    if (held.length > 0) { cents += summarise(held).investedCents; known = true }
    if (known) points.push({ month: m, label: formatMonthTitle(m), cents })
  }
  return points
}
