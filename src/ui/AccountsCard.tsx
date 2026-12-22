import { useEffect, useState, type ReactNode } from 'react'
import { accountBalances, type AccountBalance } from '../accounts/balances'
import { investmentEvents, investmentValue } from '../investments/store'
import { worthOverTime, type WorthPoint } from '../plan/worth'
import { Line } from './charts/Line'
import { summarise } from '../investments/trading212'
import { formatSpanishDate } from '../lib/dates'
import { formatEur } from '../lib/money'

/**
 * What is in each account, on the Dashboard: one row per imported account with the bank's own latest balance, and the sum.
 * A savings account appears here as soon as a statement of it has been imported. Shows nothing at all until there is at
 * least one account with movements, and nothing if the balances cannot be read (the Dashboard has its own messages).
 */
export function AccountsCard({ today }: { today: string }): ReactNode {
  const [worth, setWorth] = useState<WorthPoint[]>([])
  const [rows, setRows] = useState<AccountBalance[] | null>(null)
  /** Trading 212: what the holdings left cost, and the day of the newest imported row. Null when nothing is imported. */
  const [broker, setBroker] = useState<{ cents: number; asOf: string; typed: boolean } | null>(null)

  useEffect(() => {
    let live = true
    accountBalances().then((r) => { if (live) setRows(r) }, () => { if (live) setRows([]) })
    Promise.all([investmentEvents(), investmentValue()]).then(([events, value]) => {
      if (!live || events.length === 0) return
      const s = summarise(events)
      if (value !== null) setBroker({ cents: value.cents, asOf: value.asOf, typed: true })
      else if (s.lastDate !== null) setBroker({ cents: s.investedCents, asOf: s.lastDate, typed: false })
    }, () => { /* the card still shows the bank accounts */ })
    worthOverTime(today).then((w) => { if (live) setWorth(w) }, () => { /* the balances still show */ })
    return () => { live = false }
  }, [today])

  if (rows === null || (rows.length === 0 && broker === null)) return null
  const total = rows.reduce((sum, r) => sum + r.balanceCents, 0) + (broker?.cents ?? 0)
  const lines = rows.length + (broker === null ? 0 : 1)
  return (
    <section className="card accounts-card" aria-labelledby="accounts-card-title">
      <h2 id="accounts-card-title">Your accounts</h2>
      {lines > 1 && (
        <p className="row-between accounts-total"><span>Together</span><strong>{formatEur(total).replace(/ €/g, '\u00a0€')}</strong></p>
      )}
      <details className="insight-more" open={lines === 1}>
        <summary>Each account</summary>
      <ul className="accounts-list">
        {rows.map((r) => (
          <li key={r.accountId} className="row-between">
            <span className="accounts-name">
              {r.label}
              <span className="tx-meta">Balance on {formatSpanishDate(r.asOf)}</span>
            </span>
            <strong>{formatEur(r.balanceCents).replace(/ €/g, ' €')}</strong>
          </li>
        ))}
        {broker !== null && (
          <li className="row-between">
            <span className="accounts-name">
              Trading 212
              <span className="tx-meta">{broker.typed ? 'Value you typed on' : 'What your holdings cost, to'} {formatSpanishDate(broker.asOf)}</span>
            </span>
            <strong>{formatEur(broker.cents).replace(/ \u20ac/g, '\u00a0\u20ac')}</strong>
          </li>
        )}
      </ul>
      {worth.length > 1 && <Line title="Over time" points={worth.map((w) => ({ label: w.label, cents: w.cents }))} />}
      <details className="tip">
        <summary>About these balances</summary>
        <p>
          Each figure is the balance your bank printed beside the newest movement you have imported for that account, on the date shown.
          It is not updated until you import a newer statement. To see a savings account here, import its statement in Settings, the same way as your main account;
          you can rename an account in Settings. The Trading 212 line is what you paid for the shares you still hold, from the files you imported: it is a cost,
          not what they are worth today. Type today's value under Budget, Investments and it is used in place of the cost. The line over time always uses the cost.
        </p>
      </details>
      </details>
    </section>
  )
}
