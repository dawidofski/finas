import { useEffect, useRef, useState, type ReactNode } from 'react'
import { db } from '../../db/db'
import { CORRECTIONS_NEEDED, categoryMemory } from '../../learning/memory'
import { regretClusters, type RegretCluster } from '../../learning/regret'
import { SMALL_PURCHASE_CEILING_CENTS, smallPurchases } from '../../analytics/habits'
import { monthSeries } from '../../analytics/series'
import { BATTERY, isMet, type BatteryData, type Gate, type RelationshipId } from '../../battery/battery'
import { FDR_BP, type Corrected } from '../../battery/correction'
import { contingencyBracket, correct, enteredBrackets, readBattery, savingsBracket, windowOf } from '../../battery/run'
import type { ContingencyOutcome, ContingencyResult } from '../../battery/contingency'
import {
  findingFor, formatEffect,
  type Bracket, type CorrectionVerdict, type Finding, type Observation, type SmallPurchasesContext,
} from '../../battery/finding'
import { epochMsToIso, formatMonthTitle, formatSpanishDate } from '../../lib/dates'
import { divRound, formatBp, formatEur } from '../../lib/money'
import './insights.css'

/**
 * When a group of purchases is shown as a finding. regretClusters deliberately returns a group even when it is one
 * regretted purchase out of one and leaves the judgement to this screen; this is that judgement.
 *
 * A finding needs at least 2 purchases marked not worth it AND at least 3 answered in the group. One of one, one of
 * two and one of three are each a single purchase, and a "pattern" drawn from a single purchase is false confidence
 * (spec A2). Two of two is held back too: with so few answers the group says as much about the group's size as about
 * the owner. Below the bar the screen says what is missing instead of showing the figure.
 */
export const MIN_REGRETTED = 2
export const MIN_ANSWERED = 3

export const isFinding = (c: RegretCluster): boolean => c.regretted >= MIN_REGRETTED && c.total >= MIN_ANSWERED

const DIMENSION: Record<RegretCluster['by'], string> = {
  reason: 'Reason for buying', merchant: 'Merchant', category: 'Category', mood: 'Mood', weekday: 'Day of the week',
}

