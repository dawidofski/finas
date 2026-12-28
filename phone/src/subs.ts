import { addDays, daysBetween } from '../../src/lib/dates'
import { detectRecurring } from '../../src/recurring/detect'
import { SUBSCRIPTION } from './guess'
import { day, recurs, sorted, type Every, type State } from './model'

export interface Sub { key: string; name: string; cents: number; every: Every; last: string; next: string; was: number | null; perMonth: number }
export interface Maybe { key: string; name: string; cents: number; dates: string[] }

const EVERY = { weekly: 'week', monthly: 'month', quarterly: 'quarter', annual: 'year' } as const
const DAYS = { week: 7, month: 30, quarter: 91, year: 365 } as const
export const perMonth = (cents: number, every: Sub['every']): number =>
  Math.round(every === 'week' ? (cents * 52) / 12 : every === 'quarter' ? cents / 3 : every === 'year' ? cents / 12 : cents)

/** The same day next month (or its last day), which is how a monthly charge moves; a week, a quarter and a year are counted likewise. */
function after(date: string, every: Sub['every'], usual: number): string {
  if (every === 'week') return addDays(date, 7)
  const n = every === 'month' ? 1 : every === 'quarter' ? 3 : 12
  const [y = 0, m = 1] = date.split('-').map(Number)
  const at = y * 12 + (m - 1) + n
  const end = new Date(Date.UTC(Math.floor(at / 12), (at % 12) + 1, 0)).getUTCDate()
  return `${String(Math.floor(at / 12)).padStart(4, '0')}-${String((at % 12) + 1).padStart(2, '0')}-${String(Math.min(usual, end)).padStart(2, '0')}`
}

/** What is paid again and again: what the owner confirmed, and what is worth asking about. A charge long overdue has stopped: it is in `over` only. */
export function subscriptions(s: State, today: string): { subs: Sub[]; maybe: Maybe[]; bills: Sub[]; over: Sub[] } {
  const spends = sorted(s.pays).filter((p) => p.is === 'spend' && p.cents < 0)
  const byKey = new Map<string, typeof spends>()
  for (const p of spends) byKey.set(p.key, [...(byKey.get(p.key) ?? []), p])
  const found = new Map(detectRecurring(spends.map((p) => ({ merchantId: p.key, valueDate: day(p), amountCents: p.cents })))
    .filter((d) => d.frequency !== 'irregular').sort((a, b) => (a.lastSeenDate < b.lastSeenDate ? -1 : 1)).map((d) => [d.merchantId, d]))
  const subs: Sub[] = [], maybe: Maybe[] = [], bills: Sub[] = [], over: Sub[] = []
  for (const [key, list] of byKey) {
    const last = list[list.length - 1]
    if (!last || s.subs[key] === 'no') continue
    const d = found.get(key)
    const prev = list[list.length - 2]
    const cents = -last.cents
    const gap = prev ? daysBetween(day(prev), day(last)) : 0
    const near = prev !== undefined && Math.abs(prev.cents - last.cents) <= Math.max(100, Math.round(cents / 20))
    const twice = near && list.length === 2 && ((gap >= 26 && gap <= 35) || (gap >= 350 && gap <= 380))
    const said = s.subs[key]
    const every: Every = said !== undefined && said !== 'yes' ? said : d ? EVERY[d.frequency as keyof typeof EVERY] : gap >= 350 && gap <= 380 ? 'year' : 'month'
    const bill = s.cats.some((c) => c.id === last.cat && c.fixed)
    if (recurs(s, key) || (bill && (d || twice))) {
      const usual = Math.max(...list.slice(-3).map((p) => Number(day(p).slice(8))))
      const next = after(day(last), every, every === 'month' && usual - Number(day(last).slice(8)) <= 3 ? usual : Number(day(last).slice(8)))
      const was = prev && Math.abs(prev.cents - last.cents) >= 20 && Math.abs(prev.cents - last.cents) * 2 <= cents ? -prev.cents : null
      const stopped = daysBetween(next, today) > DAYS[every] / 2 + 5
      ;(stopped ? over : recurs(s, key) ? subs : bills).push({ key, name: last.name, cents, every, last: day(last), next, was, perMonth: perMonth(cents, every) })
      continue
    }
    if (daysBetween(day(last), today) > 40 && !(every === 'year')) continue
    // Buying food or lunch for about the same amount a month apart is chance, not a subscription.
    const everyday = last.cat === 'food' || last.cat === 'out' || last.cat === 'go'
    if ((d && !everyday) || (twice && !everyday) || (SUBSCRIPTION.test(key) && list.length <= 2)) maybe.push({ key, name: last.name, cents, dates: list.slice(-3).map(day) })
  }
  const soon = (a: Sub, b: Sub) => (a.next < b.next ? -1 : 1)
  return { subs: subs.sort(soon), maybe, bills: bills.sort(soon), over }
}
