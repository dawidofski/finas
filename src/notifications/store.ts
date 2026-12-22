import Dexie from 'dexie'
import { splitCsvLine } from '../investments/trading212'
import { ruleCategoryFor } from '../categories/rules'
import { db } from '../db/db'
import type { NoticeRow } from '../db/schema'
import { getSettings } from '../db/seed'
import { addDays } from '../lib/dates'
import { nameOf, readNotice } from './read'

/**
 * Payments known only from the bank's phone notifications, handed over by the companion app (android/). They fill the days
 * between the last statement and now, and are never written among the bank's transactions: the statement is the record, and
 * a payment here is left out as soon as the statement shows it. What is kept is the notification as it was, on the settings
 * row, and it is read afresh each time.
 */
export const HEADING = 'Finance companion,1'
/** Older ones than this, counted back from the newest, are dropped. Longer than the companion keeps them (45 days). */
const KEEP_DAYS = 60
/** The bank can date a card payment some days after the notification, and a day before when it is near midnight. */
const EARLY = 1
const LATE = 6

export const isNoticeFile = (text: string): boolean => text.replace(/^\uFEFF/, '').startsWith(`${HEADING}\n`)

/** Stores the notifications not already stored. The companion sends all it holds every time, so repeats are normal. */
export async function importNotices(file: string): Promise<{ added: number }> {
  const rows: NoticeRow[] = []
  for (const line of file.replace(/^\uFEFF/, '').split('\n').slice(1)) {
    const [id, at, title, text] = splitCsvLine(line.replace(/\r$/, ''))
    if (!id || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(at ?? '') || title === undefined || text === undefined) continue
    rows.push({ id, at: at as string, title, text })
  }
  await getSettings()
  return db.transaction('rw', db.settings, async () => {
    const stored = (await db.settings.get('singleton'))?.notices ?? []
    const known = new Set(stored.map((n) => n.id))
    const fresh = rows.filter((n) => !known.has(n.id) && known.add(n.id))
    if (fresh.length === 0) return { added: 0 }
    const all = [...stored, ...fresh].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0))
    const oldest = addDays((all[all.length - 1] as NoticeRow).at.slice(0, 10), -KEEP_DAYS)
    await db.settings.update('singleton', { notices: all.filter((n) => n.at.slice(0, 10) >= oldest) })
    return { added: fresh.length }
  })
}

/** The owner's own word on a notification: money out, money in, or not a payment. */
export async function setNotice(id: string, is: NonNullable<NoticeRow['is']>): Promise<void> {
  await db.transaction('rw', db.settings, async () => {
    const stored = (await db.settings.get('singleton'))?.notices ?? []
    await db.settings.update('singleton', { notices: stored.map((n) => (n.id === id ? { ...n, is } : n)) })
  })
}

export interface Pending { id: string; date: string; cents: number; name: string; description: string; use: 'spent' | 'income' | 'saved' | 'moved' }
export interface Unclear { id: string; date: string; text: string; cents: number | null }
export interface PendingPayments {
  payments: Pending[]
  unclear: Unclear[]
  /** The first and last day a notification of any kind was handed over, or null when there are none. */
  from: string | null
  to: string | null
}

/** The account the owner lives from: the one with the most movements. A savings statement says nothing about card payments. */
async function mainAccount(): Promise<{ id: string; newest: string } | null> {
  let best: { id: string; newest: string; rows: number } | null = null
  for (const id of await db.transactions.orderBy('accountId').uniqueKeys() as string[]) {
    const range = db.transactions.where('[accountId+valueDate]').between([id, Dexie.minKey], [id, Dexie.maxKey])
    const rows = await range.count()
    const newest = (await range.last())?.valueDate
    if (newest !== undefined && (best === null || rows > best.rows)) best = { id, newest, rows }
  }
  return best
}

export async function pendingPayments(today: string): Promise<PendingPayments> {
  const settings = await getSettings()
  const notices = (settings.notices ?? []).filter((n) => n.at.slice(0, 10) <= today)
  const out: PendingPayments = { payments: [], unclear: [], from: notices[0]?.at.slice(0, 10) ?? null, to: notices[notices.length - 1]?.at.slice(0, 10) ?? null }
  if (out.from === null) return out
  const [main, categories, bank] = await Promise.all([
    mainAccount(), db.categories.toArray(), db.transactions.where('valueDate').aboveOrEqual(addDays(out.from, -EARLY)).toArray(),
  ])
  const kindOf = new Map(categories.map((c) => [c.id, c.kind]))
  const known = new Set(categories.filter((c) => c.parentId !== null).map((c) => c.id))
  const free = bank.filter((t) => t.deletedAt === null).sort((a, b) => (a.valueDate < b.valueDate ? -1 : a.valueDate > b.valueDate ? 1 : 0))
  for (const n of notices) {
    if (n.is === 'no') continue
    const date = n.at.slice(0, 10)
    const settled = main !== null && main.newest > addDays(date, LATE)
    const read = readNotice(n.title, n.text)
    const size = read.kind === 'payment' || read.kind === 'unclear' ? read.cents : null
    if (read.kind !== 'payment' && n.is === undefined) {
      if (read.kind === 'unclear' && !settled) out.unclear.push({ id: n.id, date, text: [n.title, n.text].filter(Boolean).join(': '), cents: read.cents })
      continue
    }
    if (size === null) continue
    const cents = n.is === 'out' ? -Math.abs(size) : n.is === 'in' ? Math.abs(size) : size
    // One statement line answers for one notification, so two equal coffees need two lines.
    const at = free.findIndex((t) => t.amountCents === cents && t.valueDate >= addDays(date, -EARLY) && t.valueDate <= addDays(date, LATE))
    if (at !== -1) { free.splice(at, 1); continue }
    // The statement reaches well past that day and does not show it: it was cancelled, or belongs to another account.
    if (settled) continue
    const { name, description } = read.kind === 'payment' ? read : nameOf(n.title, n.text)
    const category = ruleCategoryFor(description, settings.categoryRules ?? [], known)
    const kind = category === null ? null : kindOf.get(category) ?? null
    out.payments.push({ id: n.id, date, cents, name, description, use: kind === 'internal' ? 'moved' : cents > 0 ? 'income' : kind === 'savings' ? 'saved' : 'spent' })
  }
  return out
}
