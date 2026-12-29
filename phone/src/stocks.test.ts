import { describe, expect, it } from 'vitest'
import { detailOf } from './detail'
import { empty, type Balance, type State } from './model'
import { summaryOf } from './share'
import { answerMove, isStocks, paidIn, setStocks, sweep, takeStocks, toAnswer, worth, type Got, type Item } from './stocks'
import { setIs, take } from './work'
import { savingsAt, typeBalance, unseenSince, wealthOf, wealthShare } from './wealth'

// Every name, amount and sentence here is invented.
const T = '2027-05-10'
let n = 0
const MAIN = { id: 'm', name: 'Everyday', counts: true, main: true as const }, SAFE = { id: 's', name: 'Savings', counts: true }
const typed = (acc: string, date: string, cents: number, at?: string): Balance => ({ acc, date, cents, ...(at ? { at } : {}) })
const fresh = (over: Partial<State> = {}): State => ({ ...empty(), set: true, cover: [{ from: '2026-12-01', to: null }], ...over })
const said = (s: State, at: string, text: string): State => take(s, [{ n: ++n + s.last, id: `n${n}`, at: `${at} 12:00`, title: 'ING', text }]).state
const item = (type: string, on: string, amount: number, currency = 'EUR'): Item => ({ type, dateTime: `${on}T10:00:00.000Z`, amount, currency, reference: `r${++n}` })
const got = (at: string, total: number, items: Item[] = [], over: Partial<Got> = {}): Got => ({ n: ++n, at, fresh: true, other: false, value: { totalValue: total, currency: 'EUR', cash: { availableToTrade: 0, inPies: 0, reservedForOrders: 0 }, investments: { currentValue: total } }, items, ...over })
const rows = (s: State, t = T) => wealthOf(s, t).map((r) => [r.month, r.savingsCents, r.how, r.investedPaidInCents, r.investedValueCents, r.putAsideCents])
const head = (s: State, t = T) => { const w = wealthShare(s, t); return w.hidden ? null : w.wealth.head }

describe('savings from one starting figure', () => {
  const start = fresh({ accounts: [MAIN], balances: [typed('m', '2027-01-31', 100000)] })
  const moved = [['2027-02-05', 'Has recibido una nomina de 2.000,00 €'], ['2027-02-06', 'Compra de 300,00 € en BAR UNO'], ['2027-03-06', 'Compra de 100,00 € en BAR UNO'], ['2027-04-06', 'Compra de 50,00 € en BAR UNO']].reduce((s, [d, t]) => said(s, d!, t!), start)
  it('works out three months by itself, and says since when', () => {
    expect(rows(moved).map((r) => r.slice(0, 3))).toEqual([['2027-01', 100000, 'entered'], ['2027-02', 270000, 'estimated'], ['2027-03', 260000, 'estimated'], ['2027-04', 255000, 'estimated']])
    expect(head(moved)).toMatchObject({ first: '2027-01', lastBalance: '2027-01-31', estimatedSince: '2027-01-31' })
    expect(unseenSince(moved, T)).toBeNull()
  })
  it('a typed correction counts from its day on and leaves earlier months alone', () => {
    const s = typeBalance(moved, 'm', '2027-04-02', 200000)
    expect(rows(s).map((r) => r.slice(0, 3))).toEqual([['2027-01', 100000, 'entered'], ['2027-02', 270000, 'estimated'], ['2027-03', 260000, 'estimated'], ['2027-04', 195000, 'estimated']])
    expect(head(s)?.estimatedSince).toBe('2027-04-02')
    // The months before a correction made since then do not claim to rest on it.
    expect(head(typeBalance(moved, 'm', '2027-05-05', 1))?.estimatedSince).toBe('2027-01-31')
  })
  it('a balance typed just after a month ended stands for it only when nothing else does', () => {
    expect(savingsAt(fresh({ accounts: [MAIN], balances: [typed('m', '2027-03-02', 77700)] }), '2027-02')).toMatchObject({ cents: 77700, how: 'entered' })
  })
  it('counts what was paid later on the day of the balance, and not what was paid before', () => {
    const s = said(fresh({ accounts: [MAIN], balances: [typed('m', '2027-02-10', 100000, '11:00')] }), '2027-02-10', 'Compra de 10,00 € en BAR UNO')
    expect(savingsAt(s, '2027-02')?.cents).toBe(99000)
    expect(savingsAt({ ...s, balances: [typed('m', '2027-02-10', 100000, '13:00')] }, '2027-02')?.cents).toBe(100000)
  })
  it('counts the last days of a month too when the balance was typed just before its end', () => {
    const s = said(fresh({ accounts: [MAIN], balances: [typed('m', '2027-01-29', 100000)] }), '2027-01-30', 'Compra de 10,00 € en BAR UNO')
    expect(savingsAt(s, '2027-01')).toMatchObject({ cents: 99000, how: 'entered' })
  })
  it('is null after days that were missed, until a balance is typed again', () => {
    const gap = { ...moved, cover: [{ from: '2026-12-01', to: '2027-02-10' }, { from: '2027-02-13', to: null }] }
    expect(rows(gap).map((r) => r.slice(0, 3))).toEqual([['2027-01', 100000, 'entered'], ['2027-02', null, null], ['2027-03', null, null], ['2027-04', null, null]])
    expect(unseenSince(gap, T)).toBe('2027-02')
    const again = typeBalance(gap, 'm', '2027-03-10', 300000)
    expect(rows(again).map((r) => r[1])).toEqual([100000, null, 300000, 295000])
    expect(unseenSince(again, T)).toBeNull()
  })
})

