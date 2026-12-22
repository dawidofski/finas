import { useEffect, useState, type ReactNode } from 'react'
import { formatEur, wholeEur } from '../lib/money'
import { saveSuggested, suggestBudget, type Suggested } from '../plan/budget'

/** Offers a budget made from the last three months, one line per category, each of which can be left out. One tap saves it. */
export function BudgetFromHistory({ today, onSaved }: { today: string; onSaved: () => void }): ReactNode {
  const [lines, setLines] = useState<Suggested[]>([])
  const [off, setOff] = useState<ReadonlySet<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  useEffect(() => { let live = true; suggestBudget(today).then((l) => { if (live) setLines(l) }, () => { /* an offer: nothing is shown without it */ }); return () => { live = false } }, [today])
  if (lines.length === 0) return null
  const chosen = lines.filter((l) => !off.has(l.categoryId))

  async function save() {
    setBusy(true); setFailed(false)
    try { await saveSuggested(chosen, today); onSaved() } catch { setFailed(true); setBusy(false) }
  }

  return (
    <div className="card">
      <h3>A budget from your last three months</h3>
      <p>These are the amounts you usually spend. Untick what you do not want; you can change any of them later.</p>
      <ul className="plain-list" aria-label="Suggested budget">
        {lines.map((l) => (
          <li key={l.categoryId}>
            <label className="row-between">
              <span><input type="checkbox" checked={!off.has(l.categoryId)} disabled={busy}
                           onChange={(e) => setOff((o) => { const n = new Set(o); if (e.target.checked) n.delete(l.categoryId); else n.add(l.categoryId); return n })} /> {l.label}</span>
              <span title={formatEur(l.cents)}>{wholeEur(l.cents)}</span>
            </label>
          </li>
        ))}
      </ul>
      {failed && <div role="alert" className="notice notice-refusal"><p>That could not be saved in full. Try again.</p></div>}
      <button type="button" className="btn btn-primary" disabled={busy || chosen.length === 0} onClick={() => { void save() }}>Use this budget</button>
    </div>
  )
}
