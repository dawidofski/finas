import { useState } from 'react'
import { type Account, type Payment, type State } from './model'
import { Back, Chip, date, eur, month, Num, save, Switch, typed, type Go, type Screen, inCurrency } from './ui'
import { status } from './bridge'
import { estimatedSince, labelOf, latest, nickname, projects, setLabel, typeBalance, unlabelled, unseenSince, wealthOf, type Wealth } from './wealth'

const said = (d: string, today: string): string => `${date(d)}${d.slice(0, 4) === today.slice(0, 4) ? '' : ` ${d.slice(0, 4)}`}`
const HOW = { balance: 'from the bank', entered: 'you typed it', estimated: 'estimated' }
const when = (at: string, today: string): string => `${said(at.slice(0, 10), today)} at ${at.slice(11)}`

/** A bar is what was put aside: cash, and on top of it what was paid into Trading 212. The line is what the account there was worth, which is the market's doing. */
function Chart({ s, today }: { s: State; today: string }) {
  const all = wealthOf(s, today), begin = all.findIndex((r) => r.savingsCents !== null || r.investedValueCents !== null), l = all.slice(Math.max(0, begin)).slice(-12), unseen = unseenSince(s, today), whole = [...l].reverse(), last = whole.find((r) => r.putAsideCents !== null) ?? whole.find((r) => r.savingsCents !== null), worth = whole.find((r) => r.investedValueCents !== null), since = estimatedSince(s, all)
  if (l.length === 0) return <p className="soft">{s.balances.length > 0 ? 'The first month shows here once it has ended.' : 'Type what is in each account, once. Each month that ends is added here.'}</p>
  const euro = !l.some((r) => r.investedCurrency !== null && r.investedCurrency !== 'EUR'), line = (r: Wealth): number | null => (euro ? r.investedValueCents : null), paid = (r: Wealth): number => (r.putAsideCents === null ? 0 : Math.max(0, r.investedPaidInCents ?? 0))
  const top = Math.max(1, ...l.map((r) => Math.max(0, r.savingsCents ?? 0) + paid(r)), ...l.map((r) => line(r) ?? 0)), w = 320 / Math.max(l.length, 6), y = (v: number): number => 91 - (Math.max(0, v) / top) * 86, x = (i: number): number => i * w + w * 0.4
  const name = (r: Wealth): string => month(`${r.month}-01`), money = (v: number | null, c: string | null = null): string => (v === null ? 'not known' : s.hide ? 'hidden' : inCurrency(v, c)), show = (v: number, c: string | null = null): string => (s.hide ? '•••' : inCurrency(v, c)), stocks = l.some((r) => r.investedCurrency !== null)
  return (
    <>{last && last.savingsCents !== null && <><p className="soft sm">{last.putAsideCents === null ? 'In your cash accounts' : 'Put aside'}</p><p><Num size={34}>{s.hide ? '•••' : eur(last.putAsideCents ?? last.savingsCents, true)}</Num></p><p className="soft sm" style={{ margin: '6px 0 0' }}>End of {name(last)}, {last.how === 'estimated' && since ? `estimated since ${said(since, today)}` : last.how && HOW[last.how]}.</p></>}
      {worth && worth.investedValueCents !== null && worth.investedValueAt !== null && <p style={{ marginTop: 10 }}>Trading 212 was worth <b>{show(worth.investedValueCents, worth.investedCurrency)}</b><span className="soft sm"> on {when(worth.investedValueAt, today)}</span></p>}
      <svg style={{ marginTop: 14 }} viewBox="0 0 320 112" width="100%" role="img" aria-label={`By month: ${l.map((r) => `${name(r)} cash ${money(r.savingsCents)}${stocks ? `, paid into Trading 212 ${money(r.investedPaidInCents, r.investedCurrency)}, worth there ${money(r.investedValueCents, r.investedCurrency)}` : ''}`).join('; ')}`}>
        {l.map((r, i) => { const v = r.savingsCents, h = y(v ?? 0), up = y((v ?? 0) + paid(r)); return <g key={r.month}>{v === null ? <text x={x(i)} y={y(line(r) ?? 0) > 60 && line(r) !== null ? 40 : 86} textAnchor="middle" fontSize="15" fill="var(--soft)">?</text> : <><rect x={i * w + 1} y={Math.min(89, h)} width={w * 0.8 - 2} height={Math.max(2, 90 - h)} fill={r.how === 'estimated' ? 'var(--pale)' : 'var(--cobalt)'} stroke="var(--cobalt)" strokeWidth="2" />{h - up > 3 && <rect x={i * w} y={up} width={w * 0.8} height={h - up - 2} fill="var(--yolk)" />}</>}<text x={x(i)} y="108" textAnchor="middle" fontSize="12" fill="var(--soft)">{name(r).slice(0, 3)}</text></g> })}
        {l.map((r, i) => { const v = line(r), q = l[i - 1], b = q ? line(q) : null; return v === null ? null : <g key={r.month}>{b !== null && <path d={`M${x(i - 1)} ${y(b)}L${x(i)} ${y(v)}`} stroke="var(--clay2)" strokeWidth="3" />}<circle cx={x(i)} cy={y(v)} r="5" fill="var(--clay2)" stroke="var(--wall)" strokeWidth="2" /></g> })}</svg>
      <p className="soft sm">{(stocks && euro ? [['cobalt', 'Cash'], ['yolk', 'Paid into Trading 212'], ['clay2', 'What Trading 212 is worth']] : []).map(([c, t]) => <span key={c} style={{ display: 'inline-block', marginRight: 14 }}><i style={{ display: 'inline-block', width: 11, height: 11, background: `var(--${c})`, borderRadius: c === 'clay2' ? 6 : 0, marginRight: 6 }} />{t}</span>)}{!euro && 'Trading 212 is not in euros, so it is left out of the bars. '}{l.some((r) => r.how === 'estimated') && 'Pale: estimated. '}{l.some((r) => r.savingsCents === null) && 'Question mark: not known.'}</p>
      {unseen !== null && <p style={{ marginTop: 8 }}><b>Not known since {month(`${unseen}-01`)}:</b> some days were missed, or a message was not read. Type what is in your accounts now and it goes on from there.</p>}
      {since && <p className="soft sm" style={{ marginTop: 8 }}>An estimate drifts: interest, and anything ING does not send a message about, is not in it. Type a balance whenever you like to put it right.</p>}
      <details style={{ marginTop: 12 }}><summary className="link">Month by month</summary>{whole.map((r) => <div key={r.month} style={{ padding: '10px 0', borderBottom: '3px solid var(--grout)' }}><b>{name(r)} {r.month.slice(0, 4)}</b>
        {([['Put aside', stocks ? r.putAsideCents : undefined, 'EUR'], ['Cash', r.savingsCents, 'EUR'], ['Paid into Trading 212', stocks ? r.investedPaidInCents : undefined, r.investedCurrency], ['Worth at Trading 212', stocks ? r.investedValueCents : undefined, r.investedCurrency]] as const).map(([t, v, c]) => v === undefined ? null : <div key={t} className="row sm"><span className="soft">{t}</span><span>{v === null ? 'not known' : show(v, c)}</span></div>)}</div>)}</details></>
  )
}

