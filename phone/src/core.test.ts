import { describe, expect, it } from 'vitest'
import { addDays } from '../../src/lib/dates'
import { bars, byCategory, compare, total } from './periods'
import { budgetGoal, followBudgets, forecast, goalOf, incomeMonth, monthFacts, savedNow, streak, unusual, weekend, weekOf } from './figures'
import { keyOf } from './guess'
import { empty, type Payment, type State } from './model'
import { detailOf, isDelivery, unseen, type Detail } from './detail'
import { addOld, putBack, readOld } from './old'
import { chance, patterns } from './patterns'
import { read, teach } from './read'
import { summaryOf } from './share'
import { subscriptions } from './subs'
import { addCategory, apply, deafened, fillIn, forAll, morning, note, onlyThis, readAgain, rescue, setCategory, setIs, split, take, tellPayment, turn, unreadAgain, watch, widgetOf, worthDue, type Notice } from './work'

// Every name, amount and sentence here is invented.
const T = '2026-12-23'
let n = 0
const notice = (text: string, at = `${T} 13:29`, title = 'Compra'): Notice => ({ n: ++n, id: `n${n}`, at, title, text })
const pay = (at: string, cents: number, name: string, cat: string | null = null, over: Partial<Payment> = {}): Payment =>
  ({ id: `p${++n}`, at: at.length === 10 ? `${at}T12:00` : at, cents, name, key: keyOf(name), cat, is: cents < 0 ? 'spend' : 'income', src: 'notice', ...over })
const fresh = (over: Partial<State> = {}): State => ({ ...empty(), set: true, cover: [{ from: '2026-12-01', to: null }], ...over })

describe('wording the app does not know', () => {
  const said = 'ING te informa: movimiento 14,20 € TIENDA EJEMPLO UNO, tarjeta *1234. Saldo 800,10 €'
  it('is kept as it is and never counted', () => {
    const { state, fresh: f } = take(fresh(), [notice(said, `${T} 13:29`, '')])
    expect([f.length, state.pays.length, state.unread.map((u) => u.text)]).toEqual([0, 0, [said]])
  })
  it('is read by itself after one explanation, with another shop, amount, card and balance', () => {
    const { state } = take(fresh(), [notice(said, `${T} 10:00`, ''), notice('ING te informa: movimiento 1.003,00 € BAR (OTRO), tarjeta *9999. Saldo 1,00 €', `${T} 11:00`, '')])
    const taught = teach('', said, 4, [6, 8], -1)
    const after = readAgain({ ...state, taught: [taught] })
    expect(after.pays.map((p) => [p.cents, p.name])).toEqual([[-1420, 'TIENDA EJEMPLO UNO'], [-100300, 'BAR (OTRO)']])
    expect(after.unread).toEqual([])
    expect(read('', 'Otra cosa 14,20 €', [taught]).kind).toBe('unread')
  })
  it('can be explained as not a payment, and that beats the words the app knows', () => {
    const t = teach('Aviso', 'Compra de 5,00 € en KIOSCO', 3, [6, 6], 0)
    expect(read('Aviso', 'Compra de 7,00 € en CINE', [])).toMatchObject({ kind: 'payment' })
    expect(read('Aviso', 'Compra de 7,00 € en CINE', [t]).kind).toBe('ignore')
  })
  it('asks when the shop has no name, so that one answer never covers them all', () => {
    expect(read('Compra', 'Compra de 5,00 € realizada', []).kind).toBe('unread')
    expect(read('Nómina', 'Has recibido tu nómina de 900,00 €', [])).toMatchObject({ cents: 90000 })
  })
  it('survives characters that mean something in a pattern', () => {
    const t = teach('', 'Pago (+) [x] 3,00€ a B*C.', 3, [5, 5], -1)
    expect(read('', 'Pago (+) [x] 4,50€ a Z?Y.', [t])).toMatchObject({ cents: -450, name: 'Z?Y' })
  })
})

describe('a listener that Android stopped', () => {
  it('takes the days it missed out of the known ones, once, and leaves the web app\'s alone', () => {
    const old = { from: '2026-11-01', to: '2026-12-20', old: true as const }, s = fresh({ cover: [old, { from: '2026-12-01', to: null }] }), gap = { from: '2026-12-10', to: '2026-12-12' }, t = deafened(s, gap)
    expect(t.cover).toEqual([old, { from: '2026-12-01', to: '2026-12-09' }, { from: '2026-12-12', to: null }])
    expect(deafened(t, gap)).toBe(t); expect(deafened(s, undefined)).toBe(s)
  })
  it('loses no day when it was back the same day, and finds the days again after access was off in between', () => {
    const s = fresh(); expect(deafened(s, { from: T, to: T }).cover).toEqual(s.cover)
    const off = watch(s, false, '2026-12-11'), on = watch(deafened(off, { from: '2026-12-09', to: '2026-12-14' }), true, '2026-12-14')
    expect(on.cover).toEqual([{ from: '2026-12-01', to: '2026-12-08' }, { from: '2026-12-14', to: null }])
  })
})

