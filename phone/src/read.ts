import { centsOf, readNotice } from '../../src/notifications/read'
import { fold } from '../../src/lib/text'
import type { Taught } from './model'

export type Read =
  | { kind: 'payment'; cents: number; name: string; description: string }
  | { kind: 'ignore' }
  | { kind: 'unread' }

export const words = (title: string, text: string): string[] => `${title} ${text}`.trim().split(/\s+/).filter(Boolean)
const AMOUNT = '(?<amount>[€]?[-+−]?\\d[\\d.,]*\\S*)'
const literal = (w: string): string => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** The words of a name without the punctuation around it. */
const TAIL = /[.,;:!"”»)]+$/
const HEAD = /^["“«(]+/

export const looksLikeAmount = (w: string): boolean => /^[€(]?[-+−]?\d[\d.,]*(?:€|EUR|euros?)?[.,;:!)]*$/i.test(w)
export const amountOf = (w: string): number | null => {
  const digits = /\d[\d.,]*/.exec(w)?.[0].replace(/[.,]+$/, '')
  return digits === undefined ? null : centsOf(digits)
}

/**
 * Makes a pattern of a sentence the owner has explained. `amount` is the word that is the amount and `name` the first and last
 * word of the name. Every other word with a digit in it (a date, a card, a balance) may differ next time; the rest must be the same.
 */
export function teach(title: string, text: string, amount: number | null, name: [number, number] | null, way: -1 | 0 | 1, who?: string): Taught {
  const all = words(title, text)
  const parts: string[] = []
  for (let i = 0; i < all.length; i++) {
    const w = all[i] as string
    if (name && i === name[0]) {
      const last = all[name[1]] as string
      parts.push(`${literal(HEAD.exec(w)?.[0] ?? '')}(?<name>.+?)${literal(TAIL.exec(last)?.[0] ?? '')}`)
      i = name[1]
    } else if (i === amount) parts.push(AMOUNT)
    else parts.push(/\d/.test(w) ? '\\S+' : literal(w))
  }
  return { re: `^${parts.join(' ')}$`, way, said: all.join(' '), ...(who === undefined ? {} : { name: who }) }
}

/** Reads one notification: first by what the owner has taught, then by the words the app knows. */
export function read(title: string, text: string, taught: readonly Taught[], from?: 'wallet'): Read {
  const whole = words(title, text).join(' ')
  for (const t of taught) {
    const m = new RegExp(t.re, 'u').exec(whole)
    if (!m) continue
    if (t.way === 0) return { kind: 'ignore' }
    const cents = m.groups?.amount === undefined ? null : amountOf(m.groups.amount)
    if (!cents) return { kind: 'unread' }
    const name = t.name ?? (m.groups?.name?.trim() || title.trim() || 'Payment')
    return { kind: 'payment', cents: t.way * cents, name, description: name }
  }
  if (from === 'wallet') return readWallet(title, text)
  const r = readNotice(title, text)
  // Without a name every such payment would look like the same place. Pay needs none.
  if (r.kind === 'payment') return nameless(r.name, title, text) && r.name !== 'Nomina' && !/traspaso|cuenta naranja/i.test(`${title} ${text}`) ? { kind: 'unread' } : r
  return { kind: r.kind === 'unclear' ? 'unread' : 'ignore' }
}

const EUROS = /(?:€|\bEUR)\s?(\d[\d.,]*)|(\d[\d.,]*)\s?(?:€|EUR\b)/gi
/** "1.234,56" and "1,234.56": Wallet writes amounts the way the phone's language does. The last separator is the cents when two digits follow it. */
function eitherWay(t: string): number | null {
  const d = t.replace(/[.,]+$/, ''), m = /^(\d[\d.,]*)[.,](\d{2})$/.exec(d)
  const n = Number((m ? m[1] as string : d).replace(/[.,]/g, '')) * 100 + Number(m?.[2] ?? 0)
  return Number.isSafeInteger(n) && n > 0 ? n : null
}

/**
 * Google Wallet puts the shop in the title and "€20.76 with Visa •••• 1234" under it. It also tells of tickets and loyalty cards:
 * without an amount in euros those are left alone, and anything else with an amount is put to the owner.
 */
function readWallet(title: string, text: string): Read {
  const sums = [...text.matchAll(EUROS)], said = fold(`${title} ${text}`).toLowerCase(), name = title.replace(/\s+/g, ' ').trim()
  if (sums.length === 0 && !new RegExp(EUROS).test(title)) return { kind: 'ignore' }
  if (/\b(declined|denied|failed|not completed|rechazad[oa]|denegad[oa]|cancelad[oa]|no se ha)\b/.test(said)) return { kind: 'ignore' }
  const cents = sums.length === 1 ? eitherWay(sums[0]?.[1] ?? sums[0]?.[2] ?? '') : null
  const card = /\b(with|con)\s+\S/.test(fold(text).toLowerCase()) || /[•*·]{2,}\s?\d/.test(text)
  if (cents === null || !card || name === '' || /\d\s?€|€\s?\d/.test(name) || /^(google )?(wallet|pay)$|^(payment|purchase|pago|compra)$/i.test(name) || /\b(refund(ed)?|reembolso|devolucion)\b/.test(said)) return { kind: 'unread' }
  return { kind: 'payment', cents: -cents, name, description: `Compra EN ${name}` }
}

const nameless = (name: string, title: string, text: string): boolean =>
  /^(Bizum|Transferencia|Recibo|Nomina)$/.test(name) || name === title.trim() || name === text.trim()
