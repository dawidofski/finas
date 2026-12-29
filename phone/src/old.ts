import { ruleCategoryFor } from '../../src/categories/rules'
import type { AccountRow, AnnotationRow, CategoryRow, SettingsRow, TransactionRow, TransferRow } from '../../src/db/schema'
import { rowName } from '../../src/lib/payee'
import { fold } from '../../src/lib/text'
import { addDays, addMonths } from '../../src/lib/dates'
import { keyOf } from './guess'
import { day, empty, type Account, type Balance, type Category, type Is, type Payment, type State } from './model'

/** Where the web app's categories go. Checked against the name, so a category the bank added itself is placed as well. */
const PLACES: ReadonlyArray<[string, RegExp]> = [
  ['food', /supermerc|aliment|grocer/], ['out', /cafeter|restaur|eating/], ['go', /taxi|transport|gasolin|combust|parking|peaje|vehicul|tren|avion|car ?shar/],
  ['health', /farmac|medic|dental|salud|health|optic|gimnas|deporte/], ['fun', /libro|music|videojueg|cine|ocio|viaje|teatro|hotel|fun/],
  ['home', /hogar|alquil|hipotec|luz|agua|gas\b|electric|telefon|internet|seguro|comunidad|home|rent|bills/], ['shop', /compras|ropa|shopping|electron|regalo/],
]
export type Old = { ok: true; pays: Payment[]; cats: Category[]; accounts: Account[]; balances: Balance[]; from: string; to: string } | { ok: false; why: string }
const list = <T>(b: { tables?: Record<string, unknown> }, name: string): T[] => (Array.isArray(b.tables?.[name]) ? (b.tables?.[name] as T[]) : [])

/**
 * What the bank printed as the balance at the end of each month the statements cover, and after the last movement. Where one day's
 * balance does not follow from the one before, a statement is missing: the month ends in between are left out.
 */
function balancesOf(rows: TransactionRow[]): Balance[] {
  const out: Balance[] = [], acc = `old.${rows[0]?.accountId}`
  const l = rows.filter((t) => Number.isSafeInteger(t.balanceCents)).sort((a, b) => (a.valueDate < b.valueDate ? -1 : a.valueDate > b.valueDate ? 1 : a.createdAt - b.createdAt || b.fileSeq - a.fileSeq))
  l.forEach((t, i) => {
    const next = l[i + 1]
    if (!next) return void out.push({ acc, date: t.valueDate, cents: t.balanceCents, bank: true })
    if (next.balanceCents - next.amountCents !== t.balanceCents) return
    for (let m = t.valueDate.slice(0, 7); m < next.valueDate.slice(0, 7); m = addMonths(m, 1)) out.push({ acc, date: addDays(`${addMonths(m, 1)}-01`, -1), cents: t.balanceCents, bank: true })
  })
  return out
}

