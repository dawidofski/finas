import { useEffect, useState } from 'react'
import { checkEnvelope, decryptEnvelope } from '../../src/db/encryptedBackup'
import { PASSPHRASE_MESSAGES, newPassphraseProblem } from '../../src/lib/passphrase'
import { askers, change, current, phone, status } from './bridge'
import { budgetGoal, followBudgets, forecast, FORECAST_DAYS, goalOf } from './figures'
import { CATS, type Per, type State } from './model'
import { addOld, putBack, readOld } from './old'
import { addCategory } from './work'
import { BACKUP, backupText, catchUp, show } from './run'
import { Icon } from './tile'
import { Back, changeState, date, eur, save, Switch, typed, type Screen } from './ui'

export function Sources({ s, go }: Screen) {
  const st = status(), apps = askers().filter((a) => a.on), on = apps.map((a) => a.name), full = apps.filter((a) => a.pays).map((a) => a.name), rich = apps.filter((a) => a.wealth).map((a) => a.name), [no, setNo] = useState(false), [lost, setLost] = useState(false)
  useEffect(() => { const on = (e: Event): void => { if ((e as CustomEvent<[string]>).detail[0] === 'nowidget') setNo(true); if ((e as CustomEvent<[string]>).detail[0] === 'nobrowser') setLost(true) }; addEventListener('phone', on); return () => removeEventListener('phone', on) }, [])
  const one = (name: string, text: string, on: boolean, tap: () => void) => <div style={{ display: 'flex', gap: 16, alignItems: 'center', padding: '14px 0' }}><div style={{ flex: 1 }}><b>{name}</b><p className="soft sm">{text}</p></div><Switch on={on} label={name} tap={tap} /></div>
  return (
    <><Back title="Settings" /><p className="soft">Your data stays on this phone. The app goes online for one thing only: to read your Trading 212 total, if you connect it.{on.length > 0 && ` Your totals are shared with ${on.join(' and ')}.`}{full.length > 0 && ` ${full.join(' and ')} also ${full.length === 1 ? 'gets' : 'get'} every single payment.`}{rich.length > 0 && ` ${rich.join(' and ')} also ${rich.length === 1 ? 'gets' : 'get'} your savings and income.`}</p>
      {one('Read ING notifications', st.access ? `${s.wallet ? 'Only ING and Google Wallet are read.' : 'Only ING is read.'} Every other app is dropped unread.` : 'Off: payments are not being counted.', st.access, () => phone.ask('access'))}
      {one('Read Google Wallet too', !st.wallet ? 'Google Wallet was not found on this phone.' : 'For payments with your phone. When ING tells of the same one, it is counted once.', s.wallet, () => { save((x) => ({ ...x, wallet: !x.wallet })); catchUp(); changeState.on() })}
      {one('Tell me after each payment', st.tell ? 'With what is left for today.' : 'Android does not allow it yet. Tap to change that.', s.tell && st.tell, () => { if (!st.tell) { phone.ask('notify'); if (!s.tell) save((x) => ({ ...x, tell: true })) } else save((x) => ({ ...x, tell: !x.tell })) })}
      {one('Hide amounts', 'In the widget, in notifications and in the app. Open a payment to see its amount.', s.hide, () => save((x) => ({ ...x, hide: !x.hide })))}
      {one('Ask if it was worth it', 'A week after a bigger payment, on Today. Never in a notification.', s.worthOver !== null, () => save((x) => ({ ...x, worthOver: x.worthOver === null ? 3000 : null })))}
      {s.worthOver !== null && <label className="field" style={{ marginTop: 0 }}><span>For payments above, in €</span><input type="text" inputMode="decimal" defaultValue={eur(s.worthOver, true).replace(/[^\d.,]/g, '')} onChange={(e) => { const v = typed(e.target.value); if (v !== null) save((x) => ({ ...x, worthOver: v })) }} /></label>}
      <div className="white"><button className="menu" onClick={() => phone.ask('widget')}>Put the widget on the home screen</button>{no && <p className="sm">Your home screen does not take it from here. Hold an empty spot on it, choose Widgets, then Finance.</p>}<button className="menu" onClick={() => go('goal')}>Goals and savings</button><button className="menu" onClick={() => go('cats')}>Categories and budgets</button><button className="menu" onClick={() => go('savings')}>Savings by month</button><button className="menu" onClick={() => go('stocks')}>Trading 212</button><button className="menu" onClick={() => go('payers')}>Where income comes from</button><button className="menu" onClick={() => go('learned')}>What it has learned</button><button className="menu" onClick={() => go('share')}>Share totals with another app</button><button className="menu" onClick={() => go('backup')}>Backup, and payments from the web app</button></div>
      <h2>Update</h2><p className="soft sm">You have version {st.version}. Your browser downloads the newest one, because this app does not go there itself. Open the download and tap Update. Your payments stay.</p><button className="main" style={{ marginTop: 12 }} onClick={() => phone.ask('update')}>Update app</button>{lost && <p className="sm" style={{ marginTop: 8 }}>No browser was found on this phone.</p>}</>
  )
}

