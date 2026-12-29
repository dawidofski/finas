import { describe, expect, it } from 'vitest'
import { keyOf } from './guess'
import { empty, type Balance, type Payment, type State } from './model'
import { addOld, readOld } from './old'
import { summaryOf } from './share'
import { detailOf } from './detail'
import { balanceDue, incomeOf, labelOf, monthEnd, nickname, periodOf, savingsAt, setLabel, typeBalance, unlabelled, wealthOf, wealthShare } from './wealth'

// Every name, amount and sentence here is invented.
const T = '2027-03-10'
let n = 0
const pay = (at: string, cents: number, name: string, over: Partial<Payment> = {}): Payment => ({ id: `p${++n}`, at: `${at}T12:00`, cents, name, key: keyOf(name), cat: null, is: cents < 0 ? 'spend' : 'income', src: 'notice', ...over })
const MAIN = { id: 'm', name: 'Everyday', counts: true, main: true as const }, SAFE = { id: 's', name: 'Savings', counts: true }
const typed = (acc: string, date: string, cents: number): Balance => ({ acc, date, cents })
const fresh = (over: Partial<State> = {}): State => ({ ...empty(), set: true, cover: [{ from: '2026-12-01', to: null }], ...over })
const months = (s: State) => wealthOf(s, T).map((r) => [r.month, r.savingsCents, r.how])