describe('Trading 212', () => {
  const base = fresh({ accounts: [MAIN], balances: [typed('m', '2027-01-31', 100000)] })
  it('without a key every one of its fields is null, never zero', () => {
    expect(wealthOf(base, T)[0]).toEqual({ month: '2027-01', savingsCents: 100000, currency: 'EUR', how: 'entered', investedPaidInCents: null, investedValueCents: null, investedValueAt: null, investedCurrency: null, putAsideCents: null })
    expect(head(base)).toMatchObject({ investedSource: null, investedFetchedAt: null })
  })
  it('adds up what was paid in and taken out by the end of each month, and nothing else', () => {
    const s = takeStocks(base, [got('2027-05-10T09:00', 900, [item('DEPOSIT', '2027-02-03', 500), item('WITHDRAW', '2027-04-07', -20.1), item('DEPOSIT', '2026-11-03', 100.05), item('FEE', '2027-02-04', -1), item('INTEREST_ON_FREE_CASH', '2027-02-04', 3), item('LENDING_INTEREST', '2027-02-05', 3)], { fresh: true })])
    expect(rows(s).map((r) => [r[0], r[1], r[3], r[5]])).toEqual([['2026-11', null, 10005, null], ['2026-12', null, 10005, null], ['2027-01', 100000, 10005, 110005], ['2027-02', 100000, 60005, 160005], ['2027-03', 100000, 60005, 160005], ['2027-04', 100000, 57995, 157995]])
    expect(head(s)).toMatchObject({ first: '2027-01', investedSource: 'trading212', investedFetchedAt: '2027-05-10T09:00' })
    // The sign of money taken out is not documented.
    expect(paidIn(takeStocks(base, [got('2027-05-10T09:00', 1, [item('DEPOSIT', '2027-02-03', 5), item('WITHDRAW', '2027-02-04', 2)], { fresh: true })]), '2027-02')).toBe(300)
  })
  it('takes the value fetched on the last day, the later of two', () => {
    const s = takeStocks(base, [got('2027-04-29T09:00', 1000), got('2027-04-30T09:00', 1100.1), got('2027-04-30T22:10', 1200.25), got('2027-05-01T09:00', 1300)])
    expect(worth(s, '2027-04')).toEqual({ cents: 120025, at: '2027-04-30T22:10' })
  })
  it('takes the first fetch within three days after a month without one on its last day, and none later', () => {
    const at = (d: string) => worth(takeStocks(base, [got('2027-04-20T09:00', 1), got(`${d}T09:00`, 2), got('2027-05-09T09:00', 3)]), '2027-04')
    expect([at('2027-05-03'), at('2027-05-04')]).toEqual([{ cents: 200, at: '2027-05-03T09:00' }, null])
  })
  it('never fills in a month before the key, and does not know the deposits of days not fetched yet', () => {
    const s = takeStocks(base, [got('2027-04-30T09:00', 500, [item('DEPOSIT', '2027-02-03', 500)], { fresh: true })])
    expect(rows(s).map((r) => [r[0], r[3], r[4]])).toEqual([['2027-01', 0, null], ['2027-02', 50000, null], ['2027-03', 50000, null], ['2027-04', null, 50000]])
  })
  it('keeps what it had when an answer makes no sense, and keeps a real zero', () => {
    const s = takeStocks(base, [got('2027-04-30T09:00', 500)])
    for (const bad of [{}, { totalValue: 'x', currency: 'EUR' }, { totalValue: 5 }, { totalValue: null, currency: 'EUR' }]) expect(takeStocks(s, [got('2027-05-01T09:00', 0, [], { value: bad as Got['value'] })])).toBe(s)
    expect(worth(takeStocks(base, [got('2027-04-30T09:00', 0)]), '2027-04')?.cents).toBe(0)
  })
  it('adds the cash when the total turns out to be the stocks alone', () => {
    const v = { totalValue: 100, currency: 'EUR', cash: { availableToTrade: 7, inPies: 0, reservedForOrders: 1 }, investments: { currentValue: 100 } }
    expect(worth(takeStocks(base, [got('2027-04-30T09:00', 0, [], { value: v })]), '2027-04')?.cents).toBe(10800)
    expect(worth(takeStocks(base, [got('2027-04-30T09:00', 0, [], { value: { ...v, totalValue: 108 } })]), '2027-04')?.cents).toBe(10800)
  })
  it('reads the same movement once, and starts again for another account', () => {
    const d = item('DEPOSIT', '2027-02-03', 500), s = takeStocks(takeStocks(base, [got('2027-05-01T09:00', 5, [d], { fresh: true })]), [got('2027-05-02T09:00', 5, [item('DEPOSIT', '2027-05-01', 1), d], { fresh: false })])
    expect(s.stocks?.moves).toHaveLength(2)
    const other = takeStocks(s, [got('2027-05-03T09:00', 5, [item('DEPOSIT', '2027-03-03', 9)], { fresh: true, other: true })])
    expect([other.stocks?.moves.length, other.stocks?.values.length]).toEqual([1, 1])
  })
  it('waits for the whole history when what it had is gone, as after an older backup', () => {
    expect(takeStocks(base, [got('2027-05-02T09:00', 5, [item('DEPOSIT', '2027-05-01', 1)], { fresh: false })])).toBe(base)
  })
  it('asks about a kind of movement it does not know, and knows no total until then', () => {
    const s = takeStocks(base, [got('2027-05-10T09:00', 5, [item('DEPOSIT', '2027-02-03', 500), item('TRANSFER', '2027-03-03', 40)], { fresh: true })])
    expect([paidIn(s, '2027-02'), paidIn(s, '2027-03'), toAnswer(s).length]).toEqual([50000, null, 1])
    const id = toAnswer(s)[0]!.id
    expect([1, -1, 0].map((as) => paidIn(answerMove(s, id, as as 1 | -1 | 0), '2027-03'))).toEqual([54000, 46000, 50000])
    expect(toAnswer(takeStocks(answerMove(s, id, 0), [got('2027-05-11T09:00', 5, [], { fresh: true })]))).toEqual([])
  })
  it('hands out another currency as it is and never adds it to euros', () => {
    const v = { totalValue: 800, currency: 'GBP', cash: { availableToTrade: 0 }, investments: { currentValue: 800 } }
    const s = takeStocks(base, [got('2027-05-01T09:00', 0, [item('DEPOSIT', '2027-02-03', 500, 'GBP')], { fresh: true, value: v })])
    expect(wealthOf(s, T).at(-1)).toMatchObject({ month: '2027-04', savingsCents: 100000, investedPaidInCents: 50000, investedValueCents: 80000, investedCurrency: 'GBP', putAsideCents: null })
    // Paid in with another currency than the account's: the sum is not known.
    expect(paidIn(takeStocks(base, [got('2027-05-01T09:00', 5, [item('DEPOSIT', '2027-02-03', 500, 'USD')], { fresh: true })]), '2027-02')).toBeNull()
  })
  it('is hidden with the other amounts', () => {
    const s = takeStocks(base, [got('2027-05-01T09:00', 5)])
    expect(wealthShare({ ...s, hide: true }, T)).toEqual({ date: T, hidden: true })
  })
})