/** Which other apps on this phone may read the totals, and which of those the single payments too. None can until it is switched on here. */
export function Share({ s }: Screen) {
  const list = askers()
  return (
    <><Back title="Share totals" /><p className="soft">For another app on this phone, such as a widget that shows more than money. It gets nothing until you switch it on.</p>
      {list.length === 0 && <div className="band"><p><b>No app has asked yet.</b></p><p className="sm">Open the other app and connect it to Finance. It is listed here after that.</p></div>}
      {list.map((a) => <div key={a.id}><div style={{ display: 'flex', gap: 16, alignItems: 'center', padding: '14px 0' }}><div style={{ flex: 1, minWidth: 0 }}><b>{a.name}</b><p className="soft sm" style={{ overflowWrap: 'anywhere' }}>{a.id}</p></div><Switch on={a.on} label={`Share totals with ${a.name}`} tap={() => { phone.allow(a.id, !a.on); changeState.on() }} /></div>
        {a.on && <div style={{ display: 'flex', gap: 16, alignItems: 'center', padding: '0 0 14px 16px' }}><div style={{ flex: 1, minWidth: 0 }}><b>Also share single payments</b><p className="soft sm">Every payment, with the shop or person.</p></div><Switch on={a.pays} label={`Also share single payments with ${a.name}`} tap={() => { phone.allowPays(a.id, !a.pays); show(); changeState.on() }} /></div>}
        {a.on && <div style={{ display: 'flex', gap: 16, alignItems: 'center', padding: '0 0 14px 16px' }}><div style={{ flex: 1, minWidth: 0 }}><b>Also share savings and income</b><p className="soft sm">By month, with your project nicknames.</p></div><Switch on={!!a.wealth} label={`Also share savings and income with ${a.name}`} tap={() => { phone.allowWealth(a.id, !a.wealth); show(); changeState.on() }} /></div>}</div>)}
      {s.hide && <p>Hide amounts is on, so no amounts and no payments are shared.</p>}
      <h2>What it gets</h2><p>What you spent per day, week and month, your goals and budgets with their category names, income, savings, what recurring payments come to, and the date and amount of the next one.</p>
      <h2>With single payments on</h2><p>Also every payment, old ones too: when, how much, the shop, person or payer by their real name, its category, and what you said about it. Also your subscriptions and bills, and the days Finance could not see.</p>
      <h2>With savings and income on</h2><p>Also what your accounts had together at the end of each month, and what came in each month from salary, each project by its nickname, and the rest. From Trading 212: what you paid in and what it is worth, no single stock. No account names and no payers.</p>
      <h2>What it never gets</h2><p>What ING wrote, or the name of what you save for.</p>
      <p className="soft sm" style={{ marginTop: 16 }}>Finance sends this to nobody else, but the other app might go online. Only switch on one you trust.</p></>
  )
}

