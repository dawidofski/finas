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
  /** The owner chose the category of this very payment, so no answer about another one changes it. */
  said?: true
  /** Income only: the month it is for, when that is not the month it arrived in. */
  month?: string
  /** What the notification said, so that it can be read again. */
  raw?: [string, string]
  /** Who told of it, when that was not ING. */
  from?: 'wallet'
  /** Money back only: the purchase it gives back, when the web app had them linked. */
  of?: string
  /** The owner's own words about it, both optional. */
  plan?: 'planned' | 'impulse'
  worth?: Worth
  /** Income only: where it came from, when that differs from what is usual for its payer. */
  label?: string
  /** `own` only: it went to Trading 212 or came from there, not to another cash account. */
  stocks?: true
  /** The same payment as the other app told it. It is counted once; this is kept so the owner can say they were two. */
  twin?: Payment
  /** The owner said this is not the same as another payment, so it is never joined to one again. */
  alone?: true
}
export type Worth = 'yes' | 'no' | 'skip'
export type Per = 'day' | 'week' | 'month' | 'year'
/** `per` is what the budget is for; a month when it is absent. */
export interface Category { id: string; name: string; color: Color; budget: number | null; per?: Per; fixed: boolean }
export type Color = 'leaf' | 'clay' | 'cobalt' | 'yolk' | 'plum' | 'slate' | 'rose' | 'teal'
export const COLORS: Color[] = ['leaf', 'clay', 'cobalt', 'yolk', 'plum', 'slate', 'rose', 'teal']
export interface Unread { id: string; at: string; title: string; text: string; from?: 'wallet'; /** Android kept the words from the app. */ hidden?: true }
/** A sentence the owner explained once: a pattern with the amount and the name left open. way 0 means: not a payment. */
export interface Taught { re: string; way: -1 | 0 | 1; said: string; /** Who it is with, when the pattern is for one sender only or the sentence names nobody. */ name?: string }
/** An account as the owner names it. `main` is the one whose payments this app reads. `counts`: it is part of the savings. */
export interface Account { id: string; name: string; counts: boolean; main?: true }
/** What was in an account at the end of a day, or, with `at`, at that time of it. `bank`: the bank printed it; else the owner typed it. */
export interface Balance { acc: string; date: string; cents: number; bank?: true; at?: string }
/** Money into or out of Trading 212. `as` null: the owner has to say what it was. */
export interface Move { id: string; on: string; cents: number; currency: string; as: 1 | null }
/** What Trading 212 told: every movement of money, the total of each day it was asked, and when it last answered. Never the key, and no single stock. */
export interface Stocks { currency: string; moves: Move[]; values: { at: string; cents: number }[]; fetched: string }
export type Every = 'week' | 'month' | 'quarter' | 'year'
export interface State {
  v: 1
  set: boolean
  goal: { wd: number; we: number }
  /** The daily goal is worked out from the budgets whenever they say enough. */
  follow: boolean
  /** How much a weekend day may cost for each euro of a weekday. Null: as the goal stands. */
  tilt: number | null
  saved: { cents: number; month: string } | null
  target: { name: string; cents: number } | null
  cats: Category[]
  pays: Payment[]
  unread: Unread[]
  taught: Taught[]
  /** What the owner said about a place, by key. */
  places: Record<string, { cat?: string; /** Different things are bought there, so every payment is filed by itself. Never beside `cat`. */ mixed?: true; is?: Is; /** Money to or from Trading 212, or said not to be. */ stocks?: boolean }>
  /** Places paid again and again. How often is the owner's word; 'yes' leaves that to be worked out from the dates. */
  subs: Record<string, 'yes' | 'no' | Every>
  /** The stretches of days the app knows about. `to` null is still running. Days outside them are unknown, not free. `old` is the web app's. */
  cover: { from: string; to: string | null; old?: true }[]
  /** The newest notification already dealt with. */
  last: number
  /** Which correction of the reader the messages already dealt with were last held against. */
  reader?: number
  /** The last stretch without a listener that was taken out of the known days. */
  gap?: string
  /** Guesses made and guesses that were right, by Monday of the week. */
  score: Record<string, [number, number]>
  /** Read Google Wallet's notifications as well as ING's. */
  wallet: boolean
  /** A week after a payment above this that was not a fixed cost, ask whether it was worth it. Null: never ask. */
  worthOver: number | null
  accounts: Account[]
  balances: Balance[]
  /** Where income comes from, by payer: 'salary', 'other' or 'project:' and a nickname. */
  labels: Record<string, string>
  stocks: Stocks | null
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
  v: 1, set: false, goal: { wd: 2500, we: 4500 }, follow: true, tilt: null, saved: null, target: null, cats: CATS.map((c) => ({ ...c })), pays: [], unread: [], taught: [],
  places: {}, subs: {}, cover: [], last: 0, score: {}, wallet: false, worthOver: null, accounts: [], balances: [], labels: {}, stocks: null, hide: false, tell: true, told: [], pass: null, backedUp: null,
})

export const recurs = (s: State, key: string): boolean => (s.subs[key] ?? 'no') !== 'no'
export const day = (p: { at: string }): string => p.at.slice(0, 10)
export const hour = (p: { at: string }): number => Number(p.at.slice(11, 13))
/** Oldest first. */
export const sorted = (l: Payment[]): Payment[] => [...l].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.id < b.id ? -1 : 1))