describe('taking payments in', () => {
  it('takes each notification once, whatever order and however often it is offered', () => {
    const a = notice('Compra de 3,80 € en CAFE NORTE'), b = notice('Compra de 10,50 € en SUPER PLAZA')
    const one = take(fresh(), [b, a]).state
    expect(take(one, [a, b]).state).toEqual(one)
    expect(one.pays.map((p) => p.cat)).toEqual(['out', 'food'])
    expect(take({ ...one, last: 0 }, [a, b]).state.pays).toHaveLength(2)
  })
  it('learns a shop from one answer, for the past and the future, but not a person', () => {
    let s = take(fresh(), [notice('Compra de 9,00 € en KROKODIL'), notice('Compra de 8,00 € en KROKODIL'), notice('Has enviado 20 € a Persona Ejemplo', `${T} 14:00`, 'Bizum')]).state
    expect(s.pays.map((p) => p.cat)).toEqual([null, null, null])
    s = setCategory(s, s.pays[0]!.id, 'fun', T)
    s = setCategory(s, s.pays[2]!.id, 'shop', T)
    s = take(s, [notice('Compra de 1,00 € en Krokodil'), notice('Has enviado 5 € a Persona Ejemplo', `${T} 15:00`, 'Bizum')]).state
    expect(s.pays.map((p) => [p.cat, p.sure])).toEqual([['fun', undefined], ['fun', undefined], ['shop', undefined], ['fun', undefined], [null, undefined]])
  })
  describe('a shop that sells different things', () => {
    const buy = (at: string, sum = '9,00', who = 'AMAZON'): Notice => notice(`Compra de ${sum} € en ${who}`, `${T} ${at}`)
    const three = (): State => take(fresh(), [buy('09:00'), buy('10:00'), buy('11:00')]).state
    const cats = (s: State): (string | number | null | undefined)[][] => s.pays.map((p) => [p.cat, p.sure])
    it('changes only the payment that was tapped, and asks about the next', () => {
      let s = three()
      expect(cats(s)).toEqual([['shop', 80], ['shop', 80], ['shop', 80]])
      s = setCategory(s, s.pays[1]!.id, 'fun', T)
      expect(cats(s)).toEqual([['shop', 80], ['fun', undefined], ['shop', 80]])
      s = take(s, [buy('12:00')]).state
      expect(cats(s)[3]).toEqual(['shop', 50])
      expect(tellPayment(s, s.pays[3]!, T).actions.map((x) => x.label)).toEqual(['Right', 'Fun', 'More'])
      s = apply(s, `cat|${s.pays[3]!.id}|shop`, T)
      expect(cats(s)).toEqual([['shop', 80], ['fun', undefined], ['shop', 80], ['shop', undefined]])
    })
    it('keeps to that when the shop was taught as a whole before', () => {
      let s = three()
      s = setCategory(s, s.pays[0]!.id, 'shop', T)
      expect(s.places['AMAZON']).toEqual({ cat: 'shop' })
      s = setCategory(s, s.pays[2]!.id, 'fun', T)
      expect([s.pays.map((p) => p.cat), s.places['AMAZON']]).toEqual([['shop', 'shop', 'fun'], { mixed: true }])
    })
    it('undoes what an earlier version spread over all of them, and keeps what is set one by one', () => {
      const old = three()
      let s: State = { ...old, places: { AMAZON: { cat: 'fun' } }, pays: old.pays.map(({ sure: _, ...p }) => ({ ...p, cat: 'fun' })) }
      s = onlyThis(s, s.pays[0]!.id)
      expect(cats(s)).toEqual([['fun', undefined], ['shop', 50], ['shop', 50]])
      s = setCategory(s, s.pays[1]!.id, 'health', T); s = setCategory(s, s.pays[2]!.id, 'shop', T)
      s = forAll(s, s.pays[2]!.id)
      expect([cats(s).map((c) => c[0]), s.places['AMAZON']]).toEqual([['fun', 'health', 'shop'], { cat: 'shop' }])
    })
    it('leaves the others without a category when nothing is known of the shop', () => {
      let s = take(fresh(), [buy('09:00', '9,00', 'KROKODIL'), buy('10:00', '9,00', 'KROKODIL')]).state
      s = onlyThis(setCategory(s, s.pays[0]!.id, 'fun', T), s.pays[0]!.id)
      s = take(s, [buy('11:00', '9,00', 'KROKODIL')]).state
      expect(cats(s)).toEqual([['fun', undefined], [null, undefined], [null, undefined]])
    })
    it('holds for the name Google Wallet gives the shop too', () => {
      let s = three()
      s = setCategory(s, s.pays[1]!.id, 'fun', T)
      s = take(s, [buy('12:00', '7,77'), { ...notice('7,77 € con Visa ••1234', `${T} 12:00`, 'Amazon Tienda'), src: 'wallet' }]).state
      expect(s.pays).toHaveLength(4)
      expect(s.places[s.pays[3]!.twin!.key]).toEqual({ mixed: true })
    })
  })
  it('keeps count of right and wrong guesses', () => {
    let s = take(fresh(), [notice('Compra de 9,00 € en BAR UNO'), notice('Compra de 9,00 € en BAR DOS')]).state
    s = apply(s, `cat|${s.pays[0]!.id}|out`, T); s = apply(s, `cat|${s.pays[1]!.id}|fun`, T)
    expect(s.score).toEqual({ '2026-12-21': [2, 1] })
  })
  it('asks once whether money in is income, and pay and refunds are plain', () => {
    let s = take(fresh(), [notice('Persona Ejemplo te ha enviado 35,00 €', `${T} 09:00`, 'Bizum recibido'), notice('Has recibido tu nómina de 1.840,00 € de Empresa Ejemplo', '2026-12-29 09:12', 'Nómina'), notice('Devolución de compra de 30,00 € en ZAPATERIA')]).state
    expect(s.pays.map((p) => p.is)).toEqual(['ask', 'income', 'back'])
    expect(incomeMonth(s.pays[1]!)).toBe('2027-01')
    s = setIs(s, s.pays[0]!.id, 'back')
    s = take(s, [notice('Persona Ejemplo te ha enviado 5,00 €', `${T} 19:00`, 'Bizum recibido')]).state
    expect(s.pays.at(-1)!.is).toBe('back')
    // The same person being sent money is spending, whatever was said about money coming from them.
    s = take(s, [notice('Has enviado 20 € a Persona Ejemplo', `${T} 20:00`, 'Bizum')]).state
    expect(s.pays.at(-1)!.is).toBe('spend')
  })
  it('lets the owner say that what looked like spending was income, and reads that sender right from then on', () => {
    const n = (who: string, at: string, sum = '1.840,00'): Notice => notice(`Cargo de ${sum} € de ${who}`, `${T} ${at}`, 'Movimiento')
    let s = take(fresh(), [n('Empresa Ejemplo', '09:00'), n('Empresa Ejemplo', '09:30', '12,00'), n('Tienda Ejemplo', '10:00', '20,00')]).state
    expect(s.pays.map((p) => p.is)).toEqual(['spend', 'spend', 'spend'])
    s = turn(s, s.pays[0]!.id, 'income')
    expect(s.pays.map((p) => [p.cents, p.is, p.cat])).toEqual([[184000, 'income', null], [1200, 'income', null], [-2000, 'spend', null]])
    expect(widgetOf(s, T).days.find((d) => d.d === T)!.spent).toBe(2000)
    s = take(s, [n('Empresa Ejemplo', '11:00', '1.900,50'), n('Tienda Ejemplo', '12:00', '5,00')]).state
    expect(s.pays.slice(3).map((p) => [p.cents, p.is, p.name])).toEqual([[190050, 'income', s.pays[0]!.name], [-500, 'spend', s.pays[2]!.name]])
    s = turn(s, s.pays[3]!.id, 'spend')
    expect(s.pays[3]).toMatchObject({ cents: -190050, is: 'spend' })
  })
  it('makes a category once, and gives it a button when it is used', () => {
    const a = addCategory(fresh(), ' Pets '), b = addCategory(a.state, 'pets')
    expect([b.id, b.state.cats.length, a.state.cats.at(-1)!.name]).toEqual([a.id, empty().cats.length + 1, 'Pets'])
    let s = take(a.state, [notice('Compra de 9,00 € en VETERINARIO')]).state
    s = setCategory(s, s.pays[0]!.id, a.id, T)
    s = take(s, [notice('Compra de 4,00 € en KROKODIL', `${T} 13:00`)]).state
    expect(tellPayment(s, s.pays[1]!, T).actions.map((x) => x.label)).toEqual(['Pets', 'Groceries', 'More'])
  })
  it('does not take the name of the account for a salary', () => {
    const s = take(fresh(), [notice('Compra de 6,00 € en CINE con cargo a tu Cuenta Nómina'), notice('Persona Ejemplo te ha enviado 5,00 € a tu Cuenta Nómina', `${T} 10:00`, 'Bizum recibido')]).state
    expect(s.pays.map((p) => [p.cents, p.is])).toEqual([[-600, 'spend'], [500, 'ask']])
  })
  it('does not count money moved to the own savings account', () => {
    const s = take(fresh(), [notice('Has hecho un traspaso de 200,00 € a tu Cuenta Naranja', `${T} 10:00`, 'Traspaso')]).state
    expect([s.pays[0]?.is, widgetOf(s, T).days.every((d) => d.spent === 0)]).toEqual(['own', true])
  })
})