/** Reads a backup of the web app: its payments with the owner's own corrections on them, and the balances the bank printed. Notes and account numbers stay behind. */
export function readOld(bundle: unknown): Old {
  const b = bundle as { format?: string; tables?: Record<string, unknown> } | null
  if (!b || b.format !== 'finance-export' || typeof b.tables !== 'object') return { ok: false, why: 'This is not a backup of the web app.' }
  const cats = new Map(list<CategoryRow>(b, 'categories').map((c) => [c.id, c]))
  const byBank = new Map([...cats.values()].flatMap((c) => c.ingMappings.map((m): [string, string] => [m, c.id])))
  const notes = new Map(list<AnnotationRow>(b, 'annotations').map((a) => [a.transactionId, a]))
  const rules = list<SettingsRow>(b, 'settings')[0]?.categoryRules ?? []
  const known = new Set(cats.keys())
  const own = new Set<string>(), back = new Map<string, string>()
  for (const t of list<TransferRow>(b, 'transfers')) {
    if (t.linkKind === 'refund') back.set(t.inTransactionId, t.outTransactionId)
    else { own.add(t.outTransactionId); own.add(t.inTransactionId) }
  }
  const made = new Map<string, Category>()
  const catOf = (id: string | null): string | null => {
    const c = id === null ? undefined : cats.get(id)
    if (!c) return null
    if (c.isUserCreated) { made.set(c.id, { id: c.id, name: c.name, color: 'teal', budget: null, fixed: false }); return c.id }
    const said = fold(`${c.name} ${c.ingMappings.join(' ').split(' / ')[1] ?? ''}`).toLowerCase()
    return PLACES.find(([, re]) => re.test(said))?.[0] ?? 'other'
  }
  const pays: Payment[] = []
  for (const t of list<TransactionRow>(b, 'transactions')) {
    if (t.deletedAt !== null && t.deletedAt !== undefined) continue
    const a = notes.get(t.id)
    const description = a?.descriptionOverride ?? t.description
    const cents = a?.amountCentsOverride ?? t.amountCents
    if (!Number.isSafeInteger(cents) || cents === 0) continue
    const kind = a?.typeOverride ?? t.kind
    const bank = t.ingCategory ? byBank.get(`${t.ingCategory} / ${t.ingSubcategory}`) ?? null : null
    const old = a?.subcategoryId ?? a?.categoryId ?? ruleCategoryFor(description, rules, known) ?? bank
    const sort = old === null ? null : cats.get(old)?.kind ?? null
    const is: Is = own.has(t.id) || kind === 'internal' || kind === 'roundup' || sort === 'internal' || sort === 'savings' ? 'own' : cents < 0 ? 'spend' : back.has(t.id) ? 'back' : kind === 'income' ? 'income' : 'back'
    pays.push({ id: `old.${t.id}`, at: `${a?.dateOverride ?? t.valueDate}T12:00`, cents, name: rowName(description), key: keyOf(description), cat: is === 'spend' ? catOf(old) ?? 'other' : null, is, src: 'old', ...(is === 'back' && back.has(t.id) ? { of: `old.${back.get(t.id)}` } : {}) })
  }
  if (pays.length === 0) return { ok: false, why: 'There are no payments in this backup.' }
  const dates = pays.map(day).sort()
  const by = new Map<string, TransactionRow[]>()
  for (const t of list<TransactionRow>(b, 'transactions')) if (typeof t.accountId === 'string') by.set(t.accountId, [...(by.get(t.accountId) ?? []), t])
  const balances = [...by.values()].flatMap(balancesOf)
  const accounts = list<AccountRow>(b, 'accounts').filter((a) => by.has(a.id)).map((a): Account => ({ id: `old.${a.id}`, name: a.label, counts: false }))
  return { ok: true, pays, accounts, balances, cats: [...made.values()], from: dates[0] as string, to: dates[dates.length - 1] as string }
}

/** Puts back a backup of this app. The days between the backup and now are not known, so they are not taken for days without spending. */
export function putBack(now: State, kept: State, on: string, today: string, pass: string): State {
  return {
    ...empty(), ...kept, pass, backedUp: null, last: now.last,
    cover: [...kept.cover.map((c) => (c.to === null && on < today ? { from: c.from, to: on } : c)), ...(on < today ? [{ from: today, to: null }] : [])],
  }
}

/**
 * Adds them to what the app has. Taking a newer backup later replaces the earlier one. From the day the app itself began to count, its own payments
 * stand and the backup's are left out, so nothing is counted twice.
 */
export function addOld(s: State, old: Extract<Old, { ok: true }>): State {
  const own = s.cover.filter((c) => !c.old), had = new Set(old.accounts.map((a) => a.id))
  const live = own.map((c) => c.from).sort()[0]
  const pays = old.pays.filter((p) => live === undefined || day(p) < live)
  const to = live !== undefined && old.to >= live ? addDays(live, -1) : old.to
  return {
    ...s, accounts: [...s.accounts, ...old.accounts.filter((a) => !s.accounts.some((x) => x.id === a.id))], balances: [...s.balances.filter((b) => !b.bank || !had.has(b.acc)), ...old.balances.filter((b) => had.has(b.acc))],
    pays: [...s.pays.filter((p) => p.src !== 'old'), ...pays], cats: [...s.cats, ...old.cats.filter((c) => !s.cats.some((x) => x.id === c.id))],
    cover: [...(old.from <= to ? [{ from: old.from, to, old: true as const }] : []), ...own],
  }
}