export function Learned({ s, today }: Screen) {
  const weeks = Object.entries(s.score).sort(([a], [b]) => (a < b ? -1 : 1)).slice(-8), pct = weeks.map(([, [n, ok]]) => Math.round((ok / n) * 100)), answered = weeks.reduce((a, [, [n]]) => a + n, 0)
  const f = forecast(s, today, Number(status().now.slice(11, 13))), g = goalOf(s, today), places = Object.entries(s.places).filter(([, v]) => v.cat !== undefined || v.mixed || v.is !== undefined)
  const nameOf = (key: string): string => s.pays.find((p) => p.key === key)?.name ?? key
  const says = (v: { cat?: string; mixed?: true; is?: string; stocks?: boolean }): string => v.stocks ? 'Goes to Trading 212, not spending' : v.cat !== undefined ? s.cats.find((c) => c.id === v.cat)?.name ?? 'A category you removed' : v.mixed ? 'Differs, so each payment is asked' : v.is === 'income' ? 'Counts as income' : v.is === 'back' ? 'Pays you back, not income' : v.is === 'own' ? 'Your own account, not counted' : 'Spending'
  const forget = (key: string) => () => save((x) => { const { [key]: _, ...rest } = x.places; return { ...x, places: rest } })
  const x = (i: number): number => 6 + (i / Math.max(1, pct.length - 1)) * 308, y = (v: number): number => 92 - v * 0.8, top = Math.max(g * 1.5, (f?.high ?? 0) * 1.2, 1)
  return (
    <><Back title="What it has learned" /><p className="soft">Worked out on this phone, from your payments and your corrections.</p>
      <h2>Guessing your categories</h2>{answered === 0 ? <p>No answers yet. Each time you tap Right or Change, this fills in.</p> : <><svg viewBox="0 0 320 100" width="100%" role="img" aria-label={`Right guesses per week: ${pct.join(', ')} percent`}><path d="M0 92H320" stroke="var(--grout)" strokeWidth="2" /><path d={pct.map((v, i) => `${i ? 'L' : 'M'}${x(i)} ${y(v)}`).join(' ')} fill="none" stroke="var(--cobalt)" strokeWidth="4" />{pct.map((v, i) => <circle key={i} cx={x(i)} cy={y(v)} r="5" fill="var(--cobalt)" />)}</svg><p><b>{pct[pct.length - 1]}% right</b> in the last week you answered, out of {weeks[weeks.length - 1]?.[1][0]}.</p></>}
      <h2>What today will probably cost</h2>{!f ? <p>It needs about {FORECAST_DAYS} days before it can say.</p> : s.hide ? <p>Amounts are hidden.</p> : <><svg viewBox="0 0 320 60" width="100%" role="img" aria-label={`Between ${eur(f.low, true)} and ${eur(f.high, true)}`}><rect y="16" width="320" height="18" fill="var(--pale)" /><rect x={(f.low / top) * 320} y="16" width={Math.max(4, ((f.high - f.low) / top) * 320)} height="18" fill="var(--cobalt)" /><rect x={(g / top) * 320} y="2" width="3" height="38" fill="var(--ink)" /><text x={(g / top) * 320 + 8} y="11" fontSize="13" fontWeight="700" fill="var(--ink)">goal {eur(g, true)}</text></svg><p>Between {eur(f.low, true)} and {eur(f.high, true)}. Of {f.of} days like today, {f.under} ended under your goal.</p></>}
      <h2>Things you taught it</h2>{places.length === 0 && s.taught.length === 0 && <p>Nothing yet.</p>}
      {places.map(([key, v]) => <div key={key} className="row" style={{ padding: '9px 0', alignItems: 'center' }}><div style={{ minWidth: 0 }}><b>{nameOf(key)}</b><p className="soft sm">{says(v)}</p></div><button className="link" onClick={forget(key)}>Forget</button></div>)}
      {s.taught.map((t) => <div key={t.re} className="row" style={{ padding: '9px 0', alignItems: 'center' }}><div style={{ minWidth: 0 }}><b>A sentence you explained</b><p className="soft sm">{s.hide ? t.said.replace(/\d/g, '•') : t.said}</p></div><button className="link" onClick={() => save((z) => ({ ...z, taught: z.taught.filter((q) => q.re !== t.re) }))}>Forget</button></div>)}</>
  )
}

