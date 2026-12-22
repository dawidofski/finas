import { useEffect, useState, type ReactNode } from 'react'
import { addDays, formatDayMonth } from '../../lib/dates'
import { formatEur, wholeEur } from '../../lib/money'
import { rowName } from '../../lib/payee'
import { pendingPayments, setNotice, type PendingPayments } from '../../notifications/store'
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
  const [pending, setPending] = useState<PendingPayments | null>(null)
  const [version, setVersion] = useState(0)
  const [error, setError] = useState(false)
  const [figures, setFigures] = useState(false)

  useEffect(() => {
    let live = true
    Promise.all([dailyNumber(today), checkGroups(), billsUntil(today, addDays(today, 14)), pendingPayments(today)]).then(
      ([d, g, b, p]) => { if (live) { setDaily(d); setPending(p); setPlaces(g.length); setBills(b.slice(0, 3)) } },
      () => { if (live) setError(true) },
    )
    return () => { live = false }
  }, [today, version])

  const say = (id: string, is: 'out' | 'in' | 'no') => { setNotice(id, is).then(() => setVersion((v) => v + 1), () => setError(true)) }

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
      {pending !== null && pending.unclear.map((u) => (
        <div key={u.id} className="notice">
          <p>From ING, {formatDayMonth(u.date)}: <q>{u.text}</q></p>
          <p>Is this a payment?</p>
          <div className="actions">
            {u.cents !== null && <button type="button" className="btn" onClick={() => say(u.id, 'out')}>Money out</button>}
            {u.cents !== null && <button type="button" className="btn" onClick={() => say(u.id, 'in')}>Money in</button>}
            <button type="button" className="btn" onClick={() => say(u.id, 'no')}>Not a payment</button>
          </div>
        </div>
      ))}
      {pending !== null && pending.payments.length > 0 && (
        <details className="insight-more">
          <summary>{pending.payments.length} new {pending.payments.length === 1 ? 'payment' : 'payments'} since your statement</summary>
          <ul className="plain-list" aria-label="Payments from your phone">
            {[...pending.payments].reverse().map((p) => (
              <li key={p.id} className="row-between">
                <span>{rowName(p.description)}<span className="tx-meta">{formatDayMonth(p.date)}</span></span>
                <span>{formatEur(p.cents)} <button type="button" className="btn" aria-label={`Remove ${rowName(p.description)}, ${formatEur(p.cents)}`} onClick={() => say(p.id, 'no')}>Remove</button></span>
              </li>
            ))}
          </ul>
          <p className="tx-meta">Read from ING&rsquo;s notifications. Your next statement takes their place.</p>
        </details>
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