describe('savings over time', () => {
  it('has no figure at all without a balance', () => {
    expect(wealthOf(fresh({ pays: [pay('2026-12-28', 200000, 'EMPRESA')] }), T)).toEqual([])
    expect(wealthOf(fresh({ accounts: [MAIN, SAFE] }), T)).toEqual([])
  })
  it('takes a typed balance for the month end it is within three days of, adding the accounts that count', () => {
    const s = fresh({ accounts: [MAIN, SAFE, { id: 'x', name: 'Not mine', counts: false }], balances: [typed('m', '2027-01-30', 100000), typed('s', '2027-02-02', 500000), typed('x', '2027-01-31', 999)] })
    expect(savingsAt(s, '2027-01')).toEqual({ cents: 600000, how: 'entered' })
    expect([periodOf('2027-02-03'), periodOf('2027-02-04'), monthEnd('2027-02')]).toEqual(['2027-01', '2027-02', '2027-02-28'])
  })
  it('works out later months from money in and out, and says it is an estimate', () => {
    const s = fresh({ accounts: [MAIN, SAFE], balances: [typed('m', '2027-01-31', 100000), typed('s', '2027-01-31', 500000)], pays: [pay('2027-01-30', -7777, 'BEFORE'), pay('2027-02-05', 200000, 'EMPRESA'), pay('2027-02-06', -30000, 'BAR'), pay('2027-02-07', -1000, 'Cash', { src: 'cash' }), pay('2027-02-08', 500, 'AMIGO', { is: 'ask' }), pay('2027-03-01', -1, 'LATER')] })
    expect(months(s)).toEqual([['2027-01', 600000, 'entered'], ['2027-02', 770500, 'estimated']])
  })
  it('does not take money moved between own accounts for a gain or a loss', () => {
    const base = { accounts: [MAIN, SAFE], pays: [pay('2027-02-15', -20000, 'Traspaso', { is: 'own' })] }
    expect(savingsAt(fresh({ ...base, balances: [typed('m', '2027-01-31', 100000), typed('s', '2027-01-31', 500000)] }), '2027-02')?.cents).toBe(600000)
    // The savings balance was typed after the move, so it is in there already.
    expect(savingsAt(fresh({ ...base, balances: [typed('m', '2027-01-31', 100000), typed('s', '2027-02-20', 520000)] }), '2027-02')?.cents).toBe(600000)
    // It may have gone to the account that does not count.
    expect(savingsAt(fresh({ ...base, accounts: [MAIN, SAFE, { id: 'x', name: 'X', counts: false }], balances: [typed('m', '2027-01-31', 100000), typed('s', '2027-01-31', 500000)] }), '2027-02')).toBeNull()
  })
  it('leaves a month null, never zero, when it cannot be known', () => {
    const balances = [typed('m', '2026-12-31', 100000), typed('m', '2027-02-28', 90000)]
    expect(months(fresh({ accounts: [MAIN], balances, cover: [{ from: '2026-12-01', to: '2027-01-10' }, { from: '2027-01-12', to: null }] }))).toEqual([['2026-12', 100000, 'entered'], ['2027-01', null, null], ['2027-02', 90000, 'entered']])
    expect(savingsAt(fresh({ accounts: [MAIN], balances, unread: [{ id: 'u', at: '2027-01-05T10:00', title: '', text: 'x' }] }), '2027-01')).toBeNull()
    expect(savingsAt(fresh({ accounts: [{ ...SAFE }], balances: [typed('s', '2026-12-31', 5)] }), '2027-01')).toBeNull()
    expect(savingsAt(fresh({ accounts: [MAIN, SAFE], balances }), '2026-12')).toBeNull()
    expect(savingsAt(fresh({ accounts: [MAIN], balances, cover: [{ from: '2026-01-01', to: '2027-03-01', old: true }] }), '2027-01')).toBeNull()
  })
  it('keeps a real zero', () => { expect(savingsAt(fresh({ accounts: [MAIN], balances: [typed('m', '2027-01-31', 0)] }), '2027-01')).toEqual({ cents: 0, how: 'entered' }) })
  it('keeps one typed balance an account a month, the last one typed', () => {
    let s = fresh({ accounts: [MAIN] })
    for (const [d, c] of [['2027-01-30', 1], ['2027-02-02', 2], ['2027-02-26', 3]] as const) s = typeBalance(s, 'm', d, c)
    expect(s.balances.map((b) => [b.date, b.cents])).toEqual([['2027-02-02', 2], ['2027-02-26', 3]])
  })
  it('reminds only once a counted balance is older than 35 days', () => {
    const at = (date: string) => balanceDue(fresh({ accounts: [MAIN], balances: [typed('m', date, 1)] }), T)
    expect([at('2027-02-03'), at('2027-02-02'), balanceDue(fresh(), T), balanceDue(fresh({ accounts: [MAIN] }), T)]).toEqual([false, true, false, true])
  })
  it('takes real balances from the web app, and none across a hole in the statements', () => {
    const tx = (id: string, valueDate: string, amountCents: number, balanceCents: number, accountId = 'a') => ({ id, accountId, valueDate, amountCents, balanceCents, description: 'Pago en BAR', kind: 'spend', ingCategory: null, ingSubcategory: null, deletedAt: null, createdAt: 1, fileSeq: 100 - Number(id) })
    const old = readOld({ format: 'finance-export', tables: { accounts: [{ id: 'a', label: 'Main' }], transactions: [tx('1', '2026-06-10', -100, 1000), tx('2', '2026-06-20', -100, 900), tx('3', '2026-07-05', -100, 800), tx('4', '2026-09-05', -100, 300), tx('5', '2026-09-05', -100, 200)], annotations: [], categories: [], settings: [{}], transfers: [] } })
    if (!old.ok) throw new Error(old.why)
    let s = addOld(addOld(fresh(), old), old)
    expect(s.accounts).toEqual([{ id: 'old.a', name: 'Main', counts: false }])
    expect(s.balances).toEqual([{ acc: 'old.a', date: '2026-06-30', cents: 900, bank: true }, { acc: 'old.a', date: '2026-09-05', cents: 200, bank: true }])
    expect(wealthOf(s, T)).toEqual([])
    s = { ...s, accounts: s.accounts.map((a) => ({ ...a, counts: true })) }
    expect(wealthOf(s, T)[0]).toEqual({ month: '2026-06', savingsCents: 900, currency: 'EUR', how: 'balance' })
  })
})

