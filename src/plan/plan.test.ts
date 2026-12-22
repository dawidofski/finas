import { beforeEach, describe, expect, it, vi } from 'vitest'
import { billsUntil } from './bills'
import { saveSuggested, suggestBudget } from './budget'
import { dailyNumber } from './daily'
import { latestWeek } from './week'
import { worthOverTime } from './worth'
import { allocationsFor } from '../budget/allocations'
import { SHARED_CACHE, takeSharedFile } from '../import/shared'
import { importTrading212 } from '../investments/store'
import { db } from '../db/db'
import { seedDatabase } from '../db/seed'
import type { TransactionRow } from '../db/schema'
import { protectStorage } from '../storage'

let n = 0
const tx = (valueDate: string, amountCents: number, description: string, over: Partial<TransactionRow> = {}): TransactionRow => ({
  id: `t${++n}`, accountId: 'a', valueDate, amountCents, balanceCents: 500000, description, comment: null,
  ingCategory: 'Compras', ingSubcategory: 'Compras (otros)', kind: amountCents > 0 ? 'income' : 'spend', dedupKey: `K${n}`, importId: 'imp', fileSeq: 1000 - n, roundupParentId: null, createdAt: 1, deletedAt: null, ...over,
})
const TODAY = '2026-12-16'
const add = (...rows: TransactionRow[]) => db.transactions.bulkAdd(rows)
const salary = (date: string, cents = 200000) => tx(date, cents, 'Nomina EMPRESA EJEMPLO', { ingCategory: null, ingSubcategory: null })
const saving = (date: string, cents: number) => tx(date, -cents, 'Transferencia internacional emitida 1')

beforeEach(async () => {
  n = 0; await db.delete(); await db.open(); await seedDatabase()
  await db.accounts.add({ id: 'a', fingerprint: 'a'.repeat(64), label: 'Cuenta', last4: null, currency: 'EUR', createdAt: 1, archived: false })
})

describe('what can be spent each day', () => {
  it('takes the bills and the usual saving off what came in, and shares the rest over the days to payday', async () => {
    await add(salary('2026-09-01'), salary('2026-10-01'), salary('2026-11-01'), salary('2026-12-01'),
      saving('2026-09-05', 30000), saving('2026-10-05', 30000), saving('2026-11-05', 30000),
      tx('2026-09-20', -5000, 'Recibo LUZ EJEMPLO'), tx('2026-10-20', -5000, 'Recibo LUZ EJEMPLO'), tx('2026-11-20', -5000, 'Recibo LUZ EJEMPLO'),
      tx('2026-12-15', -45000, 'Compra EN TIENDA'))
    // 2.000 in, 450 spent, 50 of electricity on the 20th, 300 usually put aside and not yet: 1.200 over 16 days.
    expect(await dailyNumber(TODAY)).toEqual({
      kind: 'number', perDayCents: 7500, leftCents: 120000, payday: '2027-01-01', days: 16, asOf: '2026-12-15', stale: false,
      parts: { incomeCents: 200000, spentCents: 45000, billsCents: 5000, savingCents: 30000, balanceCents: 500000 },
    })
  })

  it('never promises more than the account holds, never goes below nothing, and rounds down', async () => {
    await add(salary('2026-12-01'), tx('2026-12-15', -1000, 'Compra EN TIENDA', { balanceCents: 10001 }))
    expect(await dailyNumber(TODAY)).toMatchObject({ leftCents: 10001, perDayCents: 625 })
    await add(tx('2026-12-16', -300000, 'Compra EN COCHE', { balanceCents: -290000 }))
    expect(await dailyNumber(TODAY)).toMatchObject({ perDayCents: 0 })
  })

  it('counts from the salary, not from a small payment in after it', async () => {
    await add(salary('2026-12-01'), tx('2026-12-10', 2000, 'Bizum recibido', { ingCategory: null, ingSubcategory: null }))
    expect(await dailyNumber(TODAY)).toMatchObject({ payday: '2027-01-01', parts: { incomeCents: 202000 } })
  })

  it('says why there is no number, and when the records are old', async () => {
    expect(await dailyNumber(TODAY)).toEqual({ kind: 'none', why: 'no-records' })
    await add(tx('2026-12-01', -100, 'Compra EN TIENDA'))
    expect(await dailyNumber(TODAY)).toEqual({ kind: 'none', why: 'no-income' })
    await add(salary('2026-11-10'))
    expect(await dailyNumber(TODAY)).toEqual({ kind: 'none', why: 'payday-passed' })
    await add(salary('2026-12-02'))
    expect(await dailyNumber(TODAY)).toMatchObject({ stale: true, asOf: '2026-12-02' })
  })

  it('keeps payday inside a shorter month', async () => {
    await add(salary('2027-01-31'))
    expect(await dailyNumber('2027-02-03')).toMatchObject({ payday: '2027-02-28' })
  })
})

