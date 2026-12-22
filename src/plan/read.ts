import { excludedTransactionIds, treatmentOf } from '../analysis/income'
import { liveTransactionsBetween } from '../analysis/transactionsInRange'
import { spendsOf } from '../battery/rank'
import { resolveMany } from '../db/annotations'
import { db } from '../db/db'
import { addMonths } from '../lib/dates'

export interface MoneyRow { id: string; accountId: string; date: string; cents: number; description: string; categoryId: string | null }
export interface Money { spent: MoneyRow[]; income: MoneyRow[]; saved: MoneyRow[]; newest: string | null }

/**
 * The money of the last `months` months and the running one, sorted into spending, income and money put aside by the same
 * rules every other screen uses (spendsOf, treatmentOf, excluded transfer legs). Amounts are positive magnitudes, by bank date.
 */
export async function readMoney(today: string, months: number): Promise<Money> {
  const last = today.slice(0, 7)
  const all = Array.from({ length: months + 1 }, (_, i) => addMonths(last, i - months))
  const bank = (await liveTransactionsBetween(all[0] ?? last, last)).filter((t) => t.valueDate <= today)
  const [resolved, spends, categories, excluded] = await Promise.all([
    resolveMany(bank), spendsOf(bank), db.categories.toArray(), Promise.all(all.map((m) => excludedTransactionIds(m))),
  ])
  const kindOf = new Map(categories.map((c) => [c.id, c.kind as string | null]))
  const byId = new Map(bank.map((t) => [t.id, t]))
  const out = new Set(excluded.flatMap((s) => [...s]))
  const spentIds = new Set(spends.map((s) => s.id))
  const money: Money = { spent: [], income: [], saved: [], newest: null }
  for (const r of resolved) {
    const t = byId.get(r.id)
    if (!t) continue
    if (money.newest === null || t.valueDate > money.newest) money.newest = t.valueDate
    const kind = r.categoryId === null ? null : kindOf.get(r.categoryId) ?? null
    const row = { id: t.id, accountId: t.accountId, date: t.valueDate, cents: Math.abs(t.amountCents), description: t.description, categoryId: r.categoryId }
    if (spentIds.has(t.id)) money.spent.push(row)
    else if (t.amountCents < 0 && treatmentOf(r.kind, kind) === 'savings') money.saved.push(row)
    else if (t.amountCents > 0 && r.kind === 'income' && kind !== 'internal' && !out.has(t.id)) money.income.push(row)
  }
  return money
}

export const totalOf = (rows: readonly MoneyRow[]): number => rows.reduce((n, r) => n + r.cents, 0)
