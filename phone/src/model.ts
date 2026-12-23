/** Everything the app remembers. One plain object, saved whole on the phone. Money is whole cents; money out is negative. */
export type Is = 'spend' | 'income' | 'back' | 'own' | 'ask'
export interface Payment {
  id: string
  /** The phone's own day and time, 'YYYY-MM-DDTHH:MM'. */
  at: string
  cents: number
  name: string
  /** Who it was with, as a key: every payment to the same place has the same one. */
  key: string
  cat: string | null
  /**
   * spend: money gone. income: money earned. back: money returned or paid back. own: moved between the owner's own accounts.
   * ask: money came in and the owner has not said what it was, so it is not counted anywhere.
   */
  is: Is
  src: 'notice' | 'cash' | 'old'
  /** How sure the app was of the category it chose, in percent. Absent once the owner has said. */
  sure?: number
  /** Income only: the month it is for, when that is not the month it arrived in. */
  month?: string
  /** What the bank's notification said, so that it can be read again. */
  raw?: [string, string]
}
export interface Category { id: string; name: string; color: Color; budget: number | null; fixed: boolean }
export type Color = 'leaf' | 'clay' | 'cobalt' | 'yolk' | 'plum' | 'slate' | 'rose' | 'teal'
export interface Unread { id: string; at: string; title: string; text: string }
/** A sentence the owner explained once: a pattern with the amount and the name left open. way 0 means: not a payment. */
export interface Taught { re: string; way: -1 | 0 | 1; said: string }
export interface State {
  v: 1
  set: boolean
  goal: { wd: number; we: number }
  saved: { cents: number; month: string } | null
  target: { name: string; cents: number } | null
  cats: Category[]
  pays: Payment[]
  unread: Unread[]
  taught: Taught[]
  /** What the owner said about a place, by key. */
  places: Record<string, { cat?: string; is?: Is }>
  subs: Record<string, 'yes' | 'no'>
  /** The stretches of days the app knows about. `to` null is still running. Days outside them are unknown, not free. `old` is the web app's. */
  cover: { from: string; to: string | null; old?: true }[]
  /** The newest notification already dealt with. */
  last: number
  /** Guesses made and guesses that were right, by Monday of the week. */
  score: Record<string, [number, number]>
  hide: boolean
  tell: boolean
  told: string[]
  pass: string | null
  backedUp: string | null
}

export const CATS: Category[] = [
  { id: 'food', name: 'Groceries', color: 'leaf', budget: null, fixed: false },
  { id: 'out', name: 'Eating out', color: 'clay', budget: null, fixed: false },
  { id: 'go', name: 'Transport', color: 'cobalt', budget: null, fixed: false },
  { id: 'shop', name: 'Shopping', color: 'yolk', budget: null, fixed: false },
  { id: 'fun', name: 'Fun', color: 'plum', budget: null, fixed: false },
  { id: 'health', name: 'Health', color: 'rose', budget: null, fixed: false },
  { id: 'home', name: 'Home and bills', color: 'slate', budget: null, fixed: true },
  { id: 'other', name: 'Something else', color: 'teal', budget: null, fixed: false },
]

export const empty = (): State => ({
  v: 1, set: false, goal: { wd: 2500, we: 4500 }, saved: null, target: null, cats: CATS.map((c) => ({ ...c })), pays: [], unread: [], taught: [],
  places: {}, subs: {}, cover: [], last: 0, score: {}, hide: false, tell: true, told: [], pass: null, backedUp: null,
})

export const day = (p: { at: string }): string => p.at.slice(0, 10)
export const hour = (p: { at: string }): number => Number(p.at.slice(11, 13))
/** Oldest first. */
export const sorted = (l: Payment[]): Payment[] => [...l].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.id < b.id ? -1 : 1))