describe('the sums', () => {
  it('has separate goals and starts the week on Monday', () => {
    const s = fresh()
    expect(weekOf(T).map((d) => goalOf(s, d))).toEqual([2500, 2500, 2500, 2500, 2500, 4500, 4500])
    expect(weekend('2026-12-26')).toBe(true)
  })
  it('works out what the month keeps from what came in, bills, and days at least at their goal', () => {
    const s = fresh({ pays: [pay('2026-11-28', 210000, 'Nomina Empresa'), pay('2026-12-02', -80000, 'Recibo Alquiler', 'home'), pay('2026-12-05', -1000, 'Bar', 'out')] })
    const f = monthFacts(s, '2026-12', T)
    // 22 days known: one cost 10, the rest nothing. 23 to 31 December at their goal: 7 weekdays and 2 weekend days.
    expect(f).toMatchObject({ income: 210000, fixed: 80000, days: 1000 + 7 * 2500 + 2 * 4500, unknown: 0 })
    expect(f.kept).toBe(210000 - 80000 - f.days)
    expect(monthFacts(fresh(), '2026-12', T).kept).toBeNull()
  })
  it('uses the lowest of the last three months until this month is paid', () => {
    const s = fresh({ pays: [pay('2026-09-10', 150000, 'A'), pay('2026-10-10', 120000, 'A'), pay('2026-11-10', 190000, 'A')] })
    expect(monthFacts(s, '2026-12', T)).toMatchObject({ income: null, counted: 120000 })
  })
  it('counts days from before it was watching at their goal, not as free', () => {
    const f = monthFacts(fresh({ cover: [{ from: '2026-12-20', to: null }] }), '2026-12', T)
    expect([f.unknown, f.days]).toEqual([19, f.plan - goalOf(fresh(), '2026-12-20') - 2 * 2500])
  })
  it('says nothing about savings in a month it mostly missed', () => {
    const s = fresh({ cover: [{ from: '2026-12-20', to: null }], pays: [pay('2026-12-21', 1500, 'A')], saved: { cents: 100, month: '2026-12' } })
    expect([monthFacts(s, '2026-12', T).kept, savedNow(s, '2027-01-05')]).toEqual([null, 100])
  })
  it('counts a row of good days only over days it knows', () => {
    expect(streak(fresh({ cover: [{ from: '2026-12-20', to: null }] }), T)).toBe(3)
    expect(streak(fresh({ pays: [pay('2026-12-21', -2501, 'Bar', 'out')] }), T)).toBe(1)
  })
  it('adds finished months to what was saved', () => {
    const s = fresh({ cover: [{ from: '2026-11-01', to: null }], saved: { cents: 50000, month: '2026-11' }, pays: [pay('2026-11-03', 100000, 'A'), pay('2026-11-04', -30000, 'Recibo X', 'home')] })
    expect(savedNow(s, T)).toBe(120000)
    expect(savedNow(fresh(), T)).toBeNull()
  })
  it('does not call days free while it could not read', () => {
    const off = watch(fresh(), false, '2026-12-10'), on = watch(off, true, '2026-12-14')
    expect([off.cover, on.cover]).toEqual([[{ from: '2026-12-01', to: '2026-12-09' }], [{ from: '2026-12-01', to: '2026-12-09' }, { from: '2026-12-14', to: null }]])
    expect([watch(on, true, T) === on, streak(on, '2026-12-15'), watch(fresh({ cover: [{ from: T, to: null }] }), false, T).cover]).toEqual([true, 1, []])
  })
  it('stays quiet about today until it knows enough days like it', () => {
    const l = Array.from({ length: 30 }, (_, i) => pay(`${addDays(T, -1 - i)}T20:00`, -1000, 'Super', 'food'))
    expect(forecast(fresh({ cover: [{ from: addDays(T, -7), to: null }], pays: l }), T, 13)).toBeNull()
    expect(forecast(fresh({ cover: [{ from: addDays(T, -30), to: null }], pays: [...l, pay(T, -1600, 'Bar', 'out')] }), T, 13)).toMatchObject({ low: 2600, high: 2600, under: 0 })
  })
  it('points out a payment far above the usual', () => {
    const l = Array.from({ length: 6 }, (_, i) => pay(`2026-12-0${i + 1}`, -1000 - i, 'Super', 'food'))
    const big = pay('2026-12-20', -9000, 'Super', 'food')
    expect(unusual(fresh({ pays: [...l, big] }), big)).toEqual({ usual: 1003 })
    expect(unusual(fresh({ pays: l }), l[5]!)).toBeNull()
  })
})

