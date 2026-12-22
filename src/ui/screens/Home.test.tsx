import { afterEach, beforeEach, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import Budget from './Budget'
import Home from './Home'
import Review from './Review'
import Import from './Import'
import { HEADING, importNotices } from '../../notifications/store'
import { allocationsFor } from '../../budget/allocations'
import { db } from '../../db/db'
import { seedDatabase } from '../../db/seed'
import type { TransactionRow } from '../../db/schema'
import { guardWording } from '../../test/wording'

const TODAY = '2026-12-16'
let n = 0
const tx = (valueDate: string, amountCents: number, description: string): TransactionRow => ({
  id: `t${++n}`, accountId: 'a', valueDate, amountCents, balanceCents: 500000, description, comment: null,
  ingCategory: amountCents > 0 ? null : 'Compras', ingSubcategory: amountCents > 0 ? null : 'Compras (otros)', kind: amountCents > 0 ? 'income' : 'spend', dedupKey: `K${n}`, importId: 'imp', fileSeq: n, roundupParentId: null, createdAt: 1, deletedAt: null,
})
beforeEach(async () => { n = 0; await db.delete(); await db.open(); await seedDatabase() })
afterEach(() => { cleanup() })
guardWording(4)
const said = () => (document.body.textContent ?? '').replace(/\u00a0/g, ' ')

it('opens on one number, what is waiting, and nothing of the full figures until they are asked for', async () => {
  await db.transactions.bulkAdd([tx('2026-12-01', 200000, 'Nomina'), tx('2026-12-15', -40000, 'Compra EN TIENDA')])
  render(<Home today={TODAY} computedAt={1} />)
  expect((await screen.findByText('100 €', { normalizer: (t) => t.replace(/\u00a0/g, ' ') })).tagName).toBe('STRONG')
  expect(said()).toMatch(/a day until payday, 1 January/)
  expect(screen.getByRole('link', { name: /2 places to check/ })).toHaveAttribute('href', '#/check')
  expect(document.querySelector('.dashboard')).toBeNull()
  const all = screen.getByText('All my figures').closest('details') as HTMLDetailsElement
  all.open = true; fireEvent(all, new Event('toggle'))
  await waitFor(() => expect(said()).toMatch(/December 2026/))
  expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
})

it('with nothing recorded offers to import, or to restore a backup', async () => {
  render(<Home today={TODAY} computedAt={1} />)
  expect(await screen.findByRole('link', { name: 'Import a statement' })).toHaveAttribute('href', '#/import')
  expect(screen.getByRole('link', { name: 'Restore a backup' })).toHaveAttribute('href', '#/settings')
})

it('warns when the records are old', async () => {
  await db.transactions.add(tx('2026-12-01', 200000, 'Nomina'))
  render(<Home today={TODAY} computedAt={1} />)
  expect(await screen.findByText(/Your records stop on 1 December, so this may be too high/)).toBeInTheDocument()
})

it('reviews the week in a sentence', async () => {
  await db.transactions.bulkAdd([...['2026-11-01', '2026-11-10', '2026-11-17', '2026-11-24', '2026-12-01'].map((d) => tx(d, -2000, 'Compra EN CAFE')), tx('2026-12-14', -5000, 'Compra EN LIBRERIA')])
  render(<Review today={TODAY} />)
  await waitFor(() => expect(said()).toMatch(/30 € more than your usual week\./))
  expect(said()).toMatch(/Most went to Libreria\./)
})

it('makes a budget from the last months in one tap, without the line that was unticked', async () => {
  await db.transactions.bulkAdd(['2026-09-05', '2026-10-05', '2026-11-05', '2026-12-05'].map((d) => tx(d, -10000, 'Compra EN TIENDA')))
  render(<Budget today={TODAY} />)
  const box = await screen.findByRole('checkbox', { name: /Compras \(otros\)/ })
  fireEvent.click(box)
  expect(screen.getByRole('button', { name: 'Use this budget' })).toBeDisabled()
  fireEvent.click(box)
  fireEvent.click(screen.getByRole('button', { name: 'Use this budget' }))
  await waitFor(async () => expect(await allocationsFor('2026-12')).toMatchObject([{ fixedCents: 10000 }]))
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Use this budget' })).toBeNull())
})

it('shows payments from the phone, asks about an unclear one, and takes a wrong one away', async () => {
  await db.transactions.add(tx('2026-12-01', 200000, 'Nomina'))
  await importNotices(`${HEADING}\na,2026-12-10 10:00,"Compra","Compra de 40,00 € en TIENDA EJEMPLO"\nb,2026-12-11 10:00,"ING","Movimiento de 14,00 €"\n`)
  render(<Home today={TODAY} computedAt={1} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Money out' }))
  expect(await screen.findByText('2 new payments since your statement')).toBeInTheDocument()
  expect(screen.queryByText('Is this a payment?')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: /Remove Tienda Ejemplo/ }))
  expect(await screen.findByText('1 new payment since your statement')).toBeInTheDocument()
})

it('takes the companion app’s file on the Import page and goes to Home', async () => {
  window.location.hash = '#/import'
  const { container } = render(<Import />)
  const file = new File([`${HEADING}\na,2026-12-10 10:00,"Compra","Compra de 40,00 € en TIENDA"\n`], 'ing.csv', { type: 'text/csv' })
  fireEvent.change(container.querySelector('input[type=file]') as HTMLInputElement, { target: { files: [file] } })
  await waitFor(() => expect(window.location.hash).toBe('#/'))
  expect((await db.settings.get('singleton'))?.notices).toHaveLength(1)
})
