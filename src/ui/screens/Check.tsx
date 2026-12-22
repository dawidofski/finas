import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { filePayee, restoreRules } from '../../categories/payee'
import { listRules } from '../../categories/store'
import { markChecked } from '../../db/annotations'
import { db } from '../../db/db'
import type { CategoryRow, CategoryRule } from '../../db/schema'
import { formatMonthTitle } from '../../lib/dates'
import { formatEur } from '../../lib/money'
import { checkEverythingBefore, checkGroups, type CheckGroup } from '../../review/check'

/**
 * One place at a time: its name, what it is filed under, and three buttons. "Looks right" ticks off every payment to it;
 * choosing another category files all of them there, now and later, and ticks them off in the same tap. Everything can be
 * undone once. `today` comes from the router.
 */
export default function Check({ today }: { today: string }): ReactNode {
  const [groups, setGroups] = useState<CheckGroup[] | null>(null)
  const [categories, setCategories] = useState<CategoryRow[]>([])
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set())
  const [choosing, setChoosing] = useState(false)
  const [undo, setUndo] = useState<{ ids: string[]; rules: CategoryRule[] | null; text: string } | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const mounted = useRef(true)
  const card = useRef<HTMLHeadingElement>(null)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])

  const reload = useCallback(async () => {
    const [next, all] = await Promise.all([checkGroups(), db.categories.toArray()])
    if (!mounted.current) return
    setGroups(next)
    setCategories(all.filter((c) => c.parentId !== null).sort((a, b) => a.name.localeCompare(b.name)))
  }, [])
  useEffect(() => { reload().catch(() => { if (mounted.current) setProblem('Your payments could not be read just now. Nothing was changed.') }) }, [reload])

  async function act(work: () => Promise<typeof undo>) {
    if (busy) return
    setBusy(true); setProblem(null)
    try {
      const done = await work()
      await reload()
      if (!mounted.current) return
      setUndo(done); setChoosing(false)
      card.current?.focus({ preventScroll: true })   // the next place, or the "all done" line
    } catch (e) {
      if (mounted.current) setProblem(`That could not be saved${e instanceof Error && e.message ? ` (${e.message})` : ''}. Nothing was changed.`)
    } finally { if (mounted.current) setBusy(false) }
  }

  const monthStart = `${today.slice(0, 7)}-01`
  const waiting = (groups ?? []).filter((g) => !skipped.has(g.key))
  const g = waiting[0]
  const nameOf = (id: CheckGroup['categoryId']) => (id === null ? 'no category' : id === 'several' ? 'several categories' : categories.find((c) => c.id === id)?.name ?? 'no category')
  // The categories used most among what is waiting, as big buttons; the rest are in the list under them.
  const uses = new Map<string, number>()
  for (const x of groups ?? []) if (x.categoryId !== null) uses.set(x.categoryId, (uses.get(x.categoryId) ?? 0) + 1)
  const usual = categories.filter((c) => uses.has(c.id) && c.id !== g?.categoryId).sort((a, b) => (uses.get(b.id) ?? 0) - (uses.get(a.id) ?? 0) || (a.id < b.id ? -1 : 1)).slice(0, 6)

  const file = (place: CheckGroup, to: string) => act(async () => {
    const rules = await listRules()
    await filePayee(place.description, to)
    await markChecked(place.ids, true)
    return { ids: place.ids, rules, text: `${place.label} is now ${nameOf(to)}.` }
  })

  return (
    <section className="check">
      <h1>To check</h1>
      {problem && <div role="alert" className="notice notice-refusal"><p>{problem}</p></div>}
      {groups === null && !problem && <p role="status">Loading…</p>}

      {groups !== null && g === undefined && (
        <>
          <h2 ref={card} tabIndex={-1}>{skipped.size > 0 && groups.length > 0 ? 'Only the ones you skipped are left' : 'All done'}</h2>
          {groups.length > 0
            ? <button type="button" className="btn" onClick={() => setSkipped(new Set())}>Look at them again</button>
            : <p>There is nothing left to check.</p>}
        </>
      )}

      {g !== undefined && (
        <article className="check-card" aria-label={g.label}>
          <h2 ref={card} tabIndex={-1}>{g.label}</h2>
          <p className="muted">{g.ids.length === 1 ? formatEur(g.totalCents) : `${g.ids.length} payments`}</p>
          <p>Filed under <strong>{nameOf(g.categoryId)}</strong></p>
          {!choosing
            ? (
              <div className="check-buttons">
                <button type="button" className="btn btn-primary" disabled={busy} onClick={() => { void act(async () => { await markChecked(g.ids, true); return { ids: g.ids, rules: null, text: `${g.label} ticked off.` } }) }}>Looks right</button>
                <button type="button" className="btn" disabled={busy} onClick={() => setChoosing(true)}>Change it</button>
                <button type="button" className="btn" disabled={busy} onClick={() => setSkipped((s) => new Set([...s, g.key]))}>Skip</button>
              </div>
            )
            : (
              <div className="check-choose">
                <div className="chip-row" role="group" aria-label="Categories you use most">
                  {usual.map((c) => <button key={c.id} type="button" className="choice chip" disabled={busy} onClick={() => { void file(g, c.id) }}>{c.name}</button>)}
                </div>
                <label>All categories
                  <select value="" disabled={busy} onChange={(e) => { if (e.target.value !== '') void file(g, e.target.value) }}>
                    <option value="">Choose one</option>
                    {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </label>
                <button type="button" className="btn" disabled={busy} onClick={() => setChoosing(false)}>Back</button>
              </div>
            )}
          {!g.shop && g.ids.length > 1 && <p className="muted">These may be for different things. You can open them one by one under All.</p>}
        </article>
      )}

      {undo && (
        <div role="status" className="notice row-between">
          <p>{undo.text}</p>
          <button type="button" className="btn" disabled={busy} onClick={() => { void act(async () => { await markChecked(undo.ids, false); if (undo.rules) await restoreRules(undo.rules); return null }) }}>Undo</button>
        </div>
      )}
      {waiting.length > 1 && <p className="muted">{waiting.length} places left</p>}
      {(groups ?? []).some((x) => x.newest < monthStart) && (
        <button type="button" className="btn check-all" disabled={busy} onClick={() => {
          void act(async () => ({ ids: await checkEverythingBefore(monthStart), rules: null, text: 'Earlier months ticked off.' }))
        }}>Everything before {formatMonthTitle(today.slice(0, 7))} is fine</button>
      )}
    </section>
  )
}
