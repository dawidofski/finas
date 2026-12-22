import { useEffect, useState, type ReactNode } from 'react'
import { addDays, formatDayMonth } from '../../lib/dates'
import { wholeEur } from '../../lib/money'
import { billsUntil, type Bill } from '../../plan/bills'
import { dailyNumber, type Daily } from '../../plan/daily'
import { checkGroups } from '../../review/check'
import Dashboard from './Dashboard'

const NONE: Record<Extract<Daily, { kind: 'none' }>['why'], string> = {
  'no-records': 'Import your bank statement to see what you can spend each day.',
  'no-income': 'No salary was found in your records, so there is no daily amount to show yet.',
  'payday-passed': 'Your payday has passed. Import a new statement to start the new month.',
}

/**
 * The first screen: one number, what is waiting for the owner, and the next bills. Everything else is a tap away, under
 * "All my figures", and is not even worked out until it is opened.
 */
export default function Home({ today, computedAt }: { today: string; computedAt: number }): ReactNode {
  const [daily, setDaily] = useState<Daily | null>(null)
  const [places, setPlaces] = useState(0)
  const [bills, setBills] = useState<Bill[]>([])
  const [error, setError] = useState(false)
  const [figures, setFigures] = useState(false)

  useEffect(() => {
    let live = true
    Promise.all([dailyNumber(today), checkGroups(), billsUntil(today, addDays(today, 14))]).then(
      ([d, g, b]) => { if (live) { setDaily(d); setPlaces(g.length); setBills(b.slice(0, 3)) } },
      () => { if (live) setError(true) },
    )
    return () => { live = false }
  }, [today])

  return (
    <section className="home">
      <h1>Home</h1>
      {error && <div role="alert" className="notice notice-refusal"><p>Your figures could not be read just now. Nothing was changed.</p></div>}
      {daily === null && !error && <p role="status">Loading…</p>}
      {daily?.kind === 'none' && (
        <>
          <p>{NONE[daily.why]}</p>
          <div className="actions">
            {daily.why !== 'no-income' && <a className="btn btn-primary" href="#/import">Import a statement</a>}
            {daily.why === 'no-records' && <a className="btn" href="#/settings">Restore a backup</a>}
          </div>
        </>
      )}
      {daily?.kind === 'number' && (
        <div className="hero">
          {daily.leftCents > 0
            ? <p><strong className="hero-number">{wholeEur(daily.perDayCents)}</strong> a day until payday, {formatDayMonth(daily.payday)}</p>
            : <p><strong className="hero-number">{wholeEur(0)}</strong> left to spend until payday, {formatDayMonth(daily.payday)}</p>}
          {daily.stale && <p className="notice">Your records stop on {formatDayMonth(daily.asOf)}, so this may be too high. <a href="#/import">Import a new statement</a></p>}
          <details className="tip">
            <summary>How this is worked out</summary>
            <dl>
              <dt>Came in since your last payday</dt><dd>{wholeEur(daily.parts.incomeCents)}</dd>
              <dt>Spent and put aside since</dt><dd>{wholeEur(daily.parts.spentCents)}</dd>
              <dt>Bills still to come before payday</dt><dd>{wholeEur(daily.parts.billsCents)}</dd>
              <dt>What you usually still put aside</dt><dd>{wholeEur(daily.parts.savingCents)}</dd>
              {daily.parts.balanceCents !== null && <><dt>In that account on {formatDayMonth(daily.asOf)}</dt><dd>{wholeEur(daily.parts.balanceCents)}</dd></>}
            </dl>
            <p>What is left is shared out over {daily.days} {daily.days === 1 ? 'day' : 'days'}, and is never more than the account can cover. It is an estimate from your own records.</p>
          </details>
        </div>
      )}

      {places > 0 && (
        <a className="todo" href="#/check"><span><strong>{places} {places === 1 ? 'place' : 'places'} to check</strong><span className="tx-meta">One tap each</span></span><span aria-hidden="true">›</span></a>
      )}
      {bills.length > 0 && (
        <>
          <h2>Coming up</h2>
          <ul className="plain-list" aria-label="Bills coming up">
            {bills.map((b) => <li key={b.id} className="row-between"><span>{b.name}<span className="tx-meta">{b.late ? 'Expected by now' : formatDayMonth(b.date)}</span></span><span>{wholeEur(b.cents)}</span></li>)}
          </ul>
        </>
      )}

      {daily !== null && !(daily.kind === 'none' && daily.why === 'no-records') && (
        <details className="insight-more" onToggle={(e) => { if (e.currentTarget.open) setFigures(true) }}>
          <summary>All my figures</summary>
          {figures && <Dashboard today={today} computedAt={computedAt} embedded />}
        </details>
      )}
    </section>
  )
}
