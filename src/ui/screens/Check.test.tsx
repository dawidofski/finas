import { afterEach, beforeEach, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import Check from './Check'
import Transactions from './Transactions'
import { db } from '../../db/db'
import { seedDatabase } from '../../db/seed'
import { resolveMany } from '../../db/annotations'
import type { TransactionRow } from '../../db/schema'
import { guardWording } from '../../test/wording'

let n = 0
const tx = (description: string, valueDate = '2026-11-10'): TransactionRow => ({
  id: `t${++n}`, accountId: 'acc', valueDate, amountCents: -1000, balanceCents: 0, description, comment: null,
  ingCategory: 'Compras', ingSubcategory: 'Compras (otros)', kind: 'spend', dedupKey: `K${n}`, importId: 'imp', fileSeq: n, roundupParentId: null, createdAt: 1, deletedAt: null,
})
beforeEach(async () => { n = 0; await db.delete(); await db.open(); await seedDatabase(); await db.transactions.bulkAdd([tx('Compra EN CAFE CENTRAL 1'), tx('Compra EN CAFE CENTRAL 2'), tx('Compra EN LIBRERIA', '2026-10-02')]) })
afterEach(() => { cleanup() })
guardWording(3)
const checked = async () => (await db.annotations.toArray()).filter((a) => a.reviewed).map((a) => a.transactionId).sort()

it('shows one place at a time, ticks it off with one tap, and undoes it', async () => {
  render(<Check today="2026-11-19" />)
  expect(await screen.findByRole('article', { name: 'Cafe Central' })).toBeInTheDocument()
  expect(screen.getAllByRole('article')).toHaveLength(1)
  fireEvent.click(screen.getByRole('button', { name: 'Looks right' }))
  expect(await screen.findByRole('article', { name: 'Libreria' })).toBeInTheDocument()
  expect(await checked()).toEqual(['t1', 't2'])
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
  expect(await screen.findByRole('article', { name: 'Cafe Central' })).toBeInTheDocument()
  expect(await checked()).toEqual([])
})

it('files a whole place elsewhere and ticks it off in the same tap, and undo puts both back', async () => {
  render(<Check today="2026-11-19" />)
  fireEvent.click(await screen.findByRole('button', { name: 'Change it' }))
  fireEvent.change(screen.getByRole('combobox', { name: 'All categories' }), { target: { value: 'cat.restaurants' } })
  expect(await screen.findByRole('article', { name: 'Libreria' })).toBeInTheDocument()
  const categories = async () => (await resolveMany(await db.transactions.toArray())).map((t) => t.categoryId)
  expect(await categories()).toEqual(['cat.restaurants', 'cat.restaurants', 'cat.shopping'])
  expect(await checked()).toEqual(['t1', 't2'])
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
  await screen.findByRole('article', { name: 'Cafe Central' })
  expect(await categories()).toEqual(['cat.shopping', 'cat.shopping', 'cat.shopping'])
  expect(await checked()).toEqual([])
})

it('skips a place without writing anything, and brings it back at the end', async () => {
  render(<Check today="2026-11-19" />)
  fireEvent.click(await screen.findByRole('button', { name: 'Skip' }))
  await screen.findByRole('article', { name: 'Libreria' })
  fireEvent.click(screen.getByRole('button', { name: 'Skip' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Look at them again' }))
  expect(await screen.findByRole('article', { name: 'Cafe Central' })).toBeInTheDocument()
  expect(await checked()).toEqual([])
})

it('ticks off the earlier months in one go', async () => {
  render(<Check today="2026-11-19" />)
  fireEvent.click(await screen.findByRole('button', { name: 'Everything before November 2026 is fine' }))
  await waitFor(() => expect(screen.queryByRole('button', { name: /Everything before/ })).toBeNull())
  expect(await checked()).toEqual(['t3'])
})

it.each([[true, ['cat.pharmacy', 'cat.pharmacy']], [false, ['cat.pharmacy', 'cat.shopping']]])('the editor offers to file every payment to that shop (accepted: %s)', async (accept, expected) => {
  render(<Transactions />)
  await screen.findByRole('table', { name: 'Transactions' })
  fireEvent.click(document.querySelector('[data-tx-open="t1"]')!)
  const category = await screen.findByLabelText('Category', { selector: '[role=dialog] select' })
  await waitFor(() => { fireEvent.change(category, { target: { value: 'cat.pharmacy' } }); expect(screen.getByText(/Do this for the other payment to Cafe Central/)).toBeInTheDocument() })
  if (!accept) fireEvent.click(screen.getByRole('checkbox', { name: /Do this for/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect((await resolveMany(await db.transactions.where('id').anyOf('t1', 't2').toArray())).map((t) => t.categoryId)).toEqual(expected)
})
