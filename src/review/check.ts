import { markChecked, resolveMany, type ResolvedTransaction } from '../db/annotations'
import { db } from '../db/db'
import { isShop, payeeKey, payeeLabel } from '../lib/payee'

/**
 * Checking payments a shop at a time. A statement brings hundreds of rows and most are the same few shops again, so the
 * owner is asked about the shop once and not about every visit.
 */

/** What there is anything to check about. A round-up and a move between own accounts leave the owner nothing to decide. */
export const needsCheck = (t: Pick<ResolvedTransaction, 'reviewed' | 'kind' | 'deletedAt'>): boolean =>
  !t.reviewed && t.deletedAt === null && (t.kind === 'spend' || t.kind === 'income')

export interface CheckGroup {
  key: string
  label: string
  /** A description that belongs to the group, which is what filing the whole payee starts from. */
  description: string
  /** False for transfers, Bizum and cash: the same words can cover different people, so one answer may not fit them all. */
  shop: boolean
  ids: string[]
  totalCents: number
  newest: string
  /** The category they are all under now; null for none; 'several' when they differ. */
  categoryId: string | null | 'several'
}

/** Everything still to check, grouped by who was paid: the payees with the most payments first, then the most recent. */
export async function checkGroups(): Promise<CheckGroup[]> {
  const open = (await resolveMany(await db.transactions.filter((t) => t.deletedAt === null).toArray())).filter(needsCheck)
  const bank = new Map((await db.transactions.bulkGet(open.map((t) => t.id))).flatMap((t) => (t ? [[t.id, t.description] as const] : [])))
  const groups = new Map<string, CheckGroup>()
  for (const t of open) {
    const description = bank.get(t.id) ?? t.description
    // Money in and money out are never one answer, whatever the line says.
    const key = `${t.amountCents < 0 ? 'out' : 'in'}|${payeeKey(description) ?? t.id}`
    const g = groups.get(key)
    if (!g) {
      groups.set(key, { key, label: payeeLabel(description), description, shop: isShop(description), ids: [t.id], totalCents: t.amountCents, newest: t.valueDate, categoryId: t.categoryId })
      continue
    }
    g.ids.push(t.id)
    g.totalCents += t.amountCents
    if (t.valueDate > g.newest) g.newest = t.valueDate
    if (g.categoryId !== t.categoryId) g.categoryId = 'several'
  }
  return [...groups.values()].sort((a, b) => b.ids.length - a.ids.length || (a.newest < b.newest ? 1 : a.newest > b.newest ? -1 : a.key < b.key ? -1 : 1))
}

/** Counts everything dated before `date` as checked, and gives back what it changed so it can be undone. */
export async function checkEverythingBefore(date: string): Promise<string[]> {
  const open = (await resolveMany(await db.transactions.where('valueDate').below(date).toArray())).filter(needsCheck)
  const ids = open.map((t) => t.id)
  await markChecked(ids, true)
  return ids
}
