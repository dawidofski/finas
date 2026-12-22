import { accountBalances } from '../accounts/balances'
import { addMonths, daysBetween } from '../lib/dates'
import { medianOf } from '../lib/stats'
import { billsUntil } from './bills'
import { readMoney, totalOf } from './read'

export type Daily =
  | {
    kind: 'number'
    /** What can be spent each day until payday; 0 when nothing is left. */
    perDayCents: number
    leftCents: number
    payday: string
    days: number
    /** The last day the records reach. Spending after it is unknown, so the number is only as good as this date is near. */
    asOf: string
    stale: boolean
    parts: { incomeCents: number; spentCents: number; billsCents: number; savingCents: number; balanceCents: number | null }
  }
  | { kind: 'none'; why: 'no-records' | 'no-income' | 'payday-passed' }

/** Records older than this many days are called old on the screen. */
export const STALE_AFTER_DAYS = 7
const MONTHS = 3

/** The same day a month later, held inside the shorter month: a salary of the 31st is next due on the 30th or the 28th. */
function monthAfter(date: string): string {
  const month = addMonths(date.slice(0, 7), 1)
  const [y, m] = month.split('-').map(Number) as [number, number]
  const length = m === 2 ? (y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0) ? 29 : 28) : [4, 6, 9, 11].includes(m) ? 30 : 31
  return `${month}-${String(Math.min(Number(date.slice(8, 10)), length)).padStart(2, '0')}`
}

/**
 * "You can spend this much a day until payday."
 *
 * PAYDAY is the latest of the large payments in: those of at least 60% of the largest one in the window. The next is a
 * month later. What is left is everything that came in since then, less what was spent and put aside since, less the
 * bills still expected before the next payday, less what is usually put aside in a month and has not been yet (the middle
 * of the last three complete months). It is never more than the account the salary lands in can cover after those bills
 * and that saving, whatever the sum of the month says. Split evenly over the days left, rounded DOWN.
 *
 * It answers nothing rather than guess when there is no salary to count from, or when payday has come and the statement
 * that would show it has not been imported.
 */
export async function dailyNumber(today: string): Promise<Daily> {
  const money = await readMoney(today, MONTHS)
  if (money.newest === null) return { kind: 'none', why: 'no-records' }
  const largest = Math.max(0, ...money.income.map((r) => r.cents))
  const pay = money.income.filter((r) => r.cents * 10 >= largest * 6).sort((a, b) => (a.date < b.date ? 1 : -1))[0]
  if (pay === undefined) return { kind: 'none', why: 'no-income' }
  const payday = monthAfter(pay.date)
  if (payday <= today) return { kind: 'none', why: 'payday-passed' }

  const since = <T extends { date: string }>(rows: readonly T[]) => rows.filter((r) => r.date >= pay.date)
  const incomeCents = totalOf(since(money.income))
  const spentCents = totalOf(since(money.spent))
  const savedCents = totalOf(since(money.saved))
  const month = today.slice(0, 7)
  const usual = medianOf([1, 2, 3].map((n) => totalOf(money.saved.filter((r) => r.date.startsWith(addMonths(month, -n)))))) ?? 0
  const savingCents = Math.max(0, usual - savedCents)
  const billsCents = (await billsUntil(today, payday)).reduce((n, b) => n + b.cents, 0)
  const balanceCents = (await accountBalances()).find((a) => a.accountId === pay.accountId)?.balanceCents ?? null
  const fromMonth = incomeCents - spentCents - savedCents - billsCents - savingCents
  const leftCents = balanceCents === null ? fromMonth : Math.min(fromMonth, balanceCents - billsCents - savingCents)
  const days = Math.max(1, daysBetween(today, payday))
  return {
    kind: 'number', perDayCents: Math.max(0, Math.floor(leftCents / days)), leftCents, payday, days,
    asOf: money.newest, stale: daysBetween(money.newest, today) > STALE_AFTER_DAYS,
    parts: { incomeCents, spentCents: spentCents + savedCents, billsCents, savingCents, balanceCents },
  }
}
