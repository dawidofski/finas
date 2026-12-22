import { monthlyBudget } from '../budget/month'
import { saveAllocation } from '../budget/allocations'
import { addMonths } from '../lib/dates'
import { medianOf } from '../lib/stats'

export interface Suggested { categoryId: string; label: string; cents: number }

const MONTHS = 3
const STEP_CENTS = 500

/**
 * A budget worked out from what was really spent: for each category, the middle of the last three complete months (a month
 * without that category counts as 0, a month without any records is left out), rounded up to the next 5 euros. A category
 * that comes to nothing in most months is left out. Largest first. Writes nothing.
 */
export async function suggestBudget(today: string): Promise<Suggested[]> {
  const month = today.slice(0, 7)
  const months = (await Promise.all(Array.from({ length: MONTHS }, (_, i) => monthlyBudget(addMonths(month, -1 - i), today)))).filter((b) => b.totals.spentCents > 0)
  const labels = new Map<string, string>()
  for (const b of months) for (const l of b.lines) if (l.targetKind === 'category' && l.targetId !== '') labels.set(l.targetId, l.label)
  return [...labels].map(([categoryId, label]) => {
    const middle = medianOf(months.map((b) => Math.max(0, b.lines.find((l) => l.targetKind === 'category' && l.targetId === categoryId)?.spentCents ?? 0))) ?? 0
    return { categoryId, label, cents: Math.ceil(middle / STEP_CENTS) * STEP_CENTS }
  }).filter((s) => s.cents > 0).sort((a, b) => b.cents - a.cents || (a.categoryId < b.categoryId ? -1 : 1))
}

/** Saves the suggestions as fixed monthly amounts, in force from this month on. */
export async function saveSuggested(lines: readonly Suggested[], today: string): Promise<void> {
  for (const l of lines) {
    await saveAllocation({ categoryId: l.categoryId, savingsGoalId: null, percentBp: null, fixedCents: l.cents, effectiveFrom: `${today.slice(0, 7)}-01`, note: null })
  }
}
