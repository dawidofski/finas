import { classify, train, type Model } from '../../src/learning/bayes'
import { canonicaliseMerchant } from '../../src/learning/canonicalise'
import { fold } from '../../src/lib/text'
import type { State } from './model'

/** Who a payment was with, as a key: the bank's opening words, the town, reference numbers, capitals and accents left out. */
export function keyOf(description: string): string {
  const name = canonicaliseMerchant(description) || description
  const kept = fold(name).toUpperCase().split(/[^\p{L}\p{N}&]+/u).filter((w) => w !== '' && !/\d/.test(w))
  return (kept.length > 0 ? kept : [fold(name).toUpperCase().trim()]).join(' ')
}

/** Names seen all over Spain. Only a first guess: one tap by the owner outranks it for good. */
const KNOWN: ReadonlyArray<[cat: string, words: RegExp]> = [
  ['food', /\b(MERCADONA|LIDL|ALDI|CARREFOUR|DIA|CONSUM|ALCAMPO|EROSKI|HIPERCOR|AHORRAMAS|BONPREU|CAPRABO|CONDIS|SUPERMERCADOS?|SUPERCOR|SUPER|MERCADO|FRUTERIA|CARNICERIA|PESCADERIA|PANADERIA|HORNO|COVIRAN|FROIZ|GADIS|MASYMAS)\b/],
  ['out', /\b(GLOVO|JUST ?EAT|UBER ?EATS|DELIVEROO|MCDONALDS?|BURGER|KFC|STARBUCKS|TELEPIZZA|DOMINOS|VIPS|CAFE|CAFETERIA|BAR|RESTAURANTE|PIZZERIA|TABERNA|CERVECERIA|HELADERIA|KEBAB|SUSHI|MONTADITOS|GOIKO)\b/],
  ['go', /\b(UBER|CABIFY|BOLT|FREENOW|TAXI|METRO|EMT|TMB|RENFE|CERCANIAS|ALSA|OUIGO|IRYO|REPSOL|CEPSA|BP|GALP|SHELL|PARKING|GASOLINERA|BICIMAD|VUELING|IBERIA|RYANAIR)\b/],
  ['fun', /\b(NETFLIX|SPOTIFY|HBO|DISNEY|PLAYSTATION|STEAM|NINTENDO|CINE|CINES|CINESA|YELMO|TEATRO|MUSEO|DAZN|FILMIN|AUDIBLE|TWITCH|TICKETMASTER)\b/],
  ['health', /\b(FARMACIA|DENTAL|DENTISTA|CLINICA|OPTICA|HOSPITAL|FISIOTERAPIA|GIMNASIO|BASIC ?FIT|GYM)\b/],
  ['home', /\b(RECIBO|ALQUILER|IBERDROLA|ENDESA|NATURGY|CANAL DE ISABEL|AGUAS|MOVISTAR|VODAFONE|ORANGE|YOIGO|DIGI|LOWI|PEPEPHONE|SEGUROS?|MAPFRE|COMUNIDAD)\b/],
  ['shop', /\b(AMAZON|ZARA|PRIMARK|IKEA|DECATHLON|FNAC|MEDIAMARKT|ALIEXPRESS|SHEIN|TEMU|HM|MANGO|PULL|BERSHKA|LEROY|CORTE INGLES|ZALANDO|BAZAR|LIBRERIA|ZAPATERIA)\b/],
]
/** Names that are a subscription more often than not, so the first payment is already worth a question. */
export const SUBSCRIPTION = /\b(NETFLIX|SPOTIFY|HBO|DISNEY|DAZN|FILMIN|PRIME|ICLOUD|GOOGLE ONE|YOUTUBE|CHATGPT|OPENAI|ANTHROPIC|CLAUDE|ADOBE|MICROSOFT|DROPBOX|AUDIBLE|PATREON|GIMNASIO|BASIC ?FIT|GYM)\b/

const bare = (key: string): string[] => key.split(' ').filter((w) => w.length > 1)

export const modelOf = (s: State): Model =>
  train(s.pays.flatMap((p) => (p.is === 'spend' && p.cat !== null && p.sure === undefined ? [{ tokens: bare(p.key), categoryId: p.cat }] : [])))

/** Where different things are bought: what it was most often, by the owner's own answers. Always a question, and none after a single answer. */
function usualAt(s: State, key: string, has: (id: string | undefined) => id is string): { cat: string; sure: number } | null {
  const by = new Map<string, number>()
  for (const p of s.pays) if (p.key === key && p.is === 'spend' && p.cat !== null && p.sure === undefined && has(p.cat)) by.set(p.cat, (by.get(p.cat) ?? 0) + 1)
  const all = [...by.values()].reduce((a, b) => a + b, 0), top = [...by].sort((a, b) => b[1] - a[1])[0]
  return top && all > 1 ? { cat: top[0], sure: Math.min(95, Math.round((top[1] / all) * 100)) } : null
}

/** The category a new payment most likely has. `sure` is absent when the owner said it. Null: ask. */
export function guess(s: State, key: string, description: string, model: Model = modelOf(s)): { cat: string; sure?: number } | null {
  const has = (id: string | undefined): id is string => id !== undefined && s.cats.some((c) => c.id === id)
  const told = s.places[key]?.cat
  if (has(told)) return { cat: told }
  const mixed = s.places[key]?.mixed === true
  if (mixed) { const most = usualAt(s, key, has); if (most) return most }
  const said = fold(`${key} ${description}`).toUpperCase()
  const known = KNOWN.find(([cat, re]) => re.test(said) && has(cat))
  if (known) return { cat: known[0], sure: mixed ? 50 : 80 }
  if (mixed) return null
  const learned = classify(bare(key), model)
  return learned && has(learned.categoryId) ? { cat: learned.categoryId, sure: learned.confidence } : null
}