export function Cats({ s, today, go }: Screen) {
  const [name, setName] = useState(''), [asking, ask] = useState<string | null>(null), fixed = CATS.map((c) => c.id)
  const put = (id: string, v: Partial<State['cats'][number]>): void => save((x) => followBudgets({ ...x, cats: x.cats.map((c) => (c.id === id ? { ...c, ...v } : c)) }, today))
  const b = budgetGoal(s, today)
  const drop = (id: string) => () => { save((x) => followBudgets({ ...x, cats: x.cats.filter((c) => c.id !== id), pays: x.pays.map((p) => (p.cat === id ? { ...p, cat: 'other', sure: undefined } : p)).map((p) => { if (p.sure !== undefined) return p; const { sure: _, ...r } = p; return r }), places: Object.fromEntries(Object.entries(x.places).map(([k, v]) => [k, v.cat === id ? { ...v, cat: 'other' } : v])) }, today)); ask(null) }
  return (
    <><Back title="Categories and budgets" /><p className="soft">Choose whether a budget is for a day, a week, a month or a year. Leave it empty for none.</p>
      {b && <div className="band"><h2 style={{ marginBottom: 4 }}>Your daily goal</h2>{b.goal === null ? <p className="sm">Stays as you set it for now. Give {b.missing.length > 3 ? `the other ${b.missing.length} everyday categories` : b.missing.join(' and ')} a budget too, 0 is fine, and it follows your budgets.</p> : s.follow ? <><p><b>{eur(s.goal.wd, true)}</b> on a weekday, <b>{eur(s.goal.we, true)}</b> on a weekend day.</p><p className="sm" style={{ marginTop: 4 }}>Your budgets come to {eur(b.week, true)} a week.{b.usual.length > 0 && ` In it is what you usually spend without a budget: ${b.usual.map((u) => `${u.name} ${eur(u.week, true)}`).join(', ')}.`}</p></> : <p className="sm">You set it yourself, so budgets do not change it.</p>}<button className="link" style={{ color: 'inherit', textDecoration: 'underline' }} onClick={() => go('goal')}>{b.goal !== null && s.follow ? 'Change the split' : 'Change your goal'}</button></div>}
      {s.cats.map((c) => <div key={c.id} style={{ padding: '16px 0', borderBottom: '3px solid var(--grout)' }}><div style={{ display: 'flex', gap: 12, alignItems: 'center' }}><Icon of={c.id} color={c.color} /><b style={{ flex: 1 }}>{c.name}</b></div><div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 10 }}><div><input type="text" inputMode="decimal" aria-label={`Budget for ${c.name}, in €`} placeholder="Budget €" defaultValue={c.budget === null ? '' : eur(c.budget, true).replace(/[^\d.,]/g, '')} onChange={(e) => { const v = typed(e.target.value); if (e.target.value.trim() === '' || v !== null) put(c.id, { budget: v }) }} onBlur={(e) => { if (e.target.value.trim() !== '' && typed(e.target.value) === null) e.target.value = c.budget === null ? '' : eur(c.budget, true).replace(/[^\d.,]/g, '') }} /></div><select aria-label={`What the ${c.name} budget is for`} value={c.per ?? 'month'} onChange={(e) => put(c.id, { per: e.target.value as Per })}><option value="day">a day</option><option value="week">a week</option><option value="month">a month</option><option value="year">a year</option></select></div>
        <div className="row" style={{ alignItems: 'center', marginTop: 8 }}><span className="sm soft">Fixed cost, outside the daily goal</span><Switch on={c.fixed} label={`${c.name} is a fixed cost`} tap={() => put(c.id, { fixed: !c.fixed })} /></div>
        {c.id !== 'other' && (asking === c.id ? <p className="sm">Its payments move to Something else. <button className="link" onClick={drop(c.id)}>Remove {c.name}</button><button className="link" onClick={() => ask(null)}>Keep it</button></p> : <button className="link sm" onClick={() => ask(c.id)}>Remove</button>)}</div>)}
      <label className="field"><span>New category</span><input type="text" value={name} maxLength={24} onChange={(e) => setName(e.target.value)} /></label><button className="main" style={{ marginTop: 12 }} disabled={name.trim() === '' || s.cats.some((c) => c.name.toLowerCase() === name.trim().toLowerCase())} onClick={() => { save((x) => addCategory(x, name).state); setName('') }}>Add it</button>
      {fixed.some((id) => !s.cats.some((c) => c.id === id)) && <button className="link" style={{ display: 'block', marginTop: 12 }} onClick={() => save((x) => ({ ...x, cats: [...x.cats, ...CATS.filter((c) => !x.cats.some((y) => y.id === c.id))] }))}>Bring back the ones that came with the app</button>}</>
  )
}