describe('money moved to Trading 212', () => {
  const base = fresh({ accounts: [MAIN, SAFE], balances: [typed('m', '2027-01-31', 100000), typed('s', '2027-01-31', 50000)] })
  const OUT = 'Has hecho una transferencia de 100,00 € a Trading 212'
  it('is not spending, and leaves the cash accounts once', () => {
    const s = said(base, '2027-02-10', OUT), p = s.pays[0]!
    expect([p.is, isStocks(p), p.cents]).toEqual(['own', true, -10000])
    expect(savingsAt(s, '2027-02')?.cents).toBe(140000)
    expect(summaryOf(s, '2027-02-10', true).money?.month.spent).toBe(0)
    const d = detailOf(s, '2027-02-10', true)
    expect(d.hidden ? null : [d.payments[0]?.kind, Object.keys(d.payments[0]!).includes('stocks')]).toEqual(['own', false])
    const all = takeStocks(s, [got('2027-05-10T09:00', 90, [item('DEPOSIT', '2027-02-10', 100)], { fresh: true })])
    expect(wealthOf(all, T).map((r) => [r.month, r.putAsideCents])).toEqual([['2027-01', 150000], ['2027-02', 150000], ['2027-03', 150000], ['2027-04', 150000]])
  })
  it('knows a card payment to it and money coming back from it', () => {
    expect(said(base, '2027-02-10', 'Compra de 100,00 € en TRADING212 con tu tarjeta').pays.map(isStocks)).toEqual([true])
    const back = said(base, '2027-02-10', 'Has recibido una transferencia de 100,00 € de Trading 212')
    expect([back.pays[0]?.is, savingsAt(back, '2027-02')?.cents]).toEqual(['own', 160000])
    expect(said(base, '2027-02-10', 'Compra de 10,00 € en TRADING POST 2123').pays.map(isStocks)).toEqual([false])
  })
  it('does not dip when the money left on the last day and arrived in the next month', () => {
    const s = takeStocks(said(base, '2027-02-28', OUT), [got('2027-05-10T09:00', 90, [item('DEPOSIT', '2027-03-02', 100), item('DEPOSIT', '2027-03-03', 100)], { fresh: true })])
    expect([paidIn(s, '2027-02'), paidIn(s, '2027-03')]).toEqual([10000, 20000])
    const back = takeStocks(said(base, '2027-03-02', 'Has recibido una transferencia de 100,00 € de Trading 212'), [got('2027-05-10T09:00', 90, [item('WITHDRAW', '2027-02-27', -100)], { fresh: true })])
    expect([paidIn(back, '2027-02'), paidIn(back, '2027-03')]).toEqual([0, -10000])
  })
  it('puts right what was counted as spending before, unless the owner said it was', () => {
    const p = { ...said(base, '2027-02-10', OUT).pays[0]!, is: 'spend' as const, cat: 'other' }
    const { stocks: _, ...was } = p, s = { ...base, pays: [was] }
    expect(sweep(s).pays.map(isStocks)).toEqual([true]); expect(sweep(sweep(s))).toEqual(sweep(s))
    const own = setIs(sweep(s), p.id, 'spend')
    expect([own.pays[0]?.is, isStocks(own.pays[0]!), sweep(own)]).toEqual(['spend', false, own])
    expect(said(own, '2027-02-12', OUT).pays[1]?.is).toBe('spend')
  })
  it('can be told of a payment under another name, and remembers it', () => {
    let s = said(base, '2027-02-10', 'Has hecho una transferencia de 100,00 € a Banco Intermedio')
    s = setStocks(s, s.pays[0]!.id); expect(isStocks(s.pays[0]!)).toBe(true)
    expect(said(s, '2027-02-12', 'Has hecho una transferencia de 5,00 € a Banco Intermedio').pays.map(isStocks)).toEqual([true, true])
  })
  it('leaves what version 1.27 saved readable', () => {
    const { stocks: _, ...was } = base, now = { ...empty(), ...was } as State
    expect([now.stocks, wealthOf(now, T).length]).toEqual([null, 4])
  })
})
