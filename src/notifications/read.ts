import { parseTypedAmount } from '../lib/money'
import { fold } from '../lib/text'

/** What one of the bank's phone notifications says. `cents` is signed: money out is negative. */
export type Reading =
  | { kind: 'payment'; cents: number; name: string; description: string }
  /** A payment that was refused, or a request to approve one: no money moved. */
  | { kind: 'no-money' }
  /** Nothing about an amount in euros. */
  | { kind: 'other' }
  /** It names an amount, but not clearly enough to count it. `cents` is the amount when there is exactly one. */
  | { kind: 'unclear'; cents: number | null }

const AMOUNT = /(?:(?:€|\bEUR)\s?(\d[\d.]*(?:,\d{1,2})?|\d+\.\d{2})(?![\d.,]*\d)|(\d[\d.]*,\d{1,2}|\d+\.\d{2}|\d[\d.]*)\s?(?:€|EUR\b|euros?\b))/gi
/** The bank also writes "por importe de 41.70", with no word for euros. After "importe" a number is the amount. */
const SUM = /\bimporte(?: total)?(?: de)?:? (\d[\d.,]*\d|\d)(?![\d.,]*\d)(?!\s?(?:[$£%]|USD|GBP|CHF|d[oó]lar|libra))/gi
/** Any other number with cents, when it is not a date or a time: worth asking about, too little to count. */
const LOOSE = /(?<!\b(?:el|del|d[ií]a|las|desde|hasta)\s)(?<![\d.,/:])\d[\d.,]*[.,]\d{2}(?![\d%/:]|[.,]\d)/i
/** What is left in the account is not what was paid. */
const BALANCE = /(?:saldo|disponible|te quedan?)[^€\d]*\d[\d.,]*\s?(?:€|EUR\b|euros?\b)/gi

const REFUSED = /\b(denegad[oa]|rechazad[oa]|cancelad[oa]|anulad[oa]|fallid[oa]|no autorizad[oa]|no realizad[oa]|no (?:se )?(?:ha|hemos) (?:podido|sido))\b/
const ASKS = /\b(confirma|autoriza|valida|aprueba|firma|codigo|clave|pendiente|solicita|solicitud|te pide)\b/
const SELLS = /\b(consigue|gana|ahorra|oferta|promocion|regalo|descuento|hasta|desde solo|por solo|limite|prestamo|financia|aplaza)\b/
const CHARGED = /\brecibido (?:un|el|tu) (?:nuevo )?(?:cargo|recibo|adeudo)\b/
const IN = /\b(recibid[oa]|recibiste|recibes|te han? (?:enviado|hecho|ingresado|devuelto|transferido)|ingreso|ingresad[oa]|abono|abonad[oa]|nomina|devolucion|reembolso)\b/
/** Announced, not yet charged. Counting it now would count it twice. */
const LATER = /\b(?:se (?:te )?cargara|sera (?:cargado|adeudado)|(?:te )?cargaremos|va a ser cargado|proxim[oa] (?:recibo|cargo|adeudo))\b/
/** A bill sent back: nobody can tell from the words alone whether the money had already gone. */
const BOUNCED = /\b(?:recibo|adeudo|cargo)\b.*\bdevuelt[oa]\b/
const OUT = /\b(compra|pago|pagado|has pagado|cargo|cargad[oa]|recibo|adeudo|domiciliacion|enviad[oa]|emitid[oa]|has hecho|has realizado|retirada|reintegro|has retirado|has sacado|has gastado|has transferido)\b/

/** "12", "12,5", "12.34" and "1.234,56" as cents, digits only. */
export function centsOf(text: string): number | null {
  const one = /^\d{1,3}(?:,\d{3})+\.\d{2}$/.test(text) ? text.replaceAll(',', '') : text
  const plain = /^\d+\.\d{2}$/.test(one) ? one.replace('.', ',') : one
  try { return Math.abs(parseTypedAmount(plain)) } catch { return null }
}

