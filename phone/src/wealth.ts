import { fold } from '../../src/lib/text'
import { addDays, addMonths, daysBetween, incomeMonth, known, monthOf } from './figures'
import { day, type Balance, type Payment, type State } from './model'
import { firstStocks, isStocks, paidIn, worth } from './stocks'

/** Savings at the end of each month, and income by month and source: what a third switch lets another app read, and what the screens show. */

export type How = 'balance' | 'entered' | 'estimated'
export interface Wealth {
  month: string
  /** The cash accounts only. */
  savingsCents: number | null
  currency: 'EUR'
  how: How | null
  /** Paid into Trading 212 less taken out, and what the account there was worth, both in `investedCurrency`. */
  investedPaidInCents: number | null
  investedValueCents: number | null
  investedValueAt: string | null
  investedCurrency: string | null
  /** Savings and what was paid in: it moves with saving and spending, not with the market. Null when either is, or the currency is not the euro. */
  putAsideCents: number | null
}
export interface WealthHead { first: string | null; lastBalance: string | null; /** Since when the newest known figure is an estimate. */ estimatedSince: string | null; investedSource: 'trading212' | null; investedFetchedAt: string | null }
export interface Income { month: string; source: string; cents: number; currency: 'EUR'; count: number }
export type WealthShare =
  | { date: string; hidden: true }
  | {
    date: string; hidden: false
    wealth: { head: WealthHead; items: Wealth[] }
    income: { head: { first: string | null; knownFrom: string | null; waiting: number; incomplete: string[] }; items: Income[] }
  }

/** A balance this many days from a month's end stands for that end. */
const NEAR = 3
export const monthEnd = (month: string): string => addDays(`${addMonths(month, 1)}-01`, -1)
/** The month whose end a balance belongs to. */
export const periodOf = (date: string): string => monthOf(addDays(date, -NEAR))

/** The owner fills in what is in an account, on a day that is over or at a time of this one. Typing for the same day replaces it. What the bank printed stays. */
export const typeBalance = (s: State, acc: string, date: string, cents: number, at?: string): State =>
  ({ ...s, balances: [...s.balances.filter((b) => b.bank || b.acc !== acc || b.date !== date), { acc, date, cents, ...(at ? { at } : {}) }] })
export const latest = (s: State, acc: string): Balance | undefined => s.balances.filter((b) => b.acc === acc).sort((a, b) => (a.date < b.date ? 1 : -1))[0]
/** The first month of those now unknown, because days were missed or a message was not understood after the last balance. Null: nothing to ask. */
export function unseenSince(s: State, today: string): string | null {
  const l = wealthOf(s, today), i = l.map((r) => r.savingsCents !== null).lastIndexOf(true)
  return i < 0 || i === l.length - 1 || s.accounts.some((a) => a.counts && (latest(s, a.id)?.date ?? '') > monthEnd(l[l.length - 1]?.month ?? today)) ? null : l[i + 1]?.month ?? null
}

/** Every one of these days was read by this app itself, and no message of them waits. The web app's days do not say which account a payment was on. */
function read(s: State, from: string, to: string): boolean {
  if (s.unread.some((u) => day(u) >= from && day(u) <= to)) return false
  const live = s.cover.filter((c) => !c.old)
  for (let d = from; d <= to; d = addDays(d, 1)) if (!live.some((c) => c.from <= d && (c.to === null || d <= c.to))) return false
  return true
}

type Known = { cents: number; how: How; since: string }
/** The moment a balance is for, to be held against when a payment was made. */
const moment = (b: Balance): string => `${b.date}T${b.at ?? '24'}`
/**
 * What all accounts that count had together at the end of a month. Null when it is not known.
 *
 * From the latest balance of each, the money that came in and went out since is added. That needs the account this app reads to be one
 * of them, and every day since to have been read. With a balance near the end for each of them their sum will do without.
 * A balance typed after a month's end corrects from its day on, so it stands for that month only when nothing else does.
 */