export function Backup({ s, today, go }: Screen) {
  const [pass, setPass] = useState(''), [twice, setTwice] = useState(''), [file, setFile] = useState<string | null>(null), [open, setOpen] = useState(''), [said, say] = useState(''), [busy, setBusy] = useState(false), [take, setTake] = useState<{ text: string; do: () => void } | null>(null)
  useEffect(() => { const on = (e: Event): void => { const [what, data] = (e as CustomEvent<[string, string]>).detail; if (what === 'file') { setFile(data); say('') } if (what === 'saved') { change((x) => ({ ...x, backedUp: today })); say('Backup saved. The same file is written over once a day from now on.') } if (what === 'once') say('Backup saved. This folder does not let the app write to it again, so save one yourself now and then, or choose a folder on the phone.'); if (what === 'failed') say(data) }; addEventListener('phone', on); return () => removeEventListener('phone', on) }, [today])
  const problem = newPassphraseProblem(pass, twice)
  const write = async (p: string): Promise<void> => { setBusy(true); try { if (current().pass !== p) save((x) => ({ ...x, pass: p })); phone.saveFile('finance-backup.finbak', await backupText(current())) } finally { setBusy(false) } }
  const read = async (): Promise<void> => {
    setBusy(true); say('')
    try {
      let b: unknown = JSON.parse(file ?? '')
      if ((b as { format?: string }).format === 'finance-encrypted') { const c = checkEnvelope(b); if (!c.ok) return say(c.detail); const o = await decryptEnvelope(c.envelope, open); if (!o.ok) return say(o.detail); b = o.bundle }
      const mine = b as { format?: string; on?: string; state?: State }
      if (mine.format === BACKUP && mine.state?.v === 1) {
        const st = mine.state, back = (): void => { save((x) => putBack(x, st, mine.on ?? today, today, x.pass ?? open)); phone.stocksWhole(); go('home') }
        return setTake({ text: `This backup has ${st.pays.length} payments. It replaces everything in the app now (${s.pays.length} payments).`, do: back })
      }
      const old = readOld(b)
      if (!old.ok) return say(old.why)
      setTake({ text: `${old.pays.length} payments from ${date(old.from)} ${old.from.slice(0, 4)} to ${date(old.to)} ${old.to.slice(0, 4)}. ${old.balances.length > 0 ? 'The balances in it go to Savings, where you choose which accounts count. ' : ''}They are added to what is here; days the app counted itself stay as they are.`, do: () => { save((x) => addOld(x, old)); go('home') } })
    } catch { say('This file is not a backup from this app or the web app.') } finally { setBusy(false) }
  }
  return (
    <><Back title="Backup" /><p className="soft">Everything is only on this phone. Without a backup it is gone if the phone breaks or the app is removed.</p>
      <h2>Save a backup</h2>{s.pass === null ? <><label className="field"><span>Choose a passphrase</span><input type="password" autoComplete="off" value={pass} onChange={(e) => setPass(e.target.value)} /></label><label className="field"><span>The same again</span><input type="password" autoComplete="off" value={twice} onChange={(e) => setTwice(e.target.value)} /></label>{pass !== '' && twice !== '' && problem && <p className="sm" style={{ marginTop: 8 }}>{PASSPHRASE_MESSAGES[problem]}</p>}<p className="soft sm" style={{ marginTop: 8 }}>The file cannot be opened without it, and nobody can recover it for you.</p></> : <p>{s.backedUp ? `Last saved on ${date(s.backedUp)}.` : 'Not saved to a file yet.'} <button className="link" onClick={() => save((x) => ({ ...x, pass: null }))}>Change the passphrase</button></p>}
      <button className="main" style={{ marginTop: 12 }} disabled={busy || (s.pass === null && problem !== null)} onClick={() => void write(s.pass ?? pass)}>Save to a file</button>
      <h2>Bring one in</h2><p className="soft sm">A backup of this app, or of the web app: that brings your earlier payments along, once.</p><button className="main" style={{ marginTop: 12 }} disabled={busy} onClick={() => { setTake(null); setFile(null); phone.openFile() }}>Choose the file</button>
      {file !== null && !take && <>{/"finance-encrypted"/.test(file.slice(0, 200)) && <label className="field"><span>Its passphrase</span><input type="password" autoComplete="off" value={open} onChange={(e) => setOpen(e.target.value)} /></label>}<button className="main" style={{ marginTop: 12 }} disabled={busy} onClick={() => void read()}>Open it</button></>}
      {take && <div className="note"><p>{take.text}</p><button onClick={take.do}>Yes, bring it in</button><button onClick={() => setTake(null)}>No</button></div>}
      {busy && <p style={{ marginTop: 12 }}>One moment.</p>}{said && <p role="status" style={{ marginTop: 12 }}>{said}</p>}</>
  )
}
