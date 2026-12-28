import { beforeEach, describe, expect, it } from 'vitest'
import { readNotice } from './read'
import { HEADING, importNotices, isNoticeFile, pendingPayments, setNotice } from './store'
import { dailyNumber } from '../plan/daily'
import { db } from '../db/db'
import { getSettings, seedDatabase } from '../db/seed'
import type { TransactionRow } from '../db/schema'

// Every sentence here is INVENTED: ING publishes no list of its notifications. They cover the ways such a line is usually put.
const pay = (title: string, text: string) => { const r = readNotice(title, text); return r.kind === 'payment' ? [r.cents, r.name] : r.kind }

describe('reading a notification', () => {
  it.each([
    ['Compra con tarjeta', 'Has pagado 12,50 € en TIENDA EJEMPLO con tu tarjeta', -1250, 'TIENDA EJEMPLO'],
    ['ING', 'Compra de 1.234,56€ en Cafetería El Ejemplo.', -123456, 'Cafetería El Ejemplo'],
    ['Pago realizado', '7 € en BAR UNO 22/12', -700, 'BAR UNO 22/12'],
    ['Pago', 'Pago de 9.99 EUR en LIBRERIA con tarjeta terminada en 1234', -999, 'LIBRERIA'],
    ['Pago', 'Pago de €4,20 en PANADERIA', -420, 'PANADERIA'],
    ['Bizum', 'Has enviado 20 € a Persona Ejemplo', -2000, 'Bizum Persona Ejemplo'],
    ['Bizum recibido', 'Persona Ejemplo te ha enviado 15,00 €', 1500, 'Bizum Persona Ejemplo'],
    ['Nuevo ingreso', 'Has recibido una transferencia de 2.000,00 € de Empresa Ejemplo', 200000, 'Transferencia Empresa Ejemplo'],
    ['Recibo', 'Has recibido un cargo de 45,10 euros de Luz Ejemplo', -4510, 'Recibo Luz Ejemplo'],
    ['Devolución', 'Devolución de compra de 30,00 € en ZAPATERIA', 3000, 'ZAPATERIA'],
    ['Compra', 'Compra de 5,00 € en KIOSCO. Saldo disponible: 812,33 €', -500, 'KIOSCO'],
    ['Compra', 'Compra confirmada de 8,00 € en CINE', -800, 'CINE'],
    // The bank's own wording, seen on a phone: a dot for the cents and no word for euros. The company and the amount are invented.
    ['ING', 'tu recibo de LUZ EJEMPLO S.A. por importe de 41.70 ha sido cargado en tu cuenta terminada en 1234', -4170, 'Recibo LUZ EJEMPLO S.A.'],
    ['', 'tu recibo de LUZ EJEMPLO S.A. por importe de 1,041.70 ha sido cargado en tu cuenta terminada en ****', -104170, 'Recibo LUZ EJEMPLO S.A.'],
    ['Recibo', 'Tu recibo de AGUA EJEMPLO por importe de 41,70 ha sido cargado en tu cuenta terminada en 1234', -4170, 'Recibo AGUA EJEMPLO'],
    ['Compra', 'Compra de 1,234.56 € en TIENDA', -123456, 'TIENDA'],
    ['Compra', 'Compra de 6,00 € en CINE con cargo a tu Cuenta Nómina', -600, 'CINE'],
  ])('%s: %s', (title, text, cents, name) => { expect(pay(title, text)).toEqual([cents, name]) })

  it.each([
    ['Compra denegada', 'Tu compra de 50,00 € en TIENDA ha sido denegada', 'no-money'],
    ['Confirma tu compra', 'Entra en la app: 50,00 € en TIENDA', 'no-money'],
    ['Pago', 'No se ha podido realizar el pago de 3,00 €', 'no-money'],
    ['Consigue 50 €', 'Trae a un amigo y recibe un abono de 50 €', 'unclear'],
    ['ING', 'Movimiento de 14,00 €', 'unclear'],
    ['Resumen', 'Compra de 14,00 € y otra compra de 3,00 €', 'unclear'],
    ['ING', 'Tu compra de 41.70 en TIENDA se ha cargado', 'unclear'],
    ['ING', 'tu recibo de LUZ EJEMPLO S.A. por importe de 41.70 ha sido devuelto', 'unclear'],
    ['ING', 'tu recibo de LUZ EJEMPLO S.A. por importe de 41.70 ha sido rechazado', 'no-money'],
    ['ING', 'tu recibo de LUZ EJEMPLO S.A. por importe de 41.70 será cargado en tu cuenta el 28.12', 'no-money'],
    ['ING', 'Tu recibo se cargará el 28.12 a las 12.30', 'other'],
    ['ING', 'Tu pago por importe de 41.70 USD', 'unclear'],
    ['Nuevo mensaje', 'Tienes un documento nuevo', 'other'],
  ])('does not count "%s: %s"', (title, text, kind) => { expect(pay(title, text)).toBe(kind) })
})

let n = 0
const tx = (valueDate: string, amountCents: number, description: string, over: Partial<TransactionRow> = {}): TransactionRow => ({
  id: `t${++n}`, accountId: 'a', valueDate, amountCents, balanceCents: 500000, description, comment: null,
  ingCategory: amountCents > 0 ? null : 'Compras', ingSubcategory: amountCents > 0 ? null : 'Compras (otros)', kind: amountCents > 0 ? 'income' : 'spend',
  dedupKey: `K${n}`, importId: 'imp', fileSeq: 1000 - n, roundupParentId: null, createdAt: 1, deletedAt: null, ...over,
})
const file = (...rows: Array<[string, string, string]>) => [HEADING, ...rows.map(([id, at, text]) => `${id},${at},"Compra","${text}"`)].join('\n')
const bought = (id: string, day: string, amount: string, shop = 'CAFE'): [string, string, string] => [id, `${day} 10:00`, `Compra de ${amount} € en ${shop}`]
const TODAY = '2026-12-16'