describe('bills', () => {
  it('lists what is expected, soonest first, and leaves out a weekly habit nobody confirmed', async () => {
    await add(...['2026-09-28', '2026-10-28', '2026-11-28'].map((d) => tx(d, -80000, 'Recibo ALQUILER')), ...['2026-10-05', '2026-11-04', '2026-12-05'].map((d) => tx(d, -1299, 'Pago en TELE')),
      ...['2026-11-25', '2026-12-02', '2026-12-09'].map((d) => tx(d, -300, 'Compra EN CAFE')))
    expect((await billsUntil(TODAY, '2027-01-16')).map((b) => [b.name, b.date, b.cents])).toEqual([['Alquiler', '2026-12-29', 80000], ['Tele', '2027-01-05', 1299]])
  })
})

describe('a budget from history', () => {
  it('takes the middle of the last three months, rounded up to 5 euros, and saves it from this month on', async () => {
    await add(tx('2026-09-05', -10100, 'x'), tx('2026-10-05', -12200, 'x'), tx('2026-11-05', -50000, 'x'), tx('2026-11-06', -900, 'y', { ingCategory: 'Ocio y viajes', ingSubcategory: 'Cafeterías y restaurantes' }))
    const s = await suggestBudget(TODAY)
    expect(s).toEqual([{ categoryId: 'cat.shopping', label: 'Compras (otros)', cents: 12500 }])
    await saveSuggested(s, TODAY)
    expect(await allocationsFor('2026-12')).toMatchObject([{ categoryId: 'cat.shopping', fixedCents: 12500, effectiveFrom: '2026-12-01' }])
    expect(await allocationsFor('2026-11')).toEqual([])
  })
})

describe('the week', () => {
  it('sets the last seven days on record against the weeks before, and says nothing about usual with too few', async () => {
    await add(tx('2026-12-10', -4000, 'Compra EN CAFE UNO'), tx('2026-12-14', -1000, 'Compra EN LIBRO'))
    expect(await latestWeek(TODAY)).toMatchObject({ from: '2026-12-08', to: '2026-12-14', spentCents: 5000, usualCents: null, top: [{ label: 'Cafe Uno', cents: 4000 }, { label: 'Libro', cents: 1000 }] })
    await add(...['2026-11-01', '2026-11-10', '2026-11-17', '2026-11-24', '2026-12-01'].map((d) => tx(d, -2000, 'Compra EN CAFE UNO')))
    expect((await latestWeek(TODAY))?.usualCents).toBe(2000)
  })
})

describe('everything together over time', () => {
  it('adds each account\u2019s own balance at the month end to what the holdings had cost by then', async () => {
    await add(tx('2026-10-30', -1, 'x', { balanceCents: 1000 }), tx('2026-11-20', -1, 'x', { balanceCents: 3000 }), tx('2026-12-10', -1, 'x', { balanceCents: 2000 }))
    await importTrading212(['Action,Time (UTC),ISIN,Ticker,Name,Notes,ID,No. of shares,Price / share,Currency (Price / share),Exchange rate,Result,Currency (Result),Gross Total,Currency (Gross Total),Withholding tax,Currency (Withholding tax),Currency conversion fee,Currency (Currency conversion fee),Record Date',
      'Market buy,2026-11-05 10:05:00+00:00,XX0000000001,EJEM,"Empresa Ejemplo",,B1,1.0000000000,5.00,EUR,1.00,,,5.00,"EUR",,,,,'].join('\n'))
    expect((await worthOverTime(TODAY)).map((p) => [p.month, p.cents])).toEqual([['2026-10', 1000], ['2026-11', 3500], ['2026-12', 2500]])
  })
})

describe('a file shared from another app', () => {
  it('is handed over once and removed, and a browser without a cache has none', async () => {
    expect(await takeSharedFile()).toBeNull()
    const gone = vi.fn(async () => true)
    vi.stubGlobal('caches', { has: async () => true, delete: gone, open: async () => ({ keys: async () => ['k'], match: async () => ({ blob: async () => new Blob(['abc'], { type: 'text/csv' }), headers: { get: () => 'mis%20datos.csv' } }) }) })
    const file = await takeSharedFile()
    expect([file?.name, file?.size, file?.type]).toEqual(['mis datos.csv', 3, 'text/csv'])
    expect(gone).toHaveBeenCalledWith(SHARED_CACHE)
    vi.unstubAllGlobals()
  })
})

describe('asking the browser to keep the data', () => {
  it('asks only when it has not been promised already, and never throws', async () => {
    expect(await protectStorage()).toBe('unknown')
    const persist = vi.fn(async () => true)
    vi.stubGlobal('navigator', { storage: { persisted: async () => false, persist } })
    expect(await protectStorage()).toBe('protected')
    vi.stubGlobal('navigator', { storage: { persisted: async () => true, persist } })
    expect(await protectStorage()).toBe('protected')
    expect(persist).toHaveBeenCalledTimes(1)
    vi.stubGlobal('navigator', { storage: { persisted: async () => { throw new Error('x') }, persist } })
    expect(await protectStorage()).toBe('unknown')
    vi.unstubAllGlobals()
  })
})
