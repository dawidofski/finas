import { useEffect, useState, type ReactNode } from 'react'
import { addDays, formatDayMonth } from '../../lib/dates'
import { wholeEur } from '../../lib/money'
import { billsUntil, type Bill } from '../../plan/bills'
import { latestWeek, type Week } from '../../plan/week'
import { Bars } from '../charts/Bars'

/** In plain words, how the week compares. Within a tenth of the usual week it is "about the same". */
function compared(w: Week): string {
  if (w.usualCents === null) return 'There are not enough weeks on record yet to say what is usual for you.'
  const gap = w.spentCents - w.usualCents
  if (Math.abs(gap) * 10 <= w.usualCents) return 'About the same as your usual week.'
  return `${wholeEur(Math.abs(gap))} ${gap > 0 ? 'more' : 'less'} than your usual week.`
}

/** One short look at the week: how it went, what stood out, what is coming. The older, longer screens are linked below it. */
export default function Review({ today }: { today: string }): ReactNode {
  const [loaded, setLoaded] = useState<{ week: Week | null; bills: Bill[] } | null>(null)
  const [error, setError] = useState(false)
  useEffect(() => {
    let live = true
    Promise.all([latestWeek(today), billsUntil(today, addDays(today, 31))]).then(
      ([week, bills]) => { if (live) setLoaded({ week, bills }) }, () => { if (live) setError(true) })
    return () => { live = false }
  }, [today])

  const week = loaded?.week ?? null
  return (
    <section className="review">
      <h1>Review</h1>
      {error && <div role="alert" className="notice notice-refusal"><p>Your week could not be read just now. Nothing was changed.</p></div>}
      {loaded === null && !error && <p role="status">Loading…</p>}
      {loaded !== null && week === null && <p>Nothing to look back on yet. <a href="#/import">Import a statement</a> to begin.</p>}
      {week !== null && (
        <>
          <p className="muted">{formatDayMonth(week.from)} to {formatDayMonth(week.to)}</p>
          <p className="review-line"><strong>{compared(week)}</strong></p>
          <Bars title="Spent in the week" points={[{ label: 'This week', cents: week.spentCents }, ...(week.usualCents === null ? [] : [{ label: 'Usual week', cents: week.usualCents }])]} />
          {week.top.length > 0 && <p>Most went to {week.top.map((t) => t.label).join(', ')}.</p>}
          {week.unusual.length > 0 && (
            <>
              <h2>Stood out</h2>
              <ul className="plain-list" aria-label="Stood out">
                {week.unusual.map((u) => <li key={u.id} className="row-between"><span>{u.label}<span className="tx-meta">Usually about {wholeEur(u.usualCents)}</span></span><span>{wholeEur(u.cents)}</span></li>)}
              </ul>
            </>
          )}
        </>
      )}
      {loaded !== null && loaded.bills.length > 0 && (
        <>
          <h2>Bills in the next month</h2>
          <ul className="plain-list" aria-label="Bills in the next month">
            {loaded.bills.map((b) => <li key={b.id} className="row-between"><span>{b.name}<span className="tx-meta">{b.late ? 'Expected by now' : formatDayMonth(b.date)}</span></span><span>{wholeEur(b.cents)}</span></li>)}
          </ul>
          <p><a href="#/recurring">See all recurring payments</a></p>
        </>
      )}
      <details className="insight-more">
        <summary>More to look at</summary>
        <ul className="plain-list">
          <li><a href="#/learning">Advice from your own records</a></li>
          <li><a href="#/score">Money Score</a></li>
          <li><a href="#/intelligence">Patterns in your spending</a></li>
        </ul>
      </details>
    </section>
  )
}
