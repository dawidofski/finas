import { addDays } from '../../src/lib/dates'
import { isDaily, known, monday, spentByDay, weekend } from './figures'
import { day, hour, type Payment, type State } from './model'

export interface Rule {
  id: string
  /** "If you <when>, then <then>." */
  when: string
  then: string
  yes: { label: string; values: number[] }
  no: { label: string; values: number[] }
  /** Average of the days with it minus the days without. */
  diff: number
  unit: 'days' | 'weeks'
  strength: 'strong' | 'early'
}

/** Enough of both kinds to compare at all. */
const EACH = 4, TOTAL = 10
const SHUFFLES = 4000
const mean = (l: number[]): number => l.reduce((a, b) => a + b, 0) / l.length

/** How often a random split of the same days differs at least this much: the chance that there is nothing in it. Same input, same answer. */
export function chance(a: number[], b: number[]): number {
  const all = [...a, ...b], total = all.reduce((x, y) => x + y, 0)
  const seen = Math.abs(mean(a) - mean(b)) - 1e-9
  let seed = 20261223, hits = 0
  for (let k = 0; k < SHUFFLES; k++) {
    let part = 0
    for (let i = 0; i < a.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      const j = i + Math.floor((seed / 4294967296) * (all.length - i))
      const t = all[i] as number; all[i] = all[j] as number; all[j] = t
      part += all[i] as number
    }
    if (Math.abs(part / a.length - (total - part) / b.length) >= seen) hits++
  }
  return (hits + 1) / (SHUFFLES + 1)
}

interface Question { id: string; when: string; yes: string; no: string; unit: Rule['unit']; what: (more: boolean) => string; pairs: [boolean, number][] }

