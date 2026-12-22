import type { CategoryRule } from '../db/schema'
import { payeeKey } from '../lib/payee'
import { fold } from '../lib/text'

/** Case, accents and every kind of whitespace ignored: "Trading 212", "TRADING212" and "Tráding  212" are the same text. */
export const ruleText = (text: string): string => fold(text).toLowerCase().replace(/\s+/gu, '')

/**
 * The category the owner's first matching rule files a bank description under, or null. A rule whose category no longer
 * exists (`known`) is skipped. A rule about exactly this payee comes before any rule about
 * words; a rule with no text matches nothing. The one place this decision is made.
 */
export function ruleCategoryFor(
  description: string,
  rules: readonly CategoryRule[],
  known: ReadonlySet<string>,
): string | null {
  if (rules.some((r) => r.payee !== undefined)) {
    const payee = payeeKey(description)
    const exact = payee === null ? undefined : rules.find((r) => r.payee === payee && known.has(r.categoryId))
    if (exact) return exact.categoryId
  }
  const haystack = ruleText(description)
  for (const rule of rules) {
    if (rule.payee !== undefined) continue
    const needle = ruleText(rule.contains)
    if (needle === '' || !known.has(rule.categoryId)) continue
    if (haystack.includes(needle)) return rule.categoryId
  }
  return null
}
