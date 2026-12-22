import { beforeEach, describe, expect, it } from 'vitest'
import { checkEverythingBefore, checkGroups } from './check'
import { filePayee, othersOfPayee } from '../categories/payee'
import { addRule, listRules } from '../categories/store'
import { markChecked, resolveMany, writeAnnotation } from '../db/annotations'
import { exportBundle, restoreBundle } from '../db/backup'
import { db } from '../db/db'
import { seedDatabase } from '../db/seed'
import type { TransactionRow } from '../db/schema'
import { isShop, payeeKey, payeeLabel, rowName } from '../lib/payee'

let n = 0
const tx = (description: string, over: Partial<TransactionRow> = {}): TransactionRow => ({
  id: `t${++n}`, accountId: 'acc', valueDate: '2026-11-10', amountCents: -1000, balanceCents: 0, description, comment: null,
  ingCategory: 'Compras', ingSubcategory: 'Compras (otros)', kind: 'spend', dedupKey: `K${n}`, importId: 'imp', fileSeq: n, roundupParentId: null, createdAt: 1, deletedAt: null, ...over,
})
const categoryOf = async (id: string) => (await resolveMany([(await db.transactions.get(id))!]))[0]?.categoryId
beforeEach(async () => { n = 0; await db.delete(); await db.open(); await seedDatabase() })

describe('who a payment went to', () => {
  it('names the shop without the bank\u2019s opening words or reference numbers', () => {
    expect(payeeLabel('Compra EN SUPERMERCADO EJEMPLO 0042')).toBe('Supermercado Ejemplo')
    expect(payeeLabel('Pago en Televisión Ejemplo* A1234')).toBe('Televisión Ejemplo')
    expect(payeeLabel('12345')).toBe('12345')
    expect(rowName('Redondeo por tu compra de 34 EUR y 78 cts')).toBe('Redondeo por tu compra de 34 EUR y 78 cts')
    expect(rowName('Compra EN CAFE UNO')).toBe('Cafe Uno')
  })
  it('knows a transfer or a Bizum is not one shop', () => {
    expect([isShop('Compra EN CAFE UNO'), isShop('Bizum enviado a Persona Inventada'), isShop('Transferencia emitida')]).toEqual([true, false, false])
  })
})

describe('one correction for a whole shop', () => {
  it('files the ones here and the ones still to come, writes nothing on them, and leaves a hand-filed one alone', async () => {
    await db.transactions.bulkAdd([tx('Compra EN CAFE UNO 11'), tx('Compra EN CAFE UNO 22'), tx('Compra EN CAFE UNO CENTRO'), tx('compra en café uno 33')])
    await writeAnnotation('t2', { categoryId: 'cat.pets' }, 'owner')
    expect(await othersOfPayee('t1', 'Compra EN CAFE UNO 11')).toBe(2)
    await filePayee('Compra EN CAFE UNO 11', 'cat.restaurants')
    await db.transactions.add(tx('Compra EN CAFE UNO 99'))
    expect(await Promise.all(['t1', 't2', 't3', 't4', 't5'].map(categoryOf))).toEqual(['cat.restaurants', 'cat.pets', 'cat.shopping', 'cat.restaurants', 'cat.restaurants'])
    expect(await db.annotations.count()).toBe(1)
  })
  it('replaces an earlier answer for that shop and comes before a rule about words', async () => {
    await db.transactions.add(tx('Compra EN CAFE UNO'))
    await addRule('cafe', 'cat.pharmacy')
    expect(await categoryOf('t1')).toBe('cat.pharmacy')
    await filePayee('Compra EN CAFE UNO', 'cat.restaurants')
    await filePayee('Compra EN CAFE UNO', 'cat.groceries')
    expect(await categoryOf('t1')).toBe('cat.groceries')
    expect((await listRules()).filter((r) => r.payee === payeeKey('Compra EN CAFE UNO'))).toHaveLength(1)
  })
})

describe('checking a shop at a time', () => {
  it('groups by payee, most payments first, keeps money in and out apart, and leaves out what there is nothing to decide about', async () => {
    await db.transactions.bulkAdd([
      tx('Compra EN CAFE UNO 1'), tx('Compra EN CAFE UNO 2', { valueDate: '2026-11-12' }), tx('Compra EN CAFE UNO 3', { amountCents: 500, kind: 'income' }),
      tx('Compra EN LIBRERIA'), tx('Redondeo', { kind: 'roundup' }), tx('Traspaso', { kind: 'internal' }), tx('Compra EN BORRADA', { deletedAt: 5 }),
    ])
    const groups = await checkGroups()
    expect(groups.map((g) => [g.label, g.ids.length, g.totalCents, g.newest])).toEqual([['Cafe Uno', 2, -2000, '2026-11-12'], ['Cafe Uno', 1, 500, '2026-11-10'], ['Libreria', 1, -1000, '2026-11-10']])
    await markChecked(groups[0]!.ids, true)
    expect((await checkGroups()).map((g) => g.ids.length)).toEqual([1, 1])
  })
  it('ticks off everything before a date, keeps what was noted on it, writes no learning event, and can be undone', async () => {
    await db.transactions.bulkAdd([tx('Compra EN UNO', { valueDate: '2026-10-31' }), tx('Compra EN DOS', { valueDate: '2026-11-01' })])
    await writeAnnotation('t1', { note: 'mine' }, 'owner')
    const events = await db.learningEvents.count()
    const ids = await checkEverythingBefore('2026-11-01')
    expect(ids).toEqual(['t1'])
    expect(await db.annotations.get('t1')).toMatchObject({ reviewed: true, note: 'mine' })
    expect(await db.learningEvents.count()).toBe(events)
    await markChecked(ids, false)
    expect(await checkGroups()).toHaveLength(2)
  })
})

describe('restoring by merge', () => {
  it('adds the rules, day moods and investments this device lacks, and keeps its own where both have one', async () => {
    await filePayee('Compra EN CAFE UNO', 'cat.restaurants')
    const event = { id: 'B1', kind: 'buy' as const, action: 'Market buy', date: '2026-01-05', isin: null, ticker: 'EJEM', name: null, sharesE10: 1, totalCents: 100, currency: 'EUR', resultCents: null, feeCents: 0 }
    await db.settings.update('singleton', { dayMoods: { '2026-11-01': 'mood.happy', '2026-11-02': 'mood.sad' }, investments: [event] })
    const bundle: unknown = JSON.parse(JSON.stringify(await exportBundle()))
    await db.settings.update('singleton', { categoryRules: [], dayMoods: { '2026-11-02': 'mood.neutral' }, investments: [], theme: 'dark' })
    const report = await restoreBundle(bundle, 'merge')
    expect(report).toMatchObject({ ok: true, settingsAdded: { rules: 3, moods: 1, investments: 1 } })
    const after = await db.settings.get('singleton')
    expect(after?.dayMoods).toEqual({ '2026-11-01': 'mood.happy', '2026-11-02': 'mood.neutral' })
    expect(after?.investments).toHaveLength(1)
    expect(after?.categoryRules).toHaveLength(3)
    expect(after?.theme).toBe('dark')
    // Again: nothing more to add.
    expect((await restoreBundle(bundle, 'merge')).settingsAdded).toBeUndefined()
  })
})
