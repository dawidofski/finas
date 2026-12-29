import { refunded, type Refunded } from './detail'
import { addDays, goalOf, incomeMonth, isDaily, known, monthFacts, monthOf, savedNow, spentByDay, streak, weekOf } from './figures'
import { day, type Per, type State } from './model'
import { endOf, startOf, total } from './periods'
import { subscriptions } from './subs'

export interface Summary {
  v: 1
  /** The day these are for. On any other day they are out of date. */
  date: string
  currency: 'EUR'
  /** The owner has set the app up. */
  set: boolean
  /** The bank's notifications are being read. When not, spending is missing. */
  reading: boolean
  /** The owner hides amounts: `money` is null. */
  hidden: boolean
  streak: number
  /** Payments still waiting for the owner to say what they were. */
  waiting: number
  money: Money | null
}
interface Part { goal: number; spent: number; left: number }
interface Money {
  today: Part
  week: Part & { from: string; to: string }
  month: { month: string; everyday: number; bills: number; spent: number; income: number | null; expectedKept: number | null }
  /** What was paid back in the same periods. The figures here do not have it taken off. */
  refunded: Refunded
  saved: number | null
  target: number | null
  recurring: { count: number; perMonth: number; next: { date: string; cents: number } | null }
  categories: { name: string; month: number; budget: { cents: number; per: Per; spent: number } | null }[]
  /** The last thirty days, oldest first. Null is a day the app could not see, which is not a day without spending. */
  days: { date: string; spent: number | null }[]
}

/**
 * What another app on this phone gets once the owner allows it: totals in whole cents, all of them positive when spent. No payment,
 * shop or person is in it. Those are in detail.ts, on the owner's decision of December 2026: single payments, with their shops and
 * people, go to an app only after a second switch for that app. Savings and income, in wealth.ts, need a third.
 * The words the bank sent are in none of them.
 */
export function summaryOf(s: State, today: string, reading: boolean): Summary {
  const spent = spentByDay(s), at = (d: string): number => spent.get(d) ?? 0
  const base = { v: 1 as const, date: today, currency: 'EUR' as const, set: s.set, reading, hidden: s.hide, streak: streak(s, today, spent), waiting: s.unread.length + s.pays.filter((p) => p.is === 'ask' || (p.is === 'spend' && p.cat === null)).length }
  if (s.hide || !s.set) return { ...base, money: null }
  const part = (l: string[]): Part => { const goal = l.reduce((n, d) => n + goalOf(s, d), 0), v = l.reduce((n, d) => n + at(d), 0); return { goal, spent: v, left: goal - v } }
  const week = weekOf(today), month = monthOf(today), f = monthFacts(s, month, today, spent)
  const spends = s.pays.filter((p) => p.is === 'spend'), inMonth = spends.filter((p) => monthOf(p.at) === month)
  const everyday = total(inMonth.filter((p) => isDaily(s, p))), all = total(inMonth)
  const { subs, bills } = subscriptions(s, today), due = [...subs, ...bills].filter((x) => x.next >= today).sort((a, b) => (a.next < b.next ? -1 : 1))[0]
  const income = s.pays.filter((p) => p.is === 'income' && incomeMonth(p) === month)
  return {
    ...base,
    money: {
      today: part([today]), week: { from: week[0] ?? today, to: week[6] ?? today, ...part(week) },
      month: { month, everyday, bills: all - everyday, spent: all, income: income.length > 0 ? f.income : null, expectedKept: f.kept },
      refunded: refunded(s, today), saved: savedNow(s, today), target: s.target?.cents ?? null,
      recurring: { count: subs.length, perMonth: subs.reduce((n, x) => n + x.perMonth, 0), next: due ? { date: due.next, cents: due.cents } : null },
      categories: s.cats.map((c) => {
        const per = c.per ?? 'month', from = startOf(per, today), to = endOf(per, from), mine = spends.filter((p) => p.cat === c.id)
        return { name: c.name, month: total(mine.filter((p) => monthOf(p.at) === month)), budget: c.budget === null ? null : { cents: c.budget, per, spent: total(mine.filter((p) => day(p) >= from && day(p) <= to)) } }
      }).filter((c) => c.month !== 0 || c.budget !== null),
      days: Array.from({ length: 30 }, (_, i) => addDays(today, i - 29)).map((d) => ({ date: d, spent: known(s, d) || spent.has(d) ? at(d) : null })),
    },
  }
}