describe('Google Wallet beside ING', () => {
  const wallet = (title: string, text: string, at = `${T} 13:29`): Notice => ({ ...notice(text, at, title), src: 'wallet' })
  it('reads its payments however the amount is written, and leaves tickets and refusals alone', () => {
    const r = (t: string, x: string): unknown => { const y = read(t, x, [], 'wallet'); return y.kind === 'payment' ? [y.cents, y.name] : y.kind }
    expect([r('Super Plaza', '€20.76 with Visa •••• 1234'), r('Bar 3 Hermanos', '20,76 € con Mastercard ••1234'), r('X', '€1,234.50 with Visa ••1234'), r('X', '1.234,50\u00a0€ con Visa ••1234')]).toEqual([[-2076, 'Super Plaza'], [-2076, 'Bar 3 Hermanos'], [-123450, 'X'], [-123450, 'X']])
    expect([r('Boarding pass', 'Gate 12 at 10:30'), r('Super Plaza', 'Declined: €5.00 with Visa ••1234'), r('Super Plaza', 'Refund of €5.00 with Visa ••1234'), r('Concert', 'Ticket €30.00'), r('Payment', '€5.00 with Visa ••1234')]).toEqual(['ignore', 'ignore', 'unread', 'unread', 'unread'])
  })
  it('counts once what both tell, in either order, also when the names differ', () => {
    for (const l of [[wallet('Super Plaza', '€12.50 with Visa ••1234'), notice('Compra de 12,50 € en SUPER PLAZA GRAN VIA', `${T} 15:00`)], [notice('Compra de 12,50 € en SP 0042 MADRID', `${T} 13:28`), wallet('Super Plaza', '€12.50 with Visa ••1234')]]) {
      const a = take(fresh(), [l[0]!]), b = take(a.state, [l[1]!])
      expect([b.state.pays.length, b.fresh.length, b.state.pays[0]!.twin !== undefined]).toEqual([1, 0, true])
      expect(take({ ...b.state, last: 0 }, l).state.pays).toHaveLength(1)
      const two = split(b.state, b.state.pays[0]!.id)
      expect(two.pays.map((p) => [p.cents, p.alone])).toEqual([[-1250, true], [-1250, true]])
    }
  })
  it('keeps apart two coffees, another amount, another time, and money sent to a person', () => {
    const l = [wallet('Cafe Norte', '€1.80 with Visa ••1', `${T} 09:00`), notice('Compra de 1,80 € en CAFE NORTE', `${T} 09:00`), wallet('Cafe Norte', '€1.80 with Visa ••1', `${T} 11:00`), notice('Compra de 1,80 € en CAFE NORTE', `${T} 11:01`),
      wallet('Otro', '€9.00 with Visa ••1', `${T} 12:00`), notice('Compra de 9,00 € en DISTINTO', `${T} 12:20`), notice('Has enviado 9,00 € a Persona Ejemplo', `${T} 12:01`, 'Bizum')]
    expect(take(fresh(), l).state.pays.map((p) => p.cents)).toEqual([-180, -180, -900, -900, -900])
  })
  it('holds an answer about one spelling for the other', () => {
    let s = take(fresh(), [wallet('Krokodil', '€7.00 with Visa ••1'), notice('Compra de 7,00 € en KROKODIL CENTRO')]).state
    s = setCategory(s, s.pays[0]!.id, 'fun', T)
    expect(take(s, [notice('Compra de 3,00 € en KROKODIL CENTRO', '2026-12-24 10:00')]).state.pays[1]!.cat).toBe('fun')
  })
  it('gives back what the other app said when a sentence was read wrong', () => {
    const s = take(fresh(), [notice('Compra de 7,00 € en KROKODIL'), wallet('Krokodil', '€7.00 with Visa ••1')]).state, u = unreadAgain(s, s.pays[0]!.id)
    expect([u.pays.map((p) => p.from), u.unread.length, readAgain(u).pays.length]).toEqual([['wallet'], 1, 1])
  })
})

describe('budgets and the daily goal', () => {
  const cats = (b: Record<string, [number, 'day' | 'week' | 'month' | 'year']>): State['cats'] => empty().cats.map((c) => (b[c.id] ? { ...c, budget: b[c.id]![0], per: b[c.id]![1] } : c.fixed ? c : { ...c, budget: 0 }))
  it('adds up budgets of every length, bills apart, and keeps the weekend split', () => {
    const s = followBudgets(fresh({ goal: { wd: 1000, we: 2000 }, cats: cats({ food: [7000, 'week'], out: [500, 'day'], fun: [73050, 'year'], home: [90000, 'month'] }) }), T)
    // 70 + 35 + 14 = 119 a week: 5 x 13 and 2 x 27.
    expect([s.goal, budgetGoal(s, T)!.week]).toEqual([{ wd: 1300, we: 2700 }, 11900])
    expect(followBudgets(s, T)).toBe(s)
    const small = followBudgets({ ...s, cats: cats({ food: [200, 'month'] }) }, T)
    expect(followBudgets({ ...small, cats: s.cats }, T).goal).toEqual(s.goal)
  })
  it('does not turn one small budget into the whole goal', () => {
    const one = empty().cats.map((c) => (c.id === 'fun' ? { ...c, budget: 3000 } : c)), s = fresh({ cats: one })
    expect([followBudgets(s, T).goal, budgetGoal(s, T)!.missing.length]).toEqual([s.goal, 6])
    const seen = fresh({ cats: one, cover: [{ from: '2026-10-01', to: null }], pays: [pay('2026-11-10', -56000, 'SUPER', 'food')] })
    expect(budgetGoal(seen, T)).toMatchObject({ missing: [], usual: [{ name: 'Groceries', week: 7000 }], week: 7690 })
  })
  it('leaves the goal alone without budgets, or when the owner set it', () => {
    const none = fresh(), own = fresh({ follow: false, cats: cats({ food: [7000, 'week'] }) })
    expect([followBudgets(none, T), followBudgets(own, T)]).toEqual([none, own])
  })
})