const END = '(?=\\s+(?:con|por|el|a las|mediante|desde|usando|de|del|ha|se)\\s|\\s+\\d+[.,]\\d|[.;,:!]\\s|[.;,:!]?\\s*$)'
const AT = new RegExp(`(?:^|\\s)[Ee][Nn]\\s+(?!(?:tu|la|el|su|una?)\\s)(.+?)${END}`)
const WITH = new RegExp(`(?:^|\\s)(?:a|de|para)\\s+(?=[\\p{Lu}])(.+?)${END}`, 'u')

/**
 * Reads one notification. The bank publishes no list of the sentences it sends, so this goes by the words that decide the
 * matter and counts only what is plain: one amount, and a word that says which way the money went. Anything else with an
 * amount comes back 'unclear' and is put to the owner, never guessed at.
 */
export function readNotice(title: string, text: string): Reading {
  // 1,234.56 becomes 1234.56, or only the 234.56 would be seen.
  const whole = `${title}. ${text}`.replace(/\s+/g, ' ').replace(/(?<![\d.,])\d{1,3}(?:,\d{3})+(?=\.\d{2}(?!\d))/g, (m) => m.replaceAll(',', ''))
  // "Cuenta Nómina" is the bank's name for an account, not a salary.
  const said = fold(whole).toLowerCase().replace(/\bcuenta nomina\b/g, 'cuenta')
  const plain = whole.replace(BALANCE, ' ')
  const euros = [...plain.matchAll(AMOUNT)].map((m) => centsOf(m[1] ?? m[2] ?? ''))
  const amounts = euros.length > 0 ? euros : [...plain.matchAll(SUM)].map((m) => centsOf(m[1] ?? ''))
  // A message about money moving is never dropped without a word just because its amount is written in a new way.
  if (amounts.length === 0) return LOOSE.test(plain) && (IN.test(said) || OUT.test(said)) && !REFUSED.test(said) && !ASKS.test(said) && !LATER.test(said) && !SELLS.test(said) ? { kind: 'unclear', cents: null } : { kind: 'other' }
  if (REFUSED.test(said) || ASKS.test(said) || LATER.test(said)) return { kind: 'no-money' }
  const distinct = [...new Set(amounts)]
  const cents = distinct.length === 1 ? distinct[0] ?? null : null
  if (cents === null || cents === 0 || SELLS.test(said) || (BOUNCED.test(said) && !/\bte han? devuelto\b/.test(said))) return { kind: 'unclear', cents: cents === 0 ? null : cents }
  const way = CHARGED.test(said) ? -1 : IN.test(said) ? 1 : OUT.test(said) ? -1 : 0
  if (way === 0) return { kind: 'unclear', cents }
  return { kind: 'payment', cents: way * cents, ...nameOf(title, text) }
}

/** Who it was with, and a line written the way the bank's own statement writes it, so the owner's category rules fit it. */
export function nameOf(title: string, text: string): { name: string; description: string } {
  // "cuenta terminada en 1234" is not a place.
  const body = text.replace(/\s+/g, ' ').replace(/\b(?:terminad|acabad)[oa]s? en \S+/gi, ' ').replace(AMOUNT, ' ').replace(/\s+/g, ' ').trim()
  const shop = AT.exec(body)?.[1]?.trim() ?? AT.exec(title)?.[1]?.trim()
  if (shop) return { name: shop, description: `Compra EN ${shop}` }
  const who = (/^(.+?) te ha /.exec(body)?.[1]?.trim() ?? WITH.exec(body)?.[1]?.trim())?.replace(/(\b\p{Lu}\.\p{Lu})$/u, '$1.') // S.A. keeps its last dot
  const way = /\b(bizum|transferencia|recibo|nomina)\b/.exec(fold(`${title} ${text}`).toLowerCase())?.[1]
  const lead = way === undefined ? '' : way.charAt(0).toUpperCase() + way.slice(1)
  const name = [lead, who].filter(Boolean).join(' ') || title.trim() || body
  return { name, description: name }
}