describe('income by source', () => {
  const s = fresh({ pays: [pay('2027-01-28', 200000, 'Nomina EMPRESA'), pay('2027-02-26', 1500, 'PLATAFORMA'), pay('2027-02-27', 500, 'PLATAFORMA'), pay('2027-02-10', -900, 'BAR'), pay('2027-02-11', 20000, 'Traspaso', { is: 'own' }), pay('2027-02-12', 300, 'TIENDA', { is: 'back' }), pay('2027-02-13', 700, 'BIZUM AMIGO', { is: 'ask' })] })
  const [job, web, web2] = s.pays as [Payment, Payment, Payment]
  it('leaves a payer without a label undecided, and asks', () => {
    expect(incomeOf(s)).toEqual([{ month: '2027-01', source: 'undecided', cents: 200000, currency: 'EUR', count: 1 }, { month: '2027-02', source: 'undecided', cents: 2000, currency: 'EUR', count: 2 }])
    expect(unlabelled(s).map((p) => p.name)).toEqual(['PLATAFORMA', 'Nomina EMPRESA'])
  })
  it('counts no own money, refund, money paid back, or money not yet explained', () => {
    expect(incomeOf(s).reduce((a, r) => a + r.cents, 0)).toBe(202000)
    expect(wealthShare(s, T)).toMatchObject({ income: { head: { waiting: 1 } } })
  })
  it('follows the label of the payer; only a salary counts for the month after', () => {
    const l = setLabel(setLabel(s, job.id, 'salary', false), web.id, 'project:alpha', false)
    expect(incomeOf(l).map((r) => [r.month, r.source, r.cents, r.count])).toEqual([['2027-02', 'project:alpha', 2000, 2], ['2027-02', 'salary', 200000, 1]])
    expect(unlabelled(l)).toEqual([])
    const later = { ...l, pays: [...l.pays, pay('2027-03-02', 100, 'PLATAFORMA')] }
    expect(labelOf(later, later.pays.at(-1)!)).toBe('project:alpha')
  })
  it('can label one payment apart from its payer, and take that back', () => {
    const l = setLabel(setLabel(s, web.id, 'project:alpha', false), web2.id, 'project:beta', true)
    expect(incomeOf(l).filter((r) => r.month === '2027-02').map((r) => [r.source, r.cents])).toEqual([['project:alpha', 1500], ['project:beta', 500]])
    expect(labelOf(setLabel(l, web2.id, null, true), web2)).toBe('project:alpha')
  })
  it('takes a short neutral nickname, never the payer\'s own name', () => {
    expect([nickname(' Alpha ', 'PLATAFORMA'), nickname('side one', 'X'), nickname('', 'X'), nickname('mi-plataforma', 'PLATAFORMA SL'), nickname('salary', 'X')]).toEqual(['alpha', 'side-one', null, null, 'salary'])
  })
  it('hands out neither a payer\'s name nor an account\'s', () => {
    const t = JSON.stringify(wealthShare({ ...s, accounts: [{ ...MAIN, name: 'Secreta' }], balances: [typed('m', '2027-01-31', 5)] }, T))
    for (const w of ['PLATAFORMA', 'EMPRESA', 'AMIGO', 'Secreta']) expect(t).not.toContain(w)
  })
})

describe('what another app gets of it', () => {
  const s = fresh({ accounts: [MAIN], balances: [typed('m', '2027-01-31', 100000)], pays: [pay('2027-02-05', 200000, 'EMPRESA')], cover: [{ from: '2027-01-20', to: null }] })
  it('says how far back it goes and which months are not wholly known', () => {
    expect(wealthShare(s, T)).toEqual({
      date: T, hidden: false,
      wealth: { head: { first: '2027-01', lastBalance: '2027-01-31' }, items: [{ month: '2027-01', savingsCents: 100000, currency: 'EUR', how: 'entered' }, { month: '2027-02', savingsCents: 300000, currency: 'EUR', how: 'estimated' }] },
      income: { head: { first: '2027-02', knownFrom: '2027-01-20', waiting: 0, incomplete: ['2027-01'] }, items: [{ month: '2027-02', source: 'undecided', cents: 200000, currency: 'EUR', count: 1 }] },
    })
  })
  it('is nothing while amounts are hidden', () => { expect(wealthShare({ ...s, hide: true }, T)).toEqual({ date: T, hidden: true }) })
  it('has empty answers, not zeros, when there is nothing', () => {
    expect(wealthShare(empty(), T)).toMatchObject({ wealth: { head: { first: null, lastBalance: null }, items: [] }, income: { head: { first: null, knownFrom: null }, items: [] } })
  })
  it('reads what version 1.25 saved, and changes nothing in the four paths it had', () => {
    const { accounts: _, balances: __, labels: ___, ...was } = s, now = { ...empty(), ...was } as State
    expect([now.accounts, now.balances, now.labels, now.pays.length]).toEqual([[], [], {}, 1])
    const full = setLabel(s, s.pays[0]!.id, 'project:alpha', false)
    expect(detailOf(full, T, true)).toEqual(detailOf(now, T, true))
    expect(summaryOf(full, T, true)).toEqual(summaryOf(now, T, true))
  })
})
