import { fold } from './text'

/** How a payee worked out from a description is marked, so it can never be taken for a merchant's id. */
export const DESCRIPTION_PREFIX = 'desc:'

/**
 * Who a payment went to, as a key: the bank's description with every word that holds a digit left out (a reference or card
 * number changes from one payment to the next, the rest of the line does not), accents and case ignored and spaces
 * collapsed. "Pago en TIENDA EJEMPLO* A1234" and "Pago en Tienda Ejemplo* B5678" are the same payee. Null when nothing is
 * left to go by.
 */
export function payeeKey(description: string): string | null {
  const words = fold(description).toUpperCase().split(/\s+/).filter((w) => w !== '' && !/\d/.test(w))
  return words.length === 0 ? null : `${DESCRIPTION_PREFIX}${words.join(' ')}`
}

/** "Compra EN", "Pago en", "Recibo": how the bank opens a line about a shop. What follows is the shop's own name. */
const OPENING = /^(?:compra|pago|recibo|adeudo|cargo|devoluci[oó]n|abono)(?:\s+(?:en|de|a|por))?\s+/i

/** A line that names a way of paying and not a shop: the same words can cover many different people and purposes. */
const NOT_A_SHOP = /^(?:DESC:)?(?:TRANSFERENCIA|BIZUM|REINTEGRO|TRASPASO|INGRESO|NOMINA)\b/

export const isShop = (description: string): boolean => !NOT_A_SHOP.test(fold(description).toUpperCase().trim())

/** What a list shows for one payment: the shop's name where the bank names one, else the bank's line as it stands. */
export const rowName = (description: string): string => (OPENING.test(description.trim()) ? payeeLabel(description) : description)

/**
 * A readable name for the payee: the bank's opening words and any reference numbers taken off, and SHOUTED words written
 * normally. For showing only; nothing is matched on it. A description with nothing left is shown as the bank wrote it.
 */
export function payeeLabel(description: string): string {
  const words = description.trim().replace(OPENING, '').split(/\s+/).filter((w) => w !== '' && !/\d/.test(w))
    .map((w) => w.replace(/\*+$/, '')).filter((w) => w !== '')
  if (words.length === 0) return description
  return words.map((w) => (w.length > 2 && w === w.toUpperCase() ? w.charAt(0) + w.slice(1).toLowerCase() : w)).join(' ')
}