function One({ s, a, today }: { s: State; a: Account; today: string }) {
  const [text, setText] = useState(''), [on, setOn] = useState(today), [sure, setSure] = useState(false), cents = typed(text), b = latest(s, a.id)
  const put = (v: Partial<Account>): void => save((x) => ({ ...x, accounts: x.accounts.map((y) => (y.id === a.id ? { ...y, ...v } : y)) }))
  return (
    <div style={{ padding: '16px 0', borderBottom: '3px solid var(--grout)' }}>
      <div className="row" style={{ alignItems: 'center' }}><div style={{ minWidth: 0 }}><b>{a.name}</b><p className="soft sm">{b ? `${s.hide ? '•••' : eur(b.cents)} on ${said(b.date, today)}${b.bank ? ', from the bank' : ''}` : 'No balance yet'}</p></div><Switch on={a.counts} label={`${a.name} counts as savings`} tap={() => put({ counts: !a.counts })} /></div>
      <form style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 10 }} onSubmit={(e) => { e.preventDefault(); if (cents !== null && on !== '' && on <= today) { save((x) => typeBalance(x, a.id, on, cents, on === today ? status().now.slice(11) : undefined)); setText('') } }}>
        <input type="text" inputMode="decimal" aria-label={`Balance of ${a.name}, in €`} placeholder="Balance €" value={text} onChange={(e) => setText(e.target.value)} /><input type="date" aria-label={`Day of the balance of ${a.name}`} max={today} value={on} onChange={(e) => setOn(e.target.value)} />
        {text !== '' && <button className="main" type="submit" style={{ gridColumn: '1 / 3' }} disabled={cents === null || on === '' || on > today}>Save balance</button>}</form>
      <div className="row" style={{ alignItems: 'center', marginTop: 6 }}><Chip on={!!a.main} tap={() => save((x) => ({ ...x, accounts: x.accounts.map((y) => { const { main: _, ...r } = y; return y.id === a.id && !y.main ? { ...r, main: true as const } : r }) }))}>My everyday account</Chip>
        <span style={{ display: 'flex', gap: 14 }}>{b && !b.bank && <button className="link sm" onClick={() => save((x) => ({ ...x, balances: x.balances.filter((y) => y.bank || y.acc !== b.acc || y.date !== b.date) }))}>Undo {said(b.date, today)}</button>}{!sure && <button className="link sm" onClick={() => setSure(true)}>Remove</button>}</span></div>
      {sure && <p className="sm">Its balances go too. <button className="link" onClick={() => save((x) => ({ ...x, accounts: x.accounts.filter((y) => y.id !== a.id), balances: x.balances.filter((y) => y.acc !== a.id) }))}>Remove {a.name}</button><button className="link" onClick={() => setSure(false)}>Keep it</button></p>}
    </div>
  )
}