describe('one period beside another', () => {
  const s = fresh({ cover: [{ from: '2026-11-25', to: null }], pays: [pay('2026-12-22T10:00', -500, 'A', 'food'), pay('2026-12-22T20:00', -900, 'A', 'food'), pay('2026-12-23T09:00', -300, 'A', 'food'), pay('2026-12-16T13:00', -100, 'A', 'food'), pay('2026-12-18T13:00', -7000, 'A', 'food'), pay('2026-12-02T08:00', -80000, 'Rent', 'home')] })
  const at = `${T}T14:00`, v = (c: ReturnType<typeof compare>): number[] => [total(c.now.part), total(c.then.part), total(c.then.all)]
  it('compares up to the same moment while one still runs', () => {
    expect(v(compare(s, 'day', T, 1, at, false))).toEqual([300, 500, 1400])
    expect(v(compare(s, 'week', '2026-12-21', 1, at, false))).toEqual([1700, 100, 7100])
    expect(v(compare(s, 'week', '2026-12-14', 1, at, false))).toEqual([7100, 0, 0])
  })
  it('knows how much of the earlier one it saw, and keeps bills apart unless asked', () => {
    expect(compare(s, 'month', '2026-12-01', 1, at, false).then).toMatchObject({ seen: 0, of: 23 })
    expect(v(compare(s, 'month', '2026-12-01', 1, at, true))[0]).toBe(88800)
    expect(compare(s, 'month', '2027-03-01', 1, '2027-03-31T10:00', false).then).toMatchObject({ end: '2027-02-28', of: 28 })
  })
  it('splits a month by category without losing a cent, bills and unanswered ones too', () => {
    const x = { ...s, pays: [...s.pays, pay('2026-12-20T10:00', -250, 'B', null), pay('2026-12-20T11:00', -150, 'C', 'gone'), pay('2026-12-20T12:00', 5000, 'D', null, { is: 'income' })] }, m = compare(x, 'month', '2026-12-01', 1, at, true).now.part, l = byCategory(x, m)
    expect(l.filter((c) => c.cents > 0).map((c) => [c.id, c.cents])).toEqual([['food', 8800], ['home', 80000], [null, 400]])
    expect(l.reduce((n, c) => n + c.cents, 0)).toBe(total(m))
  })
  it('draws what it never saw as unknown, not as nothing spent', () => {
    expect(bars(s, 'month', T, false).slice(-3).map((b) => [b.start, b.cents, b.blank])).toEqual([['2026-10-01', 0, true], ['2026-11-01', 0, false], ['2026-12-01', 8800, false]])
    expect(bars(s, 'year', T, false).map((b) => b.start.slice(0, 4))).toEqual(['2022', '2023', '2024', '2025', '2026'])
  })
})

describe('subscriptions', () => {
  it('takes the owner at their word on how often', () => {
    const s = fresh({ subs: { GIMNASIA: 'year' }, pays: [pay('2026-12-10', -9000, 'Gimnasia', 'other')] })
    expect(subscriptions(s, T).subs).toMatchObject([{ every: 'year', next: '2027-12-10', perMonth: 750 }])
    expect(widgetOf(s, T).days.every((d) => d.spent === 0)).toBe(true)
  })
  const app = [pay('2026-11-22', -499, 'App Ejemplo', 'fun'), pay('2026-12-22', -499, 'App Ejemplo', 'fun')]
  it('asks at the second payment, and at the first for a name it knows', () => {
    expect(subscriptions(fresh({ pays: app }), T).maybe).toMatchObject([{ name: 'App Ejemplo', cents: 499 }])
    expect(subscriptions(fresh({ pays: [pay('2026-12-20', -1299, 'NETFLIX', 'fun')] }), T).maybe).toHaveLength(1)
    expect(subscriptions(fresh({ pays: [pay('2026-11-22', -499, 'Super', 'food'), pay('2026-12-22', -499, 'Super', 'food')] }), T).maybe).toEqual([])
  })
  it('watches the ones confirmed: next date, price rise, and out of the daily goal', () => {
    const s = fresh({ subs: { [app[0]!.key]: 'yes' }, pays: [app[0]!, { ...app[1]!, cents: -599 }] })
    expect(subscriptions(s, T)).toMatchObject({ maybe: [], subs: [{ next: '2027-01-22', cents: 599, was: 499, every: 'month' }] })
    expect(widgetOf(s, T).days.every((d) => d.spent === 0)).toBe(true)
    expect(subscriptions(s, '2027-03-20').subs).toEqual([])
  })
  it('moves a charge on the 31st to the end of a short month and back', () => {
    const s = fresh({ subs: { X: 'yes' }, pays: [pay('2027-01-31', -100, 'X', 'fun'), pay('2027-02-28', -100, 'X', 'fun')] })
    expect(subscriptions(s, '2027-03-01').subs[0]?.next).toBe('2027-03-31')
  })
  it('says each thing once', () => {
    const one = morning(fresh({ pays: app }), T)
    expect([one.tells.length, morning(one.state, T).tells.length]).toEqual([1, 0])
    const s = fresh({ subs: { [app[0]!.key]: 'yes' }, pays: app })
    expect(morning(s, '2027-01-21').tells.map((t) => t.title)).toEqual(['App Ejemplo tomorrow'])
  })
})