export const savingsAt = (s: State, month: string): Known | null => sumAt(s, month, false) ?? sumAt(s, month, true)
function sumAt(s: State, month: string, late: boolean): Known | null {
  const end = monthEnd(month), over = `${end}T24`, own = s.accounts.filter((a) => a.counts)
  const far = (b: Balance): number => Math.abs(daysBetween(b.date, end))
  const base = own.map((a) => {
    const all = s.balances.filter((b) => b.acc === a.id && (late || b.bank || b.date <= end)), near = all.filter((b) => far(b) <= NEAR).sort((x, y) => far(x) - far(y) || Number(!!y.bank) - Number(!!x.bank))[0]
    const b = near ?? all.filter((x) => x.date <= end).sort((x, y) => (moment(x) < moment(y) ? 1 : -1))[0]
    return b ? { a, cents: b.cents, bank: !!b.bank, near: near !== undefined, date: b.date, timed: b.at !== undefined, from: near && (b.bank || b.date > end) ? over : moment(b) } : null
  })
  const got = base.filter((b) => b !== null)
  if (got.length === 0 || got.length < base.length) return null
  const since = got.map((b) => b.date).sort()[0] ?? end, near = got.every((b) => b.near), plain = got.reduce((n, b) => n + b.cents, 0)
  const how: How = !near ? 'estimated' : got.every((b) => b.bank) ? 'balance' : 'entered', moved = carried()
  return moved !== null ? { cents: plain + moved, how, since } : near ? { cents: plain, how, since } : null

  function carried(): number | null {
    const main = got.find((b) => b.a.main), rest = got.filter((b) => b !== main), first = [...got].sort((x, y) => (x.from < y.from ? -1 : 1))[0]
    if (!main || !first || (first.from < over && !read(s, first.timed ? first.date : addDays(first.date, 1), end))) return null
    let cents = 0
    for (const p of s.pays) {
      if (p.src !== 'notice' || p.at <= first.from || p.at > over) continue
      if (p.at > main.from) cents += p.cents
      if (p.is !== 'own' || isStocks(p) || rest.length === 0) continue
      // The other side of it. Which account that was is not known, so it has to make no difference.
      const after = rest.filter((b) => p.at > b.from).length
      if (after === 0) continue
      if (after < rest.length || s.accounts.some((a) => !a.counts)) return null
      cents -= p.cents
    }
    return cents
  }
}

/** Every month that has ended, from the first one known, or the first with something at Trading 212. A figure that is not known is null. */
export function wealthOf(s: State, today: string): Wealth[] {
  const counts = new Set(s.accounts.filter((a) => a.counts).map((a) => a.id)), from = [firstStocks(s), ...s.balances.filter((b) => counts.has(b.acc)).map((b) => periodOf(b.date))].filter((m) => m !== null).sort()[0]
  const out: Wealth[] = []
  if (from !== undefined) for (let m = from; m < monthOf(today); m = addMonths(m, 1)) {
    const v = savingsAt(s, m), put = paidIn(s, m), w = worth(s, m), savings = v?.cents ?? null, k = s.stocks && (put !== null || w) ? s.stocks.currency : null
    if (v || k !== null || out.length > 0) out.push({
      month: m, savingsCents: savings, currency: 'EUR', how: v?.how ?? null, investedPaidInCents: put, investedValueCents: w?.cents ?? null, investedValueAt: w?.at ?? null, investedCurrency: k,
      putAsideCents: savings === null || put === null || k !== 'EUR' ? null : savings + put,
    })
  }
  return out
}
/** Since when the newest known month is worked out and not typed. Null when it is typed, or there is none. */
export function estimatedSince(s: State, l: readonly Wealth[]): string | null {
  const last = [...l].reverse().find((r) => r.savingsCents !== null), v = last?.how === 'estimated' ? savingsAt(s, last.month) : null
  return v?.since ?? null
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
    date: today, hidden: false,
    wealth: { head: { first: w.find((r) => r.savingsCents !== null)?.month ?? null, lastBalance, estimatedSince: estimatedSince(s, w), investedSource: s.stocks ? 'trading212' : null, investedFetchedAt: s.stocks?.fetched ?? null }, items: w },
    income: { head: { first, knownFrom, waiting: s.pays.filter((p) => p.is === 'ask').length, incomplete }, items: i },
  }
}