export function Savings({ s, today, go }: Screen) {
  const [name, setName] = useState(''), who = name.trim(), taken = s.accounts.some((a) => a.name.toLowerCase() === who.toLowerCase()), main = s.accounts.some((a) => a.main && a.counts)
  return (
    <><Back title="Savings" /><Chart s={s} today={today} />
      <h2>Your accounts</h2><p className="soft sm">Type what is in each one, once. From then on the app works it out from money in and out. The switch says which ones count.</p>
      {s.accounts.map((a) => <One key={a.id} s={s} a={a} today={today} />)}
      {s.accounts.length > 0 && !main && <p className="sm" style={{ marginTop: 12 }}>Mark the account your ING payments come from as your everyday account and let it count. Without it nothing can be worked out after the balance you typed.</p>}
      <form onSubmit={(e) => { e.preventDefault(); if (who === '' || taken) return; save((x) => ({ ...x, accounts: [...x.accounts, { id: `own.${Date.now()}`, name: who, counts: true, ...(x.accounts.some((a) => a.main) ? {} : { main: true as const }) }] })); setName('') }}>
        <label className="field"><span>Add an account</span><input type="text" value={name} maxLength={30} placeholder="A name for it" onChange={(e) => setName(e.target.value)} /></label><button className="main" type="submit" style={{ marginTop: 12 }} disabled={who === '' || taken}>Add it</button></form>
      <h2>Stocks</h2><p className="soft sm">{s.stocks ? 'What you paid into Trading 212, and what it is worth, are in the figures above.' : 'What you have at Trading 212 can be read once a day.'}</p><button className="link" onClick={() => go('stocks')}>{s.stocks ? 'Open Trading 212' : 'Connect Trading 212'}</button>
      <h2>Earlier months</h2><p className="soft sm">A backup of the web app has the balances from your statements. Bringing it in again replaces what came from it before, and leaves the rest.</p><button className="link" onClick={() => go('backup')}>Open Backup</button></>
  )
}