describe('if this, then that', () => {
  const build = (after: (out: boolean, i: number) => number): State => {
    const pays: Payment[] = []
    for (let i = 0; i < 20; i++) {
      const fri = addDays('2026-08-07', i * 7), out = i % 2 === 0
      if (out) pays.push(pay(`${fri}T21:00`, -2000, 'Bar', 'out'))
      pays.push(pay(`${addDays(fri, 1)}T12:00`, -after(out, i), 'Tienda', 'shop'))
    }
    return fresh({ cover: [{ from: '2026-08-01', to: null }], pays })
  }
  it('finds what is there and gives the real difference', () => {
    expect(patterns(build((out, i) => (out ? 6000 : 3000) + (i % 5) * 100), T).find((r) => r.id === 'friday')).toMatchObject({ diff: 3000, strength: 'strong', then: 'Saturday costs {€} more' })
  })
  it('says nothing about noise, or with too few days', () => {
    expect(patterns(build((_, i) => 3000 + ((i * 7919) % 1000)), T).filter((r) => r.id === 'friday')).toEqual([])
    expect(patterns({ ...build((o) => (o ? 6000 : 3000)), cover: [{ from: '2026-12-01', to: null }] }, T)).toEqual([])
  })
  it('gives the same chance every time', () => { expect(chance([1, 2, 3, 9], [2, 3, 1, 8, 4])).toBe(chance([1, 2, 3, 9], [2, 3, 1, 8, 4])) })
  it('rarely calls pure luck strong', () => {
    let wrong = 0, seed = 7
    const next = (): number => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return seed / 4294967296 }
    for (let k = 0; k < 40; k++) {
      const pays: Payment[] = []
      for (let d = '2026-09-01'; d < T; d = addDays(d, 1)) for (const [cat, h] of [['out', 21], ['food', 12], ['go', 9], ['out', 13]] as const) if (next() < 0.4) pays.push(pay(`${d}T${String(h).padStart(2, '0')}:00`, -Math.round(300 + next() * 3000), 'X' + cat, cat))
      if (patterns(fresh({ cover: [{ from: '2026-09-01', to: null }], pays }), T).some((r) => r.strength === 'strong')) wrong++
    }
    expect(wrong).toBeLessThanOrEqual(8)
  })
})

describe('what the phone shows', () => {
  it('asks about a guess, a new place and money in, with at most three answers', () => {
    const s = take(fresh(), [notice('Compra de 10,50 € en SUPER PLAZA'), notice('Compra de 3,80 € en KROKODIL'), notice('Persona Ejemplo te ha enviado 35,00 €', `${T} 13:29`, 'Bizum recibido')]).state
    const t = s.pays.map((p) => tellPayment(s, p, T))
    expect(t.map((x) => x.title)).toEqual(['10,70 € left today', '10,70 € left today', '35,00 € came in'].map((x) => x.replace(' €', '\u00a0€')).map((x, i) => (t[i]!.title.includes('\u00a0') ? x : x.replace('\u00a0', ' '))))
    expect(t.map((x) => x.actions.map((a) => a.label))).toEqual([['Right', 'Eating out', 'More'], ['Groceries', 'Eating out', 'More'], ['Income', 'Paid back', 'My own']])
    expect(apply(s, t[1]!.actions[0]!.do, T).pays[1]).toMatchObject({ cat: 'food' })
  })
})

describe('messages an earlier version dropped', () => {
  const bill = notice('tu recibo de LUZ EJEMPLO S.A. por importe de 41.70 ha sido cargado en tu cuenta terminada en 1234', `${T} 08:00`, 'ING'), bought = notice('Compra de 5,00 € en KROKODIL', `${T} 09:00`), chat = notice('Tienes un documento nuevo', `${T} 10:00`)
  const before = fresh({ last: chat.n }), all = [bill, bought, chat]
  it('are counted once, and a payment the owner removed stays away', () => {
    const s = rescue(before, all)
    expect(s.pays).toMatchObject([{ id: bill.id, cents: -4170, name: 'Recibo LUZ EJEMPLO S.A.', cat: 'home', is: 'spend', at: `${T}T08:00` }])
    expect([s.last, s.unread]).toEqual([chat.n, []])
    expect([rescue({ ...s, pays: [] }, all).pays, take(s, all).fresh]).toEqual([[], []])
  })
})

describe('a message Android hid', () => {
  const hid = (at: string): Notice => ({ ...notice('Sensitive notification content hidden', `${T} ${at}`, 'ING'), hidden: true })
  it('is never dropped, and counts once the owner says what it was', () => {
    const [a, b, c] = [hid('08:00'), hid('08:00'), hid('09:00')], s = readAgain(take(fresh(), [a, b, c]).state)
    expect([s.pays.length, s.unread.map((u) => u.hidden)]).toEqual([0, [true, true, true]])
    const done = fillIn(fillIn(fillIn(s, a.id, { cents: -4170, name: 'Luz Ejemplo' }), b.id, { cents: 90000, name: 'Income' }), c.id, null)
    expect(done.unread).toEqual([])
    expect(done.pays).toMatchObject([{ id: a.id, cents: -4170, name: 'Luz Ejemplo', is: 'spend', at: `${T}T08:00` }, { id: b.id, cents: 90000, is: 'income' }])
    expect(done.pays.some((p) => p.raw)).toBe(false)
    expect(rescue(fresh({ last: c.n }), [a, b, c]).unread.length).toBe(3)
  })
})

describe('totals for another app', () => {
  const s = fresh({ goal: { wd: 2000, we: 4000 }, target: { name: 'Secret trip', cents: 90000 }, places: {}, cats: empty().cats.map((c) => (c.id === 'food' ? { ...c, budget: 10000, per: 'week' as const } : c)), pays: [
    pay('2026-11-28', 150000, 'EMPRESA EJEMPLO'), pay('2026-12-02', -70000, 'CASERO EJEMPLO', 'home'), pay('2026-12-10', -3000, 'SUPER PLAZA', 'food'), pay('2026-12-22', -2500, 'SUPER PLAZA', 'food'), pay(T, -500, 'KROKODIL'), pay(T, 900, 'PERSONA EJEMPLO', null, { is: 'ask' })] })
  it('are right', () => {
    const x = summaryOf(s, T, true), m = x.money!
    expect([x.date, x.set, x.reading, x.waiting, m.today, m.week]).toEqual([T, true, true, 2, { goal: 2000, spent: 500, left: 1500 }, { from: '2026-12-21', to: '2026-12-27', goal: 18000, spent: 3000, left: 15000 }])
    expect(m.month).toMatchObject({ month: '2026-12', everyday: 6000, bills: 70000, spent: 76000, income: 150000, expectedKept: monthFacts(s, '2026-12', T).kept })
    expect(m.categories).toEqual([{ name: 'Groceries', month: 5500, budget: { cents: 10000, per: 'week', spent: 2500 } }, { name: 'Home and bills', month: 70000, budget: null }])
    expect([m.days.length, m.days[0], m.days.at(-1), m.days.find((d) => d.date === '2026-12-01')]).toEqual([30, { date: '2026-11-24', spent: null }, { date: T, spent: 500 }, { date: '2026-12-01', spent: 0 }])
  })
  it('name no shop, person or goal, and give no amounts while they are hidden', () => {
    const t = JSON.stringify(summaryOf(s, T, true))
    for (const p of s.pays) expect(t).not.toContain(p.name)
    expect(t).not.toContain('Secret')
    expect(summaryOf({ ...s, hide: true }, T, true)).toMatchObject({ hidden: true, money: null })
    expect(summaryOf(empty(), T, false)).toMatchObject({ set: false, reading: false, money: null })
  })
})