/** The questions asked of the owner's days. Every one is asked every time, so that finding one by luck can be allowed for. */
export function questions(s: State, today: string): Question[] {
  const spent = spentByDay(s)
  const by = new Map<string, Payment[]>()
  for (const p of s.pays) if (isDaily(s, p)) by.set(day(p), [...(by.get(day(p)) ?? []), p])
  const from = s.cover.reduce<string | null>((m, c) => (m === null || c.from < m ? c.from : m), null)
  if (from === null) return []
  const days: string[] = []
  for (let d = from; d < today; d = addDays(d, 1)) if (known(s, d)) days.push(d)
  const cost = (d: string): number => spent.get(d) ?? 0
  const has = (d: string, cat: string, lo = 0, hi = 24): boolean => (by.get(d) ?? []).some((p) => p.cat === cat && hour(p) >= lo && hour(p) < hi)
  const costOf = (d: string, cat: string): number => (by.get(d) ?? []).reduce((n, p) => n - (p.cat === cat ? p.cents : 0), 0)
  const dow = (d: string): number => (new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7
  const weeks = [...new Set(days.map(monday))].filter((m) => known(s, m) && addDays(m, 6) < today && known(s, addDays(m, 6)))
  const inWeek = (m: string): string[] => Array.from({ length: 7 }, (_, i) => addDays(m, i))
  const work = days.filter((d) => !weekend(d))
  const pays = s.pays.filter((p) => p.is === 'income').map(day)
  const more = (what: string) => (up: boolean) => `${what} ${up ? 'more' : 'less'}`
  const out: Question[] = [
    { id: 'friday', when: 'you go out on Friday night', yes: 'After a Friday out', no: 'After a Friday in', unit: 'days', what: more('Saturday costs {€}'),
      pairs: days.filter((d) => dow(d) === 5 && known(s, addDays(d, -1))).map((d) => [has(addDays(d, -1), 'out', 19) || has(addDays(d, -1), 'fun', 19), cost(d)]) },
    { id: 'sunday-shop', when: 'you buy groceries on Sunday', yes: 'Eating out, shop done', no: 'Eating out, no shop', unit: 'weeks', what: more('eating out that week costs {€}'),
      pairs: weeks.filter((m) => known(s, addDays(m, -1))).map((m) => [has(addDays(m, -1), 'food'), inWeek(m).reduce((n, d) => n + costOf(d, 'out'), 0)]) },
    { id: 'morning', when: 'you pay for something before ten', yes: 'Paid before ten', no: 'Nothing before ten', unit: 'days', what: more('the rest of a weekday costs {€}'),
      pairs: work.map((d) => { const l = by.get(d) ?? []; return [l.some((p) => hour(p) < 10), l.reduce((n, p) => n - (hour(p) >= 10 ? p.cents : 0), 0)] }) },
    { id: 'lunch', when: 'you eat out at lunch', yes: 'Lunch out', no: 'Lunch in', unit: 'days', what: more('the evening of a weekday costs {€}'),
      pairs: work.map((d) => [has(d, 'out', 12, 17), (by.get(d) ?? []).reduce((n, p) => n - (hour(p) >= 17 ? p.cents : 0), 0)]) },
    { id: 'after-nothing', when: 'you spend nothing one day', yes: 'After a free day', no: 'After other days', unit: 'days', what: more('the next weekday costs {€}'),
      pairs: work.filter((d) => known(s, addDays(d, -1))).map((d) => [cost(addDays(d, -1)) === 0, cost(d)]) },
    { id: 'after-over', when: 'you go over your goal', yes: 'After a day over', no: 'After a day under', unit: 'days', what: more('the next weekday costs {€}'),
      pairs: work.filter((d) => known(s, addDays(d, -1))).map((d) => [cost(addDays(d, -1)) > (weekend(addDays(d, -1)) ? s.goal.we : s.goal.wd), cost(d)]) },
    { id: 'payday', when: 'money has just come in', yes: 'Week after income', no: 'Other weeks', unit: 'days', what: more('a weekday costs {€}'),
      pairs: pays.length < 2 ? [] : work.map((d) => [pays.some((p) => p <= d && d <= addDays(p, 6)), cost(d)]) },
    { id: 'transport', when: 'you pay for transport', yes: 'With transport', no: 'Without', unit: 'days', what: more('the rest of a weekday costs {€}'),
      pairs: work.map((d) => [has(d, 'go'), cost(d) - costOf(d, 'go')]) },
    { id: 'small-shops', when: 'you buy groceries three times or more in a week', yes: 'Three or more', no: 'Fewer', unit: 'weeks', what: more('eating out that week costs {€}'),
      pairs: weeks.map((m) => [inWeek(m).filter((d) => has(d, 'food')).length >= 3, inWeek(m).reduce((n, d) => n + costOf(d, 'out'), 0)]) },
    { id: 'free-days', when: 'a week has two days without spending', yes: 'Two or more free days', no: 'Fewer', unit: 'weeks', what: more('its other days cost {€}'),
      pairs: weeks.map((m) => { const l = inWeek(m), free = l.filter((d) => cost(d) === 0).length; return [free >= 2, free === 7 ? 0 : Math.round(l.reduce((n, d) => n + cost(d), 0) / (7 - free))] }) },
  ]
  return out
}

/** The questions with an answer. 'strong' allows for the number of questions asked; 'early' looks like something but may be luck. */
export function patterns(s: State, today: string): Rule[] {
  const asked = questions(s, today).map((q) => {
    const yes = q.pairs.filter(([w]) => w).map(([, v]) => v), no = q.pairs.filter(([w]) => !w).map(([, v]) => v)
    return { q, yes, no, p: yes.length >= EACH && no.length >= EACH && yes.length + no.length >= TOTAL ? chance(yes, no) : null }
  })
  const tested = asked.filter((a) => a.p !== null).sort((a, b) => (a.p as number) - (b.p as number))
  let strong = 0
  tested.forEach((a, i) => { if ((a.p as number) <= (0.1 * (i + 1)) / tested.length) strong = i + 1 })
  return tested.flatMap(({ q, yes, no, p }, i): Rule[] => {
    const diff = Math.round(mean(yes) - mean(no))
    if (Math.abs(diff) < 200 || (i >= strong && (p as number) > 0.1)) return []
    return [{ id: q.id, when: q.when, then: q.what(diff > 0), yes: { label: q.yes, values: yes }, no: { label: q.no, values: no }, diff, unit: q.unit, strength: i < strong ? 'strong' : 'early' }]
  })
}