const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`)
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

interface Taught { merchantId: string; merchant: string; category: string; corrections: number; lastAt: number }

async function loadTaught(): Promise<Taught[]> {
  // The merchants are read once and handed to the memory, which would otherwise read the table itself.
  const merchants = await db.merchants.toArray()
  const [memory, categories] = await Promise.all([categoryMemory(merchants), db.categories.toArray()])
  const merchantName = new Map(merchants.map((m) => [m.id, m.canonicalName]))
  const categoryName = new Map(categories.map((c) => [c.id, c.name]))
  return [...memory].map(([merchantId, m]) => ({
    merchantId,
    merchant: merchantName.get(merchantId) ?? 'Removed merchant',
    category: categoryName.get(m.categoryId) ?? 'Removed category',
    corrections: m.corrections,
    lastAt: m.lastAt,
  })).sort((a, b) => b.corrections - a.corrections || a.merchant.localeCompare(b.merchant))
}

// ===========================================================================
// THE BATTERY (design §12), the third region of this screen.
//
// Ten declared relationships, each read through the analytics cache exactly as every other figure on this screen is:
// the four result modules call `cached` themselves, so nothing here reads the transactions table and nothing here
// reads a clock. This screen is also the battery's only consumer today (§7.2: the battery feeds nothing else), but
// that is a fact about the tree as it stands and NOT an enforced rule: src/sourceRules.test.ts forbids one direction
// only, src/learning/ importing from src/battery/, so any other module may import the battery freely and nothing
// would fail if one did.
//
// THE FOUR THINGS A RELATIONSHIP CAN SAY, and the reason they are four and not two:
//   gated      its gate is unmet. Nothing was tested, so nothing is claimed and nothing enters the correction. This
//              is what a new set of records shows for every one of the ten, for weeks, and it is a list of what is
//              still needed rather than ten failures.
//   nothing    the table had enough rows to try but cannot carry the statistic at all (an empty row or column).
//   untested   a sparse or oversized table, and the small purchases, which §12 gives no test. A real strength figure
//              with no certainty behind it. These must NOT enter the correction: Benjamini-Hochberg's m is the number
//              of hypotheses TESTED, and an untested one in m makes every real finding harder to believe for no
//              reason — it would punish the owner for data they do not have yet.
//   looked     a valid comparison with a real bracket. 'none' belongs here: it was genuinely tested and came back
//              unremarkable, so it counts in m and is worded "not certain yet", never "no effect".
// ===========================================================================

type Body =
  | { kind: 'gated'; gates: Gate[] }
  | { kind: 'nothing'; why: string; n: number; period: { from: string; to: string } | null }
  | { kind: 'untested'; state: string; finding: Finding; own: readonly string[] }
  | { kind: 'looked'; bracket: Bracket; finding: (verdict: CorrectionVerdict) => Finding; own: readonly string[] }

/** The one `untested` state that is a real answer: a plain count of the owner's own purchases. */
const COUNT_STATE = 'A count of your own purchases, not a comparison'

const gated = (gates: Gate[]): Body => ({ kind: 'gated', gates })
const looked = (bracket: Bracket, finding: (verdict: CorrectionVerdict) => Finding, own: readonly string[] = []): Body =>
  ({ kind: 'looked', bracket, finding, own })

/**
 * The verdict handed to findingFor where NO TEST WAS RUN. The template overrides the sentence in every such case (a
 * sparse table, an oversized one, the small purchases), so nothing here is read; it is spelled out as unbracketed and
 * not surviving because inventing a bracket for something untested is the one direction this screen must never lean.
 */
const UNJUDGED: CorrectionVerdict = { bracket: 'none', survives: false }

/** One sentence per withheld state. Neither may be the sentence a real but uncertain result gets. */
const WITHHELD: Record<ContingencyResult['verdict'], string> = {
  tested: 'Looked at', // never shown: a tested table is `looked`, not `untested`
  sparse: 'Not looked at: too few of your answers in some corners',
  'too-many-categories': 'Not looked at: more different answers than it can weigh at once',
}

const ALL_ZERO: BatteryData = {
  discretionarySpendsWithMood: 0, moodGroupsOfTen: 0, weeksOfMoodCoverage: 0, stressedSpends: 0, unstressedSpends: 0,
  impulseTaggedSpends: 0, spendsWithReasonAndWorthwhile: 0, weekendsObserved: 0, incomeEvents: 0, fullMonths: 0,
  incomeLevelsWithTwoMonths: 0, monthsObserved: 0,
}

/**
 * The unmet gates of the one relationship no module owns: the small purchases are a plain count, so this screen reads
 * their gate off the battery itself rather than wording a shortfall of its own.
 */
function unmetGates(id: RelationshipId, data: Partial<BatteryData>): Gate[] {
  const relationship = BATTERY.find((r) => r.id === id)
  if (relationship === undefined) throw new Error(`no relationship ${id} in the battery`)
  return relationship.gates({ ...ALL_ZERO, ...data }).filter((g) => !isMet(g))
}

/**
 * A contingency outcome in the three shapes it comes in. `verdict` is read, NEVER the bracket: 'sparse' and
 * 'too-many-categories' both carry a placeholder 'none', and letting either produce the sentence a real 'none'
 * produces would tell the owner their answers do not go together when the truth is that the app declined to look.
 */
function contingencyBody(
  outcome: ContingencyOutcome,
  own: (result: ContingencyResult) => string[],
  make: (result: ContingencyResult, verdict: CorrectionVerdict) => Finding,
): Body {
  if (Array.isArray(outcome)) return gated(outcome)
  if ('withheld' in outcome) return { kind: 'nothing', why: outcome.why, n: outcome.n, period: outcome.period }
  const bracket = contingencyBracket(outcome)
  if (bracket === null) {
    return { kind: 'untested', state: WITHHELD[outcome.verdict], finding: make(outcome, UNJUDGED), own: own(outcome) }
  }
  return looked(bracket, (verdict) => make(outcome, verdict), own(outcome))
}

/**
 * Every relationship's result, gathered once. The ten reads run together and each goes through the cache, so a
 * second visit to this screen recomputes nothing.
 *
 * The window is the one thing this screen decides and hands down; the PERIOD shown beside a figure is always the
 * result's own, which is the span of the records that really entered it and can be narrower than the window asked for.
 */
/** The screen's rows, and which of them entered the correction (decided by the shared entry rule, not here). */
interface Loaded { rows: Record<RelationshipId, Body>; judged: { item: RelationshipId; bracket: Bracket }[] }

async function loadBattery(today: string, computedAt: number): Promise<Loaded> {
  const { from, to } = windowOf(today.slice(0, 7))
  const [mine, points, reads] = await Promise.all([ownVocabulary(), monthSeries(from, to, today, computedAt), readBattery(today, computedAt)])
  const { mood, frequency, stress, boredom, reasons, week, payday, salary, savings } = reads
  // A complete month is one with records that has ENDED: the running month's small purchases are a part of a month,
  // and a part of a month compared with whole ones would read as a fall in spending that is only the calendar.
  /** Of the labels a finding may quote, the ones the owner actually authored. */
  const ownOnly = (labels: readonly string[]): string[] => labels.filter((l) => mine.has(l))
  const complete = points.filter((p) => p.hasData && p.month < to)
  const latest = complete[complete.length - 1]
  const small = latest === undefined ? null : await smallPurchases(latest.month, SMALL_PURCHASE_CEILING_CENTS, computedAt)
  const counted: Body = latest === undefined || small === null
    ? gated(unmetGates('small-purchases', { fullMonths: complete.length }))
    : {
      kind: 'untested',
      state: COUNT_STATE,
      finding: findingFor('small-purchases', {
        small, month: latest.month, ceilingCents: SMALL_PURCHASE_CEILING_CENTS, monthSpendCents: latest.spentCents,
      } satisfies SmallPurchasesContext, UNJUDGED),
      own: [],
    }

  const rows: Record<RelationshipId, Body> = {
    'mood-amount': Array.isArray(mood) ? gated(mood) : looked(mood.bracket, (v) => findingFor('mood-amount', mood, v)),
    'mood-frequency': Array.isArray(frequency) ? gated(frequency) : looked(frequency.bracket, (v) => findingFor('mood-frequency', frequency, v)),
    'stress-discretionary': Array.isArray(stress) ? gated(stress) : looked(stress.bracket, (v) => findingFor('stress-discretionary', stress, v)),
    // The label of the reason tag the table is built on, and only if the owner wrote it: a seeded tag is the app's
    // own wording, so quoting it back would credit the owner with a phrase they only chose from a list.
    'boredom-impulse': contingencyBody(boredom, (r) => ownOnly([r.columns[0]]), (r, v) => findingFor('boredom-impulse', r, v)),
    // Every row is a reason the owner ANSWERED with, which is not the same as one they NAMED: the seeded reasons are
    // the app's words, and a row whose reason has been removed carries the app's placeholder for a lost name.
    'reason-worthwhile': contingencyBody(reasons, (r) => ownOnly(r.rows.map((row) => row.label)), (r, v) => findingFor('reason-worthwhile', r, v)),
    weekend: Array.isArray(week) ? gated(week) : looked(week.bracket, (v) => findingFor('weekend', week, v)),
    payday: Array.isArray(payday) ? gated(payday) : looked(payday.bracket, (v) => findingFor('payday', payday, v)),
    'small-purchases': counted,
    'salary-lifestyle': Array.isArray(salary) ? gated(salary) : looked(salary.bracket, (v) => findingFor('salary-lifestyle', salary, v)),
    // The figure shown is the STRONGEST category's, so the certainty shown has to be that same category's bracket, and
    // the one owner-named label that reaches the sentences is that category's name.
    'category-savings': Array.isArray(savings)
      ? gated(savings)
      : looked(savingsBracket(savings), (v) => findingFor('category-savings', savings, v),
        ownOnly(savings.categories[0] === undefined ? [] : [savings.categories[0].label])),
  }
  // The entry rule is read from the reads by the one function that owns it (src/battery/run.ts), never rebuilt from the
  // bodies above: the advice module applies the same rule to the same reads, and two copies would drift.
  return { rows, judged: enteredBrackets(reads) }
}

const LETTER = /[\p{L}\p{N}]/u

/** The first whole-word occurrence of any of `labels` at or after `from`, compared in lower case. */
function nextOwnWord(lower: string, from: number, labels: readonly string[]): { at: number; length: number } | null {
  let best: { at: number; length: number } | null = null
  for (const label of labels) {
    const needle = label.toLowerCase()
    if (needle.length === 0) continue
    let at = lower.indexOf(needle, from)
    while (at !== -1) {
      const before = at === 0 ? '' : lower[at - 1] ?? ''
      const after = lower[at + needle.length] ?? ''
      if (!LETTER.test(before) && !LETTER.test(after)) break
      at = lower.indexOf(needle, at + 1)
    }
    if (at !== -1 && (best === null || at < best.at || (at === best.at && needle.length > best.length))) {
      best = { at, length: needle.length }
    }
  }
  return best
}

/**
 * A sentence with the owner's own words quoted inside it.
 *
 * A purchase reason or a category the owner named themselves reaches a finding's pattern, its effect label and its
 * action. The app may repeat "Because I was tired" — it is the owner's answer and the finding is about it — but it
 * must not read as though the app wrote it, so the owner's words are marked as a quotation and the app's sentence is
 * left as the app's. The comparison is case-insensitive because a template may lower-case a label mid-sentence, and
 * it is whole-word so a short label cannot be found inside an unrelated word.
 */
function ownWords(text: string, labels: readonly string[]): ReactNode {
  if (labels.length === 0) return text
  const lower = text.toLowerCase()
  const out: ReactNode[] = []
  let at = 0
  for (let found = nextOwnWord(lower, at, labels); found !== null; found = nextOwnWord(lower, at, labels)) {
    if (found.at > at) out.push(text.slice(at, found.at))
    out.push(<q className="own-words" key={found.at}>{text.slice(found.at, found.at + found.length)}</q>)
    at = found.at + found.length
  }
  if (out.length === 0) return text
  if (at < text.length) out.push(text.slice(at))
  return out
}

/**
 * The labels the owner wrote THEMSELVES, read off the three vocabularies rather than listed here.
 *
 * A finding's sentences can carry a purchase reason, a mood or a category name, and only the ones the owner authored
 * may render as their own words. A SEEDED label is the app's wording that the owner merely picked from a list, and
 * 'Removed reason' - what a reason id with no row left is called - is the app's placeholder for a name it no longer
 * has. Marking either as the owner's quotation is the app putting words in their mouth, which is the one thing the
 * <q> treatment exists to prevent. `isCustom` / `isUserCreated` is the stored fact that answers this, so it is what
 * is read: no string here has to be kept in step with src/learning/regret.ts.
 */
async function ownVocabulary(): Promise<ReadonlySet<string>> {
  const [reasons, moods, categories] = await Promise.all([
    db.purchaseReasons.toArray(), db.moods.toArray(), db.categories.toArray(),
  ])
  return new Set([
    ...reasons.filter((r) => r.isCustom).map((r) => r.label),
    ...moods.filter((m) => m.isCustom).map((m) => m.label),
    ...categories.filter((c) => c.isUserCreated).map((c) => c.name),
  ])
}

/** §12 names the count field "transactions analysed"; for four of the ten it is weeks, days or whole months. */
const UNIT: Record<Observation, [string, string]> = {
  purchases: ['purchase', 'purchases'], weeks: ['week', 'weeks'], days: ['day', 'days'], months: ['month', 'months'],
}
const observations = (f: Finding): string => plural(f.transactions, ...UNIT[f.unit])

/**
 * The eight fields, each on its own line. The SIZE of an effect and HOW SURE the app is of it are two lines and never
 * one: a result can be certain and tiny, and one merged score or bar would destroy the only distinction that makes
 * this region honest.
 */
function Fields({ finding, own }: { finding: Finding; own: readonly string[] }): ReactNode {
  return (
    <>
      <p><strong>What your records show:</strong> {ownWords(finding.pattern, own)}</p>
      <p className="battery-effect"><strong>How large it is:</strong> {ownWords(finding.effect.label, own)}: {formatEffect(finding.effect)}</p>
      <p className="battery-sure"><strong>How sure the app is:</strong> {finding.confidence}</p>
      <p><strong>Read from:</strong> {observations(finding)}, {finding.period}</p>
      <p><strong>What it cannot tell you:</strong> {finding.limitation}</p>
      <p><strong>Another way to read it:</strong> {finding.meaning}</p>
      <p><strong>What you could do:</strong> {ownWords(finding.action, own)}</p>
    </>
  )
}

/**
 * What the correction did, in the owner's words and with the bar it actually applied. The figure matters: a result the
 * owner can see on the screen and is not being called a finding needs the bar it was held to shown beside it, or the
 * region is asking to be taken on trust.
 */
function correctionText(tested: number, survived: number, thresholdBp: number | null): string {
  if (tested === 0) {
    return 'Nothing was looked at this time, so no answer here is being weighed against any other. The questions above start answering one by one as your records build up.'
  }
  const together = `The app looked at ${tested} of these questions this time. The more it looks at in one go, the easier it is for one of them to look clear by luck alone, so each had to be clearer than it would have had to be on its own:`
  if (thresholdBp === null) {
    return `${together} ${formatBp(FDR_BP)} on its own. None of the ${tested} was clear enough once they were all counted together.`
  }
  return `${together} ${formatBp(FDR_BP)} on its own, ${formatBp(thresholdBp)} here. ${survived} of the ${tested} cleared that.`
}

function stateText(body: Body, verdict: CorrectionVerdict): string {
  if (body.kind === 'gated') return 'Not enough recorded yet'
  if (body.kind === 'nothing') return 'Nothing to compare yet'
  if (body.kind === 'untested') return body.state
  if (verdict.bracket === 'none') return 'Looked at, and not certain yet'
  return verdict.survives ? 'A finding' : 'Shown, and not called a finding'
}

/** Whether a question has a real answer on the page: a valid comparison, or the plain count of small purchases. */
const isAnswered = (body: Body): boolean => body.kind === 'looked' || (body.kind === 'untested' && body.state === COUNT_STATE)

/** The size of an effect as a whole number out of 100: the figure the finding already carries (basis points), over 100. */
const effectPercent = (finding: Finding): number => Math.min(100, divRound(Math.abs(finding.effect.bp), 100))

function Battery({ rows, judged, intro, everyQuestion }: {
  rows: Record<RelationshipId, Body>
  judged: readonly { item: RelationshipId; bracket: Bracket }[]
  intro: ReactNode
  everyQuestion: boolean
}): ReactNode {
  // WHICH relationships enter the correction is decided once, in src/battery/run.ts (`enteredBrackets`), and arrives
  // here as `judged`. Only a validly tested relationship enters; see the entry rule there.
  const { verdicts, thresholdBp } = correct(judged)
  const asked = everyQuestion ? BATTERY : ASKED
  const answeredCount = asked.filter((r) => isAnswered(rows[r.id])).length

  return (
    <>
      <p className="insight-summary">{everyQuestion ? `${answeredCount} of ${BATTERY.length} questions answered` : answeredCount === 0 ? 'Nothing stands out yet. This fills in as you import more months.' : `${answeredCount} answered so far`}</p>
      {intro}
      <details className="tip">
        <summary>How the app weighs them together</summary>
        <p>{correctionText(judged.length, [...verdicts.values()].filter((c) => c.survives).length, thresholdBp)}</p>
      </details>
      <ul className="intelligence-list battery-list" aria-label="Each question and what it can say">
        {asked.filter((q) => everyQuestion || isAnswered(rows[q.id])).map((relationship) => {
          const body = rows[relationship.id]
          const verdict: CorrectionVerdict = body.kind === 'looked'
            ? verdicts.get(relationship.id) ?? { bracket: body.bracket, survives: false }
            : UNJUDGED
          const finding = body.kind === 'looked' ? body.finding(verdict) : body.kind === 'untested' ? body.finding : null
          const own = body.kind === 'looked' || body.kind === 'untested' ? body.own : []
          const answered = isAnswered(body)
          return (
            <li key={relationship.id} className={answered ? 'battery-item is-answered' : 'battery-item'}>
              <div className="battery-head">
                <p className="battery-question"><strong>{relationship.question}</strong></p>
                <span className={answered ? 'chip chip-on' : 'chip'}>{answered ? 'Answered' : 'Needs more data'}</span>
              </div>
              <p className="battery-state muted">{stateText(body, verdict)}</p>
              {answered && finding !== null && (
                <div className="battery-size">
                  <span className="muted">Size of the effect</span>
                  <progress className="meter" max={100} value={effectPercent(finding)} aria-label={`Size of the effect, ${effectPercent(finding)} of 100`} />
                </div>
              )}
              <details className="battery-more">
                <summary>{body.kind === 'gated' ? 'What it still needs' : 'More about this'}</summary>
                {body.kind === 'gated' && (
                  <>
                    <p>What this one still needs:</p>
                    <ul className="intelligence-list" aria-label={`What is still needed: ${relationship.question}`}>
                      {body.gates.map((g) => <li key={g.what}>{g.what}</li>)}
                    </ul>
                  </>
                )}
                {body.kind === 'nothing' && (
                  <>
                    <p>{body.why}</p>
                    {body.period !== null && (
                      <p><strong>Read from:</strong> {plural(body.n, 'purchase', 'purchases')}, {formatSpanishDate(body.period.from)} to {formatSpanishDate(body.period.to)}</p>
                    )}
                  </>
                )}
                {finding !== null && <Fields finding={finding} own={own} />}
              </details>
            </li>
          )
        })}
      </ul>
    </>
  )
}

/** A long list tucked behind a summary that states how many there are; a short one is shown as it is. */
function Collapsible({ count, noun, children }: { count: number; noun: string; children: ReactNode }): ReactNode {
  if (count <= 5) return <>{children}</>
  return (
    <details className="insight-more">
      <summary>Show all {count} {noun}</summary>
      {children}
    </details>
  )
}

/** The questions on this screen. The ones about mood are left out: the app does not ask for a mood. One that cannot be answered yet is not shown. */
const MOOD_QUESTIONS: ReadonlySet<string> = new Set(['mood-amount', 'mood-frequency', 'stress-discretionary', 'boredom-impulse'])
const ASKED = BATTERY.filter((q) => !MOOD_QUESTIONS.has(q.id))

type Period = 'month' | 'all'

/**
 * `today` and `computedAt` are both injected so the tests own time, and because routes.tsx is the one place the app
 * reads the clock. They are the same reading of it: the DAY the figures are about, and the INSTANT they were computed,
 * which is what every cache row this screen writes is stamped with. The instant cannot be derived from the day — it
 * would stamp every row "midnight UTC" whatever time it really was, and `computedAt` is a stored field that something
 * will eventually show the owner or expire a row by.
 */
export default function Intelligence({ today, computedAt, everyQuestion = false }: {
  today: string; computedAt: number
  /** Lists all the questions the engine asks, answered or not. The app leaves it off: a question with no answer is not news. */
  everyQuestion?: boolean
}): ReactNode {
  const [taught, setTaught] = useState<Taught[] | null>(null)
  const [period, setPeriod] = useState<Period>('all')
  const [clusters, setClusters] = useState<RegretCluster[] | null>(null)
  const [battery, setBattery] = useState<Loaded | null>(null)
  const [batteryError, setBatteryError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const latest = useRef(0)
  const month = today.slice(0, 7)

  useEffect(() => {
    let live = true
    loadTaught().then((t) => { if (live) setTaught(t) }, (e: unknown) => {
      if (live) setError(`What the app has learned could not be read${e instanceof Error && e.message ? ` (${e.message})` : ''}. Nothing was changed.`)
    })
    return () => { live = false }
  }, [])

  // The battery is read once for the day it was given: the ten questions do not change with the period buttons below,
  // which narrow only the answers to "Worth it?".
  useEffect(() => {
    let live = true
    loadBattery(today, computedAt).then((loaded) => { if (live) setBattery(loaded) }, (e: unknown) => {
      if (live) setBatteryError(`The questions about your spending could not be worked out${e instanceof Error && e.message ? ` (${e.message})` : ''}. Nothing was changed.`)
    })
    return () => { live = false }
  }, [today, computedAt])

  useEffect(() => {
    const mine = ++latest.current
    setClusters(null)
    regretClusters(period === 'month' ? month : null).then((c) => { if (mine === latest.current) setClusters(c) }, (e: unknown) => {
      if (mine === latest.current) setError(`Your answers to "Worth it?" could not be read${e instanceof Error && e.message ? ` (${e.message})` : ''}. Nothing was changed.`)
    })
  }, [period, month])

  const heading = <h1>Intelligence</h1>
  if (error) return <section className="intelligence">{heading}<div role="alert" className="notice notice-refusal"><p>{error}</p></div></section>

  const periodName = period === 'month' ? formatMonthTitle(month) : 'all your records'
  const learned = (taught ?? []).filter((t) => t.corrections >= CORRECTIONS_NEEDED)
  const learning = (taught ?? []).filter((t) => t.corrections < CORRECTIONS_NEEDED)
  const findings = (clusters ?? []).filter(isFinding)
  const heldBack = (clusters ?? []).length - findings.length

  const batteryIntro = (
    <details className="tip">
      <summary>What these questions are</summary>
      <p>
        These are the questions the app asks of your own records, and the only ones. Each needs a certain amount
        recorded before it can be looked at, and until then it lists what it is still short of in place of a figure.
        A question with nothing behind it yet is not shown.
      </p>
      <p>
        Nothing is held back from you: as soon as one of them has enough behind it, it appears below with its figure,
        how sure the app is of it, and what it cannot tell you — three separate things.
      </p>
    </details>
  )

  return (
    <section className="intelligence">
      {heading}

      <div className="card insight-card">
        <h2>What I have learned about your merchants</h2>
        {taught === null ? <p role="status">Loading what has been learned…</p> : (
          <>
            <p className="insight-summary">
              {plural(learned.length, 'merchant', 'merchants')} learned{learning.length > 0 ? `, ${learning.length} still being learned` : ''}
            </p>
            {learned.length === 0 && (
              <div role="note" className="notice">
                <p>
                  Nothing learned yet. A merchant&apos;s category becomes the default once you have corrected it the same way {times(CORRECTIONS_NEEDED)}.
                  {learning.length === 0
                    ? ' So far you have not corrected any merchant, so there is nothing to go on.'
                    : ` ${plural(learning.length, 'merchant has', 'merchants have')} one correction so far.`}
                </p>
                <p>
                  To start: in <a href="#/transactions">Transactions</a>, name the merchant on a purchase and set its category, then do the same
                  on a second purchase from that merchant.
                </p>
              </div>
            )}
            {learned.length > 0 && (
              <>
                <details className="tip">
                  <summary>What counts as learned</summary>
                  <p>A merchant&apos;s category becomes the default once you have corrected it the same way {times(CORRECTIONS_NEEDED)}.</p>
                </details>
                <Collapsible count={learned.length} noun="learned merchants">
                  <ul className="intelligence-list insight-list" aria-label="Learned merchants">
                    {learned.map((t) => (
                      <li key={t.merchantId}>
                        {t.merchant}: {t.category}. Corrected {times(t.corrections)}, most recently on {formatSpanishDate(epochMsToIso(t.lastAt))}.
                      </li>
                    ))}
                  </ul>
                </Collapsible>
              </>
            )}
            {learning.length > 0 && (
              <>
                <h3>Not enough corrections yet</h3>
                <Collapsible count={learning.length} noun="merchants still being learned">
                  <ul className="intelligence-list insight-list" aria-label="Merchants still being learned">
                    {learning.map((t) => (
                      <li key={t.merchantId}>
                        {t.merchant}: {t.category}. Corrected {times(t.corrections)}; {CORRECTIONS_NEEDED - t.corrections} more of the same
                        correction and it becomes the default.
                      </li>
                    ))}
                  </ul>
                </Collapsible>
              </>
            )}
          </>
        )}
      </div>

      <div className="card insight-card">
        <h2>Purchases you marked as not worth it</h2>
        <div className="actions insight-period" role="group" aria-label="Period">
          <button type="button" className="btn" aria-pressed={period === 'all'} onClick={() => setPeriod('all')}>All time</button>
          <button type="button" className="btn" aria-pressed={period === 'month'} onClick={() => setPeriod('month')}>{formatMonthTitle(month)}</button>
        </div>
        {clusters === null ? <p role="status">Loading your answers…</p> : (
          <>
            <p className="insight-summary">
              {plural(findings.length, 'group', 'groups')} shown{heldBack > 0 ? `, ${heldBack} held back` : ''}
            </p>
            {clusters.length === 0 && (
              <div role="note" className="notice">
                <p>
                  Nothing to show for {periodName}: no purchase is marked as not worth it. Counts appear here once you have answered
                  &quot;Worth it?&quot; on a few purchases; each group needs at least {MIN_REGRETTED} marked not worth it out of at least {MIN_ANSWERED} you
                  answered.
                </p>
              </div>
            )}
            {clusters.length > 0 && findings.length === 0 && (
              <div role="note" className="notice">
                <p>
                  Not enough to say anything yet for {periodName}. A group is shown once at least {MIN_REGRETTED} of its purchases are marked
                  not worth it, out of at least {MIN_ANSWERED} you answered.
                </p>
              </div>
            )}
            {findings.length > 0 && (
              <Collapsible count={findings.length} noun="groups">
                <ul className="intelligence-list insight-list" aria-label={`Not worth it, ${periodName}`}>
                  {findings.map((c) => (
                    <li key={`${c.by}:${c.key}`}>
                      {DIMENSION[c.by]}: {c.label}. {c.regretted} of {c.total} answered purchases marked not worth it, {formatEur(c.cents)} in total
                      ({periodName}).
                    </li>
                  ))}
                </ul>
              </Collapsible>
            )}
            {findings.length > 0 && heldBack > 0 && (
              <p className="muted">{plural(heldBack, 'other group is', 'other groups are')} not shown: each has fewer than {MIN_REGRETTED} marked not worth it, or fewer than {MIN_ANSWERED} answered.</p>
            )}
          </>
        )}
      </div>

      <section className="battery card insight-card" aria-labelledby="battery-heading">
        <h2 id="battery-heading">Questions about your spending</h2>
        {batteryError !== null && <>{batteryIntro}<div role="alert" className="notice notice-refusal"><p>{batteryError}</p></div></>}
        {batteryError === null && (battery === null
          ? <>{batteryIntro}<p role="status">Loading what your records can answer…</p></>
          : <Battery rows={battery.rows} judged={battery.judged} intro={batteryIntro} everyQuestion={everyQuestion} />)}
      </section>
    </section>
  )
}