describe('the single payments another app gets', () => {
  const open = (s: State, today = T): Extract<Detail, { hidden: false }> => { const d = detailOf(s, today, true); if (d.hidden) throw new Error('hidden'); return d }
  const one = (s: State, id: string) => open(s).payments.find((p) => p.id === id)!
  it('say what is known and leave null what is not', () => {
    const s = fresh({ pays: [pay(`${T}T20:15`, -1850, 'GLOVO MADRID', 'out', { id: 'a', sure: 80 }), pay(`${T}T10:00`, 700, 'PERSONA EJEMPLO', null, { id: 'b', is: 'ask' }), pay(`${T}T11:00`, -300, 'KIOSCO', null, { id: 'c' }), pay(`${T}T12:30`, -900, 'BAR SOL', 'out', { id: 'd', plan: 'impulse', worth: 'no', from: 'wallet' }), pay(`${T}T13:30`, -500, 'Cash', 'other', { id: 'e', src: 'cash' })] })
    expect(one(s, 'a')).toEqual({ id: 'a', at: `${T}T20:15`, timeKnown: true, cents: -1850, currency: 'EUR', kind: 'spend', category: 'Eating out', categoryId: 'out', fixed: false, sure: false, name: 'GLOVO MADRID', key: keyOf('GLOVO MADRID'), src: 'ing', refundOf: null, recurringKey: null, tags: ['delivery'], worthIt: null })
    expect(one(s, 'b')).toMatchObject({ kind: 'undecided', category: null, fixed: null, sure: null })
    expect(one(s, 'c')).toMatchObject({ kind: 'spend', category: null, sure: null })
    expect(one(s, 'd')).toMatchObject({ sure: true, src: 'wallet', tags: ['impulse'], worthIt: 'no' })
    expect(one(s, 'e')).toMatchObject({ timeKnown: true, src: 'cash', sure: null })
  })
  it('never carry what the bank wrote, and are gone while amounts are hidden', () => {
    const s = take(fresh(), [notice('Compra de 3,80 € en CAFE NORTE con tarjeta')]).state
    expect(JSON.stringify(open(s))).not.toContain('con tarjeta')
    expect(detailOf({ ...s, hide: true }, T, true)).toEqual({ date: T, hidden: true })
  })
  it('do not take noon for the time of an imported one, nor its category for the owner\'s word', () => {
    const p = pay('2026-03-02', -1000, 'TIENDA ANTIGUA', 'shop', { id: 'o', src: 'old' }), s = fresh({ pays: [p, pay(`${T}T09:10`, -100, 'KIOSCO', 'shop')] })
    expect(one(s, 'o')).toMatchObject({ timeKnown: false, src: 'import', sure: null })
    expect(one({ ...s, places: { [p.key]: { cat: 'shop' } } }, 'o').sure).toBe(true)
    expect([open(s).first, open(s).timesFrom]).toEqual(['2026-03-02', T])
  })
  it('tie a refund to its purchase only when there is one it can be', () => {
    const buy = pay('2026-12-10', -3330, 'ZAPATOS NORTE', 'shop', { id: 'buy' }), back = pay('2026-12-20', 3330, 'ZAPATOS NORTE', null, { id: 'back', is: 'back' })
    expect(one(fresh({ pays: [buy, back] }), 'back')).toMatchObject({ kind: 'refund', refundOf: 'buy', category: 'Shopping', sure: false })
    expect(one(fresh({ pays: [buy, { ...buy, id: 'buy2' }, back] }), 'back')).toMatchObject({ refundOf: null, category: null })
    expect(one(fresh({ pays: [buy, { ...back, cents: 1000 }] }), 'back').refundOf).toBeNull()
    expect(one(fresh({ pays: [buy, { ...back, cents: 1000, of: 'buy' }] }), 'back').refundOf).toBe('buy')
    expect(one(fresh({ pays: [back] }), 'back').refundOf).toBeNull()
  })
  it('come with the totals saying what was refunded, and the totals as they were', () => {
    const buy = pay('2026-12-10', -3330, 'ZAPATOS NORTE', 'shop'), s = fresh({ pays: [buy] }), after = { ...s, pays: [buy, pay(T, 3330, 'ZAPATOS NORTE', null, { is: 'back' }), pay(T, 500, 'BIZUM PERSONA', null, { is: 'back' })] }
    const { refunded, ...a } = summaryOf(after, T, true).money!, { refunded: none, ...b } = summaryOf(s, T, true).money!
    expect(a).toEqual(b)
    expect(none).toEqual({ today: 0, week: 0, month: 0, days: [], categories: [] })
    expect(refunded).toEqual({ today: 3830, week: 3830, month: 3830, days: [{ date: T, cents: 3830 }], categories: [{ name: 'Shopping', month: 3330 }, { name: null, month: 500 }] })
  })
  it('come with each subscription, its price changes, and those that stopped', () => {
    const s = fresh({ subs: { NETFLIX: 'month', DAZN: 'month' }, pays: [pay('2026-10-14', -1299, 'NETFLIX', 'fun', { id: 'n1' }), pay('2026-11-14', -1299, 'NETFLIX', 'fun'), pay('2026-12-14', -1399, 'NETFLIX', 'fun'), pay('2026-06-01', -999, 'DAZN', 'fun', { id: 'z' })] }), r = open(s).recurring
    expect(r.find((x) => x.key === 'NETFLIX')).toEqual({ key: 'NETFLIX', name: 'NETFLIX', kind: 'subscription', cents: 1399, currency: 'EUR', every: 'month', next: '2027-01-14', last: '2026-12-14', firstSeen: '2026-10-14', stopped: false, changes: [{ date: '2026-12-14', from: 1299, to: 1399 }] })
    expect(r.find((x) => x.key === 'DAZN')).toMatchObject({ stopped: true, next: null })
    expect([one(s, 'n1').recurringKey, one(s, 'z').recurringKey]).toEqual(['NETFLIX', 'DAZN'])
    expect(subscriptions(s, T).subs.map((x) => x.key)).toEqual(['NETFLIX'])
  })
  it('come with the days that were not seen', () => {
    const cover = [{ from: '2026-12-10', to: null }, { from: '2026-10-01', to: '2026-11-30', old: true as const }]
    expect(unseen(fresh({ cover }), T)).toEqual([{ from: null, to: '2026-09-30', why: 'before' }, { from: '2026-12-01', to: '2026-12-09', why: 'gap' }])
    expect(unseen(watch(fresh({ cover }), false, T), T).at(-1)).toEqual({ from: T, to: null, why: 'gap' })
    expect(unseen(fresh({ cover, unread: [{ id: 'u', at: `${T}T10:00`, title: '', text: 'x' }] }), T).at(-1)).toEqual({ from: T, to: T, why: 'message' })
    expect(unseen(empty(), T)).toEqual([{ from: null, to: null, why: 'before' }])
  })
  it('know food delivery by name, and not what only looks like it', () => {
    const is = (name: string): boolean => isDelivery(pay(T, -1, name))
    expect(['GLOVO*PEDIDO', 'Glovoapp', 'JUST EAT SPAIN', 'UBER *EATS', 'Deliveroo'].map(is)).toEqual([true, true, true, true, true])
    expect(['UBER TRIP', 'BAR JUSTO', 'PIZZERIA EATS', 'BOLT'].map(is)).toEqual([false, false, false, false])
  })
})