/** Where a payer's money comes from, or, for one payment that differs, where that one does. */
export function Label({ s, p, only = false }: { s: State; p: Payment; only?: boolean }) {
  const [name, setName] = useState<string | null>(null), now = only ? p.label ?? null : s.labels[p.key] ?? null
  const say = (l: string): void => save((x) => setLabel(x, p.id, l, only)), nick = name === null ? null : nickname(name, p.name)
  return (
    <><div className="chips wrap">{([['salary', 'Salary'], ...projects(s).map((l) => [l, l.slice(8)]), ['other', 'Other']] as [string, string][]).map(([l, t]) => <Chip key={l} on={now === l} tap={() => say(l)}>{t}</Chip>)}{name === null && <button className="chip new" onClick={() => setName('')}>+ New project</button>}</div>
      {name !== null && <form onSubmit={(e) => { e.preventDefault(); if (nick) { say(`project:${nick}`); setName(null) } }}><label className="field"><span>Nickname of the project</span><input type="text" autoFocus value={name} maxLength={20} enterKeyHint="done" onChange={(e) => setName(e.target.value)} /></label>
        <p className="soft sm" style={{ marginTop: 6 }}>{name.trim() !== '' && !nick ? 'That gives the real name away. Choose a neutral one.' : 'Neutral, not the name of the site or channel: other apps may see it.'}</p>
        <div style={{ display: 'flex', gap: 16, marginTop: 10, alignItems: 'center' }}><button className="main" type="submit" disabled={!nick}>Use it</button><button className="link" type="button" onClick={() => setName(null)}>Cancel</button></div></form>}</>
  )
}
/** On a payment of income: the payer's label, and a way to set this one apart. */
export function From({ s, p }: { s: State; p: Payment }) {
  const [apart, setApart] = useState(p.label !== undefined)
  return (
    <><h2>Where does it come from?</h2><Label key={String(apart)} s={s} p={p} only={apart} />
      <p className="sm soft" style={{ marginTop: 10 }}>{apart ? 'Only for this payment.' : `Every payment from ${p.name} follows this answer.`}</p>
      <button className="link sm" onClick={() => { if (apart) save((x) => setLabel(x, p.id, null, true)); setApart(!apart) }}>{apart ? 'Follow the payer again' : 'This one is different'}</button></>
  )
}

export function Payers({ s, go }: Screen) {
  const by = new Map<string, Payment>()
  for (const p of [...s.pays].sort((a, b) => (a.at < b.at ? 1 : -1))) if (p.is === 'income' && !by.has(p.key)) by.set(p.key, p)
  const all = [...by.values()].sort((a, b) => Number(s.labels[a.key] !== undefined) - Number(s.labels[b.key] !== undefined))
  return (
    <><Back title="Where income comes from" /><p className="soft">Say once for each payer. It counts for everything they paid and will pay.</p>
      {all.length === 0 && <p style={{ marginTop: 16 }}>No income yet. A payer shows up here with the first payment.</p>}
      {all.map((p) => <div key={p.key} style={{ padding: '16px 0', borderBottom: '3px solid var(--grout)' }}><button className="link" style={{ textAlign: 'left' }} onClick={() => go(`payment/${encodeURIComponent(p.id)}`)}>{p.name}</button><Label s={s} p={p} /></div>)}</>
  )
}

/** On Today: a payer nobody has named a source for. */
export function AskPayer({ s, go }: { s: State; go: Go }) {
  const l = unlabelled(s), p = l[0]
  if (!p || labelOf(s, p) !== null) return null
  return <><div className="row"><h2>Where does this income come from?</h2>{l.length > 1 && <button className="link" onClick={() => go('payers')}>All {l.length}</button>}</div><p style={{ marginBottom: 10 }}><b>{p.name}</b></p><Label key={p.key} s={s} p={p} /></>
}
