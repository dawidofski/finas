import { fold } from '../../src/lib/text'
import { addDays, addMonths, daysBetween, incomeMonth, known, monthOf } from './figures'
import { day, type Balance, type Payment, type State } from './model'

/** Savings at the end of each month, and income by month and source: what a third switch lets another app read, and what the screens show. */

export type How = 'balance' | 'entered' | 'estimated'
export interface Wealth { month: string; savingsCents: number | null; currency: 'EUR'; how: How | null }
export interface Income { month: string; source: string; cents: number; currency: 'EUR'; count: number }
export type WealthShare =
  | { date: string; hidden: true }
  | {
    date: string; hidden: false
    wealth: { head: { first: string | null; lastBalance: string | null }; items: Wealth[] }
    income: { head: { first: string | null; knownFrom: string | null; waiting: number; incomplete: string[] }; items: Income[] }
  }

/** A balance this many days from a month's end stands for that end. */
const NEAR = 3
/** After this many days the app asks for a new one. */
const OLD = 35
export const monthEnd = (month: string): string => addDays(`${addMonths(month, 1)}-01`, -1)
/** The month whose end a balance belongs to. */
export const periodOf = (date: string): string => monthOf(addDays(date, -NEAR))

/** The owner fills in what is in an account. One for each month's end: typing again replaces it. What the bank printed stays. */
export const typeBalance = (s: State, acc: string, date: string, cents: number): State =>
  ({ ...s, balances: [...s.balances.filter((b) => b.bank || b.acc !== acc || periodOf(b.date) !== periodOf(date)), { acc, date, cents }] })
export const latest = (s: State, acc: string): Balance | undefined => s.balances.filter((b) => b.acc === acc).sort((a, b) => (a.date < b.date ? 1 : -1))[0]
/** An account that counts has no balance yet, or an old one. */
export const balanceDue = (s: State, today: string): boolean => s.accounts.some((a) => a.counts && daysBetween(latest(s, a.id)?.date ?? '1970-01-01', today) > OLD)

/** Every one of these days was read by this app itself, and no message of them waits. The web app's days do not say which account a payment was on. */
function read(s: State, from: string, to: string): boolean {
  if (s.unread.some((u) => day(u) >= from && day(u) <= to)) return false
  const live = s.cover.filter((c) => !c.old)
  for (let d = from; d <= to; d = addDays(d, 1)) if (!live.some((c) => c.from <= d && (c.to === null || d <= c.to))) return false
  return true
}

/**
 * What all accounts that count had together at the end of a month. Null when it is not known.
 *
 * With a balance near the end for each of them it is their sum. Otherwise the latest balance before it is carried forward with the
 * money that came in and went out, which needs the account this app reads to be one of them, and every day since to have been read.
 */
export function savingsAt(s: State, month: string): { cents: number; how: How } | null {
  const end = monthEnd(month), own = s.accounts.filter((a) => a.counts)
  const far = (b: Balance): number => Math.abs(daysBetween(b.date, end))
  const base = own.map((a) => {
    const all = s.balances.filter((b) => b.acc === a.id), near = all.filter((b) => far(b) <= NEAR).sort((x, y) => far(x) - far(y) || Number(!!y.bank) - Number(!!x.bank))[0]
    const b = near ?? all.filter((x) => x.date <= end).sort((x, y) => (x.date < y.date ? 1 : -1))[0]
    return b ? { a, cents: b.cents, bank: !!b.bank, near: near !== undefined, from: near ? end : b.date } : null
  })
  const got = base.filter((b) => b !== null)
  if (got.length === 0 || got.length < base.length) return null
  let cents = got.reduce((n, b) => n + b.cents, 0)
  if (got.every((b) => b.near)) return { cents, how: got.every((b) => b.bank) ? 'balance' : 'entered' }
  const main = got.find((b) => b.a.main), rest = got.filter((b) => b !== main), first = got.map((b) => b.from).sort()[0] ?? end
  if (!main || !read(s, addDays(first, 1), end)) return null
  for (const p of s.pays) {
    const d = day(p)
    if (p.src !== 'notice' || d <= first || d > end) continue
    if (d > main.from) cents += p.cents
    if (p.is !== 'own' || rest.length === 0) continue
    // The other side of it. Which account that was is not known, so it has to make no difference.
    const after = rest.filter((b) => d > b.from).length
    if (after === 0) continue
    if (after < rest.length || s.accounts.some((a) => !a.counts)) return null
    cents -= p.cents
  }
  return { cents, how: 'estimated' }
}