describe('was it worth it', () => {
  it('is asked once, a week later, above the amount chosen, and never of a fixed cost', () => {
    const s = fresh({ worthOver: 3000, pays: [pay('2026-12-16', -3001, 'A', 'shop', { id: 'a' }), pay('2026-12-17', -9000, 'B', 'shop'), pay('2026-12-10', -3000, 'C', 'shop'), pay('2026-12-02', -70000, 'D', 'home'), pay('2026-11-01', -9000, 'E', 'shop')] })
    expect(worthDue(s, T).map((p) => p.id)).toEqual(['a'])
    const said = note(s, 'a', { worth: 'skip' })
    expect([worthDue(said, T), worthDue({ ...s, worthOver: null }, T), said.pays[0]!.worth]).toEqual([[], [], 'skip'])
    expect(note(said, 'a', { worth: undefined, plan: 'planned' }).pays[0]).toEqual({ ...s.pays[0], plan: 'planned' })
  })
})

describe('coming from the web app', () => {
  const tx = (id: string, valueDate: string, amountCents: number, description: string, sub: string | null, kind = amountCents > 0 ? 'income' : 'spend') => ({ id, valueDate, amountCents, description, kind, ingCategory: sub ? 'G' : null, ingSubcategory: sub, deletedAt: null })
  const cat = (id: string, name: string, kind: string, isUserCreated = false) => ({ id, name, kind, isUserCreated, parentId: null, ingMappings: [`G / ${name}`] })
  const bundle = { format: 'finance-export', schemaVersion: 1, tables: {
    transactions: [tx('a', '2026-11-02', -1200, 'Pago en SUPER PLAZA MADRID ES', 'Supermercados y alimentación'), tx('b', '2026-11-03', -500, 'Pago en KROKODIL', 'Supermercados y alimentación'), tx('c', '2026-11-04', -9000, 'Traspaso emitido', 'Traspaso entre cuentas'), tx('d', '2026-11-28', 200000, 'Nomina EMPRESA', null), tx('e', '2026-12-10', -700, 'Pago en CINE', 'Cine')],
    annotations: [{ transactionId: 'b', categoryId: 'mine', subcategoryId: null }],
    categories: [cat('f', 'Supermercados y alimentación', 'essential'), cat('t', 'Traspaso entre cuentas', 'internal'), cat('k', 'Cine', 'discretionary'), cat('mine', 'Reptiles', 'discretionary', true)], settings: [{}], transfers: [] } }
  it('brings payments with the corrections, once, and never over days the app counted itself', () => {
    const old = readOld(bundle)
    if (!old.ok) throw new Error(old.why)
    expect(old.pays.map((p) => [p.cat, p.is])).toEqual([['food', 'spend'], ['mine', 'spend'], [null, 'own'], [null, 'income'], ['fun', 'spend']])
    const s = addOld(addOld(fresh(), old), old)
    expect([s.pays.length, s.cover, s.cats.filter((c) => c.id === 'mine').length]).toEqual([4, [{ from: '2026-11-02', to: '2026-11-30', old: true }, { from: '2026-12-01', to: null }], 1])
    expect(take(s, [notice('Compra de 2,00 € en Super Plaza')]).state.pays.at(-1)!.key).toBe(s.pays.find((p) => p.id === 'old.a')!.key)
  })
  it('puts its own backup back without calling the days since then free', () => {
    const s = putBack({ ...fresh(), last: 9 }, fresh({ pays: [pay('2026-12-10', -5, 'X')] }), '2026-12-20', T, 'p')
    expect([s.pays.length, s.last, s.cover, streak(s, T)]).toEqual([1, 9, [{ from: '2026-12-01', to: '2026-12-20' }, { from: T, to: null }], 0])
  })
  it('refuses anything else', () => { expect([readOld(null).ok, readOld({ format: 'x' }).ok]).toEqual([false, false]) })
})