beforeEach(async () => {
  n = 0; await db.delete(); await db.open(); await seedDatabase()
  await db.accounts.add({ id: 'a', fingerprint: 'a'.repeat(64), label: 'Cuenta', last4: null, currency: 'EUR', createdAt: 1, archived: false })
  await db.transactions.add(tx('2026-12-01', 200000, 'Nomina EMPRESA EJEMPLO'))
})
const waiting = async (today = TODAY) => (await pendingPayments(today)).payments.map((p) => [p.id, p.cents])

describe('payments from the phone', () => {
  it('knows its own file, stores each notification once, and drops ones long past', async () => {
    expect([isNoticeFile(file()), isNoticeFile(file(bought('x', TODAY, '1,00'))), isNoticeFile('Action,Time')]).toEqual([false, true, false])
    expect(await importNotices(file(bought('old', '2026-09-01', '1,00')))).toEqual({ added: 1 })
    expect(await importNotices(file(bought('a', '2026-12-10', '3,00'), bought('a', '2026-12-10', '3,00'), ['bad', 'yesterday', 'x']))).toEqual({ added: 1 })
    expect(await importNotices(file(bought('a', '2026-12-10', '3,00')))).toEqual({ added: 0 })
    expect((await getSettings()).notices?.map((x) => x.id)).toEqual(['a'])
    expect(await db.transactions.count()).toBe(1)
  })

  it('takes payments off the daily number at once', async () => {
    const before = await dailyNumber(TODAY)
    await importNotices(file(bought('a', '2026-12-10', '160,00')))
    const after = await dailyNumber(TODAY)
    expect([before.kind === 'number' && before.leftCents, after.kind === 'number' && after.leftCents]).toEqual([200000, 184000])
  })

  it('lets a statement line take the place of one notification, a few days either way, and of no more than one', async () => {
    await importNotices(file(bought('a', '2026-12-10', '3,00'), bought('b', '2026-12-10', '3,00'), bought('c', '2026-12-12', '5,00')))
    await db.transactions.add(tx('2026-12-13', -300, 'Compra EN CAFE'))
    expect(await waiting()).toEqual([['b', -300], ['c', -500]])
    await db.transactions.bulkAdd([tx('2026-12-09', -300, 'Compra EN CAFE'), tx('2026-12-12', -500, 'Compra EN CAFE')])
    expect(await waiting()).toEqual([])
  })

  it('drops one the statement passed without showing, but not when only a savings statement is newer', async () => {
    await importNotices(file(bought('a', '2026-12-02', '3,00')))
    await db.accounts.add({ id: 'b', fingerprint: 'b'.repeat(64), label: 'Ahorro', last4: null, currency: 'EUR', createdAt: 1, archived: false })
    await db.transactions.bulkAdd([tx('2026-12-03', -100, 'x'), tx('2026-12-15', 100, 'y', { accountId: 'b' })])
    expect(await waiting()).toEqual([['a', -300]])
    await db.transactions.add(tx('2026-12-15', -100, 'x'))
    expect(await waiting()).toEqual([])
  })

  it('puts an unclear one to the owner, and does as told', async () => {
    await importNotices(file(['u', '2026-12-10 09:00', 'x'], ['m', '2026-12-10 09:00', 'x']).replaceAll('"Compra","x"', '"ING","Movimiento de 14,00 €"'))
    expect((await pendingPayments(TODAY)).unclear).toMatchObject([{ id: 'u', cents: 1400, text: 'ING: Movimiento de 14,00 €' }, { id: 'm' }])
    await setNotice('u', 'out'); await setNotice('m', 'no')
    expect(await pendingPayments(TODAY)).toMatchObject({ unclear: [], payments: [{ id: 'u', cents: -1400 }] })
  })

  it('starts the new month when the salary arrives by notification', async () => {
    const next = '2027-01-02'
    expect(await dailyNumber(next)).toEqual({ kind: 'none', why: 'payday-passed' })
    await importNotices(`${HEADING}\ns,2027-01-01 08:00,"Ingreso","Has recibido una transferencia de 2.000,00 € de Empresa Ejemplo"\n`)
    expect(await dailyNumber(next)).toMatchObject({ kind: 'number', payday: '2027-02-01', parts: { incomeCents: 200000, balanceCents: 700000 } })
  })

  it('counts a bill once when the notification says it has been paid', async () => {
    await db.transactions.bulkAdd(['2026-09-20', '2026-10-20', '2026-11-20'].map((d) => tx(d, -5000, 'Recibo LUZ EJEMPLO')))
    expect(await dailyNumber(TODAY)).toMatchObject({ parts: { billsCents: 5000, spentCents: 0 } })
    await importNotices(file(bought('a', TODAY, '50,00', 'LUZ')))
    expect(await dailyNumber(TODAY)).toMatchObject({ leftCents: 195000, parts: { billsCents: 0, spentCents: 5000 } })
  })

  it('does not call the records old while notifications carry on where the statement stops', async () => {
    expect(await dailyNumber(TODAY)).toMatchObject({ stale: true })
    await importNotices(file(bought('a', '2026-12-03', '1,00'), bought('b', '2026-12-15', '1,00')))
    expect(await dailyNumber(TODAY)).toMatchObject({ stale: false })
  })
})