/** Every month that has ended, from the first one known. A month in between that is not known is there with null. */
export function wealthOf(s: State, today: string): Wealth[] {
  const counts = new Set(s.accounts.filter((a) => a.counts).map((a) => a.id)), from = s.balances.filter((b) => counts.has(b.acc)).map((b) => periodOf(b.date)).sort()[0]
  const out: Wealth[] = []
  if (from !== undefined) for (let m = from; m < monthOf(today); m = addMonths(m, 1)) {
    const v = savingsAt(s, m)
    if (v || out.length > 0) out.push({ month: m, savingsCents: v?.cents ?? null, currency: 'EUR', how: v?.how ?? null })
  }
  return out
}

/** Where a payment of income came from: what the owner said about it alone, else about its payer. Null: not said yet. */
export const labelOf = (s: State, p: Payment): string | null => p.label ?? s.labels[p.key] ?? null
export const projects = (s: State): string[] => [...new Set([...Object.values(s.labels), ...s.pays.flatMap((p) => p.label ?? [])])].filter((l) => l.startsWith('project:')).sort()
/** Null takes a label back. `only`: for this payment and not for its payer. */
export function setLabel(s: State, id: string, label: string | null, only: boolean): State {
  const p = s.pays.find((x) => x.id === id)
  if (!p) return s
  const pays = s.pays.map((x) => { if (x.id !== id) return x; const { label: _, ...rest } = x; return only && label !== null ? { ...rest, label } : rest })
  if (only) return { ...s, pays }
  const { [p.key]: _, ...others } = s.labels
  return { ...s, pays, labels: label === null ? others : { ...others, [p.key]: label } }
}
/** The newest payment of each payer of income without a label. */
export function unlabelled(s: State): Payment[] {
  const by = new Map<string, Payment>()
  for (const p of [...s.pays].sort((a, b) => (a.at < b.at ? 1 : -1))) if (p.is === 'income' && labelOf(s, p) === null && !by.has(p.key)) by.set(p.key, p)
  return [...by.values()]
}
/** A nickname as it is kept, or null when there is none in it or it gives the payer's name away. It is what other apps get to see. */
export function nickname(typed: string, payer: string): string | null {
  const plain = (t: string): string => fold(t).toLowerCase(), nick = plain(typed).trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 20), bare = nick.replace(/-/g, '')
  const said = plain(payer).split(/[^a-z0-9]+/).filter((w) => w.length > 3)
  return nick === '' || said.some((w) => bare.includes(w)) || (bare.length > 3 && said.join('').includes(bare)) ? null : nick
}

/** A salary counts for the month it is for, as everywhere in the app. Other income has no such month: it counts in the one it arrived in. */
export const monthFor = (s: State, p: Payment): string => (labelOf(s, p) === 'salary' ? incomeMonth(p) : p.month ?? monthOf(p.at))
export function incomeOf(s: State): Income[] {
  const by = new Map<string, Income>()
  for (const p of s.pays) {
    if (p.is !== 'income') continue
    const month = monthFor(s, p), source = labelOf(s, p) ?? 'undecided', k = `${month} ${source}`, r = by.get(k) ?? { month, source, cents: 0, currency: 'EUR' as const, count: 0 }
    by.set(k, { ...r, cents: r.cents + p.cents, count: r.count + 1 })
  }
  return [...by].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, r]) => r)
}

export function wealthShare(s: State, today: string): WealthShare {
  if (s.hide) return { date: today, hidden: true }
  const w = wealthOf(s, today), i = incomeOf(s), knownFrom = s.cover.map((c) => c.from).sort()[0] ?? null, first = i[0]?.month ?? null
  const from = [knownFrom?.slice(0, 7), first].filter((x) => x != null).sort()[0], incomplete: string[] = []
  if (from != null) for (let m = from; m <= monthOf(today); m = addMonths(m, 1)) {
    const end = monthEnd(m) < today ? monthEnd(m) : today
    let whole = !s.unread.some((u) => monthOf(u.at) === m)
    for (let d = `${m}-01`; whole && d <= end; d = addDays(d, 1)) whole = known(s, d)
    if (!whole) incomplete.push(m)
  }
  const lastBalance = s.accounts.filter((a) => a.counts).map((a) => latest(s, a.id)?.date ?? null).sort((a, b) => ((a ?? '') < (b ?? '') ? -1 : 1))[0] ?? null
  return {
    date: today, hidden: false, wealth: { head: { first: w[0]?.month ?? null, lastBalance }, items: w },
    income: { head: { first, knownFrom, waiting: s.pays.filter((p) => p.is === 'ask').length, incomplete }, items: i },
  }
}
