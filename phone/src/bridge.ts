import { empty, type State } from './model'
import type { Notice, Tell } from './work'

/** What the Android side offers the page. Every call is on this phone; there is no other side to talk to. */
export interface Phone {
  load(): string
  rev(): number
  /** Writes the state if nobody wrote since `rev`. The new number, or -1 when someone did. */
  save(json: string, rev: number): number
  notices(after: number): string
  actions(): string
  /** Whether Google Wallet's notifications are kept as well. */
  wallet(on: boolean): void
  widget(json: string): void
  /** The totals for other apps on this phone, who asked for them, and who may have them. */
  share(json: string): void
  apps(): string
  allow(id: string, on: boolean): void
  /** The single payments, for the apps with the second switch on. */
  detail(json: string): void
  allowPays(id: string, on: boolean): void
  /** Savings and income, for the apps with the third switch on. */
  wealth(json: string): void
  allowWealth(id: string, on: boolean): void
  /** Trading 212: is there a key, what did it bring in, and give or forget it. A key goes in and never comes back. */
  stocks(): string
  stocksGot(): string
  stocksTaken(n: number): void
  stocksConnect(key: string, secret: string): void
  stocksForget(): void
  /** Reads the whole history again: what was here has been replaced by a backup. */
  stocksWhole(): void
  tell(json: string): void
  untell(id: string): void
  status(): string
  ask(what: string): void
  saveFile(name: string, text: string): void
  /** Overwrites the backup file chosen before. False when there is none or it is gone. */
  overwrite(text: string): boolean
  openFile(): void
  done(): void
}
export interface Status { access: boolean; bank: boolean; wallet: boolean; version: string; tell: boolean; widget: boolean; now: string; /** Allowed, but Android has stopped the listener and it did not come back. */ deaf?: boolean; /** The last time it did come back: when it had last listened, and the day it did again. */ gap?: { from: string; to: string } }
export interface Link { state: 'none' | 'on' | 'again'; why: string; ok: string | null }
/** Another app that asked for the totals. */
export interface Asker { id: string; name: string; on: boolean; /** Single payments as well. */ pays: boolean; /** Savings and income as well. */ wealth?: boolean }
declare global { interface Window { Phone?: Phone; onPhone?: (what: string, data?: string) => void } }

/** In a browser, for working on the screens: the same calls, kept in this tab only. */
function pretend(): Phone {
  let rev = 0, kept = ''
  const w = window as unknown as { pretend?: { notices?: Notice[]; status?: Partial<Status>; told?: Tell[]; widget?: unknown; file?: string; share?: unknown; detail?: unknown; wealth?: unknown; apps?: Asker[]; link?: Link; got?: unknown[] } }
  w.pretend ??= {}
  const p = w.pretend
  const pad = (x: number): string => String(x).padStart(2, '0')
  const d = new Date()
  const now = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
  return {
    load: () => kept, rev: () => rev, save: (j, r) => { if (r !== rev) return -1; kept = j; return ++rev },
    notices: (after) => JSON.stringify((p.notices ?? []).filter((n) => n.n > after)), actions: () => '[]',
    wallet: () => {}, widget: (j) => { p.widget = JSON.parse(j) }, share: (j) => { p.share = JSON.parse(j) }, apps: () => JSON.stringify(p.apps ?? []), allow: (id, on) => { p.apps = (p.apps ?? []).map((a) => (a.id === id ? { ...a, on, pays: on && a.pays, wealth: on && !!a.wealth } : a)) }, detail: (j) => { p.detail = JSON.parse(j) }, wealth: (j) => { p.wealth = JSON.parse(j) }, allowWealth: (id, wealth) => { p.apps = (p.apps ?? []).map((a) => (a.id === id ? { ...a, wealth: a.on && wealth } : a)) }, allowPays: (id, pays) => { p.apps = (p.apps ?? []).map((a) => (a.id === id ? { ...a, pays: a.on && pays } : a)) }, tell: (j) => { (p.told ??= []).push(JSON.parse(j) as Tell) }, untell: () => {},
    stocks: () => JSON.stringify(p.link ?? { state: 'none', why: '', ok: null }), stocksGot: () => JSON.stringify(p.got ?? []), stocksTaken: () => { p.got = [] },
    stocksConnect: () => { p.link = { state: 'on', why: '', ok: null }; setTimeout(() => window.onPhone?.('stocks', 'ok'), 300) }, stocksWhole: () => {}, stocksForget: () => { p.link = { state: 'none', why: '', ok: null } },
    status: () => JSON.stringify({ access: true, bank: true, wallet: true, version: '1.0', tell: true, widget: false, now, ...p.status }), ask: () => {},
    saveFile: (_, text) => { p.file = text }, overwrite: () => false, openFile: () => { if (p.file) window.onPhone?.('file', p.file) }, done: () => {},
  }
}
export const phone: Phone = window.Phone ?? pretend()
export const status = (): Status => JSON.parse(phone.status()) as Status
export const link = (): Link => JSON.parse(phone.stocks()) as Link
export const askers = (): Asker[] => JSON.parse(phone.apps()) as Asker[]

let rev = -1
let state: State = empty()
/** The state as it is on the phone now. The notification reader may have written it since this page last looked. */
export function current(): State {
  const r = phone.rev()
  if (r !== rev) {
    const json = phone.load()
    state = json === '' ? empty() : { ...empty(), ...(JSON.parse(json) as State) }
    rev = r
  }
  return state
}
/** The one way anything changes: work out the new state from the newest one, and start again if someone else wrote in between. */
export function change(f: (s: State) => State): State {
  for (let i = 0; i < 20; i++) {
    const before = current(), after = f(before)
    if (after === before) return before
    const r = phone.save(JSON.stringify(after), rev)
    if (r >= 0) { rev = r; state = after; return after }
    rev = -1
  }
  throw new Error('Could not save.')
}
