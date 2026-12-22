import { db } from '../db/db'
import type { CategoryRule } from '../db/schema'
import { getSettings } from '../db/seed'
import { payeeKey, payeeLabel } from '../lib/payee'

/**
 * Files every payment to one payee under a category: the ones already here and the ones still to come. It is a rule about
 * exactly that payee, replacing any earlier one, and like every rule it is applied when a transaction is read: nothing is
 * written on the transactions, and a category set by hand on one of them still wins.
 */
export async function filePayee(description: string, categoryId: string): Promise<void> {
  const payee = payeeKey(description)
  if (payee === null) throw new Error('The bank gives no name for this payment, so there is nothing to recognise the others by.')
  await db.transaction('rw', db.categories, db.settings, async () => {
    if ((await db.categories.get(categoryId)) === undefined) throw new Error('Choose a category that exists.')
    const rules = (await getSettings()).categoryRules ?? []
    await db.settings.update('singleton', {
      categoryRules: [...rules.filter((r) => r.payee !== payee), { id: `rule.${crypto.randomUUID()}`, contains: payeeLabel(description), payee, categoryId }],
    })
  })
}

/** How many other live payments went to the same payee. */
export async function othersOfPayee(id: string, description: string): Promise<number> {
  const payee = payeeKey(description)
  if (payee === null) return 0
  return db.transactions.filter((t) => t.id !== id && t.deletedAt === null && payeeKey(t.description) === payee).count()
}

/** Puts the rules back as they were, to undo a filing. */
export async function restoreRules(rules: readonly CategoryRule[]): Promise<void> {
  await db.settings.update('singleton', { categoryRules: [...rules] })
}
