import { centsOf, readNotice } from '../../src/notifications/read'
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
export function teach(title: string, text: string, amount: number | null, name: [number, number] | null, way: -1 | 0 | 1): Taught {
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
  return { re: `^${parts.join(' ')}$`, way, said: all.join(' ') }
}

/** Reads one notification: first by what the owner has taught, then by the words the app knows. */
export function read(title: string, text: string, taught: readonly Taught[]): Read {
  const whole = words(title, text).join(' ')
  for (const t of taught) {
    const m = new RegExp(t.re, 'u').exec(whole)
    if (!m) continue
    if (t.way === 0) return { kind: 'ignore' }
    const cents = m.groups?.amount === undefined ? null : amountOf(m.groups.amount)
    if (!cents) return { kind: 'unread' }
    const name = m.groups?.name?.trim() || title.trim() || 'Payment'
    return { kind: 'payment', cents: t.way * cents, name, description: name }
  }
  const r = readNotice(title, text)
  // Without a name every such payment would look like the same place. Pay needs none.
  if (r.kind === 'payment') return nameless(r.name, title, text) && r.name !== 'Nomina' && !/traspaso|cuenta naranja/i.test(`${title} ${text}`) ? { kind: 'unread' } : r
  return { kind: r.kind === 'unclear' ? 'unread' : 'ignore' }
}

const nameless = (name: string, title: string, text: string): boolean =>
  /^(Bizum|Transferencia|Recibo|Nomina)$/.test(name) || name === title.trim() || name === text.trim()
