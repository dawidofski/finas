import { useState } from 'react'
import { addDays, budgetGoal, daysBetween, daysOf, forecast, goalOf, isDaily, known, monthFacts, monthOf, savedNow, spentByDay, streak, tiltOf, weekend, weekOf } from './figures'
import { link, status, phone } from './bridge'
import { compare, endOf, startOf, total } from './periods'
import { day, sorted, type Per, type State } from './model'
import { apply, note, worthDue } from './work'
import { AskPayer } from './savings'
import { Art, Tile } from './tile'
import { unseenSince } from './wealth'
import { Back, date, eur, month, Num, Row, save, Switch, typed, weekday, type Screen } from './ui'

const Gear = ({ go }: { go: Screen['go'] }) => <button aria-label="Settings" onClick={() => go('sources')}><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2.5" /><circle cx="9" cy="17" r="2.5" /></svg></button>
export const Money = ({ s, cents, whole }: { s: State; cents: number; whole?: boolean }) => <>{s.hide ? '•••' : eur(cents, whole)}</>

function Week({ s, today }: { s: State; today: string }) {
  const spent = spentByDay(s), days = weekOf(today), H = 84
  const max = Math.max(s.goal.wd, s.goal.we, ...days.map((d) => spent.get(d) ?? 0)) * 1.24
  const y = (v: number): number => H - (v / max) * H
  return (
    <svg viewBox="0 0 320 106" width="100%" role="img" aria-label={`This week: ${days.filter((d) => d <= today).map((d) => `${weekday(d)} ${eur(spent.get(d) ?? 0)}`).join(', ')}`}>
      {days.map((d, i) => {
        const x = i * 46 + 3, v = spent.get(d) ?? 0, g = goalOf(s, d), over = v > g
        return <g key={d}><rect x={x} y={y(g)} width="38" height={H - y(g)} fill="var(--pale)" /><rect x={x} y={y(v)} width="38" height={H - y(v)} fill={d === today ? 'var(--yolk)' : over ? 'var(--clay)' : weekend(d) ? 'var(--leaf)' : 'var(--cobalt)'} />
          {over && <rect x={x} y={y(g)} width="38" height="2" fill="var(--glaze)" />}
          {v === 0 && d < today && known(s, d) && <text x={x + 19} y={H - 8} textAnchor="middle" fontSize="13" fontWeight="600" fill="var(--ink)">0 €</text>}
          <text x={x + 19} y={H + 18} textAnchor="middle" fontSize="13" fontWeight={d === today ? 700 : 400} fill={d === today ? 'var(--ink)' : 'var(--soft)'}>{weekday(d).slice(0, 3)}</text>
          {(i === 0 || i === 5) && Math.max(v, g) === g && <text x={x} y={y(g) - 5} fontSize="13" fill="var(--soft)">{eur(g, true)}</text>}</g>
      })}
    </svg>
  )
}

function Savings({ s, today, go }: Screen) {
  const f = monthFacts(s, monthOf(today), today), saved = savedNow(s, today)
  if (f.kept === null) return <div className="band"><h2>Savings start with your next income</h2><p className="sm">When the bank tells you money came in, it is counted here and you see what you are on course to keep.</p></div>
  const kept = f.kept, planned = f.planned ?? 0, diff = kept - planned
  const t = s.target, step = t ? t.cents / 12 : 1
  return (
    <div className="band"><h2 style={{ marginBottom: 2 }}>{kept >= 0 ? 'On course to keep ' : 'On course to be short by '}<Money s={s} cents={Math.abs(kept)} whole /></h2>
      <p className="sm">{Math.abs(diff) >= 100 && <><Money s={s} cents={Math.abs(diff)} whole /> {diff > 0 ? 'more than planned, from the days you stayed under.' : 'less than planned, from the days you went over.'} </>}
        {f.income !== null ? <>Counted from the <Money s={s} cents={f.income} whole /> that came in.</> : <>Nothing has come in for {month(today)} yet, so this uses your lowest recent month, <Money s={s} cents={f.counted ?? 0} whole />.</>}
        {f.unknown > 0 && ` The ${f.unknown} days before the app was counting are taken at your goal.`}</p>
      {t && saved !== null ? <>
        <div style={{ display: 'flex', gap: 2, margin: '16px 0 8px' }} aria-hidden="true">{Array.from({ length: 12 }, (_, i) => {
          const a = Math.max(0, Math.min(1, saved / step - i)), b = Math.max(0, Math.min(1, (saved + kept) / step - i))
          return <svg key={i} viewBox="0 0 60 60" style={{ flex: 1 }}><rect width="60" height="60" fill="rgba(255,255,255,.14)" /><rect width={60 * b} height="60" fill="rgba(255,255,255,.4)" />{a > 0 && <svg width={60 * a} height="60" viewBox={`0 0 ${60 * a} 60`}><Art weekend={false} ink="#1d3e9e" mid="#f2b021" ground="#fff" /></svg>}</svg>
        })}</div>
        <div className="row sm"><span><b>{t.name}</b>{saved >= t.cents ? ', reached' : kept > 0 ? `, ${Math.ceil((t.cents - saved) / kept)} ${Math.ceil((t.cents - saved) / kept) === 1 ? 'month' : 'months'} to go` : ''}</span><span className="r"><Money s={s} cents={saved} whole /> of {eur(t.cents, true)}</span></div>
        {kept > 0 && saved < t.cents && <p className="sm" style={{ marginTop: 4 }}>The lighter tiles are what this month still adds.</p>}
      </> : <button className="main" style={{ marginTop: 14 }} onClick={() => go('goal')}>Choose what you save for</button>}
    </div>
  )
}

export function Home({ s, today, go }: Screen) {
  const unseen = unseenSince(s, today)
  const st = status(), spent = spentByDay(s), v = spent.get(today) ?? 0, g = goalOf(s, today), left = g - v, n = streak(s, today, spent)
  const week = weekOf(today), sofar = week.reduce((a, d) => a + (d <= today ? spent.get(d) ?? 0 : 0), 0), goal = week.reduce((a, d) => a + goalOf(s, d), 0)
  const f = forecast(s, today, Number(st.now.slice(11, 13)))
  // Each budget is held against its own day, week, month or year. Without one, the month is shown.
  const within = (per: Per) => { const a = startOf(per, today), z = endOf(per, a); return { pays: s.pays.filter((p) => p.is === 'spend' && day(p) >= a && day(p) <= z), pace: (daysBetween(a, today) + 1) / (daysBetween(a, z) + 1) } }
  const times = { day: within('day'), week: within('week'), month: within('month'), year: within('year') }, vs = compare(s, 'week', startOf('week', today), 1, st.now, false), dw = total(vs.now.part) - total(vs.then.part)
  const mo = compare(s, 'month', startOf('month', today), 1, st.now, true), dm = total(mo.now.part) - total(mo.then.part), bills = total(s.pays.filter((p) => p.is === 'spend' && day(p) === today && !isDaily(s, p)))
  const budgets = s.cats.map((c) => ({ c, per: c.budget === null ? 'month' as const : c.per ?? 'month' })).map(({ c, per }) => ({ c, per, pace: times[per].pace, v: -times[per].pays.filter((p) => p.cat === c.id).reduce((a, p) => a + p.cents, 0) })).filter((b) => b.v > 0 || b.c.budget !== null)
  const newest = sorted(s.pays).filter((p) => p.src !== 'old').reverse().slice(0, 4)
  const hid = s.unread.filter((u) => u.hidden), odd = s.unread.filter((u) => !u.hidden)
  const due = worthDue(s, today)[0]
  const asking = s.pays.filter((p) => p.is === 'ask' || (p.is === 'spend' && p.cat === null)).length
  return (
    <>
      <div className="top"><p><b>{weekday(today)} {date(today)}</b></p><Gear go={go} /></div>
      {!st.access && <div className="note"><b>It cannot read your notifications</b><p className="sm">{st.deaf ? 'Android stopped it, and it did not start again. Turn Finance off and on in the setting.' : 'Payments are not being counted. Turn reading back on.'}</p><button onClick={() => phone.ask('access')}>Open the setting</button></div>}
      {hid[0] && <div className="note"><b>Android hid {hid.length === 1 ? 'a message' : `${hid.length} messages`} from {hid.every((u) => u.from) ? 'Google Wallet' : hid.some((u) => u.from) ? 'ING and Google Wallet' : 'ING'}</b><p className="sm">If it was a payment, it is not counted yet.</p><button onClick={() => go(`teach/${encodeURIComponent(hid[0]!.id)}`)}>Sort it out</button></div>}
      {odd.length > 0 && <div className="note"><b>{odd.every((u) => u.from) ? 'Google Wallet' : odd.some((u) => u.from) ? 'ING and Google Wallet' : 'ING'} sent {odd.length === 1 ? 'a sentence' : `${odd.length} sentences`} I do not know</b><p className="sm">Explain it once and the next one is read by itself. Until then it is not counted.</p><button onClick={() => go(`teach/${encodeURIComponent(odd[0]!.id)}`)}>Explain it</button></div>}
      <div style={{ display: 'flex', gap: 18, alignItems: 'center' }}><div style={{ flex: 'none', lineHeight: 0 }}><Tile weekend={weekend(today)} left={g > 0 ? left / g : 0} size={132} /></div>
        <div><p><Num size={left >= 100000 ? 36 : 44}><Money s={s} cents={Math.abs(left)} /></Num></p><p style={{ marginTop: 6 }}>{left >= 0 ? 'left for today' : 'over today'}</p><p className="soft sm" style={{ marginTop: 8 }}><Money s={s} cents={v} /> spent of {eur(g, true)}</p></div></div>
      <p className="soft sm" style={{ marginTop: 12 }}>{left < 0 ? 'Tomorrow starts fresh.' : n > 0 ? `Stay under and it is ${n + 1} days in a row.` : 'Stay under today to start a row.'}
        {f && left >= 0 && ` Days like this one ended under the goal ${f.under} times out of ${f.of}.`}</p>
      {bills > 0 && <p className="sm" style={{ marginTop: 6 }}>Also <b><Money s={s} cents={bills} /></b> in bills today, outside the goal.</p>}
      <div className="row"><h2>This week</h2><button className="link" onClick={() => go('goal')}>Change goals</button></div><Week s={s} today={today} />
      <p className="sm"><b><Money s={s} cents={sofar} /></b> of {eur(goal, true)} for the week.{!s.hide && vs.then.seen === vs.then.of && Math.abs(dw) >= 50 && ` ${eur(Math.abs(dw), true)} ${dw > 0 ? 'more' : 'less'} than last week by now.`} <button className="link" style={{ minHeight: 32 }} onClick={() => go('history')}>Compare</button></p>
      <div className="row"><h2>{month(today)}</h2><button className="link" onClick={() => go('stats')}>See the month</button></div>
      <p className="sm"><b><Money s={s} cents={total(mo.now.part)} /></b> spent, bills included.{!s.hide && mo.then.seen === mo.then.of && Math.abs(dm) >= 50 && ` ${eur(Math.abs(dm), true)} ${dm > 0 ? 'more' : 'less'} than last month by now.`}</p>
      <Savings s={s} today={today} go={go} />
      <div className="white"><div className="row"><h2>Budgets</h2><button className="link" onClick={() => go('cats')}>Edit</button></div>
        {budgets.length === 0 && <p className="soft">Nothing spent yet this month.</p>}
        {budgets.map(({ c, v, per, pace }) => <div key={c.id} style={{ margin: '14px 0' }}><div className="row"><span>{c.name} <span className="soft sm">{per === 'day' ? 'today' : `this ${per}`}</span></span><span className="r sm"><b><Money s={s} cents={v} whole /></b>{c.budget !== null && (v > c.budget && !s.hide ? <span style={{ color: 'var(--clay2)', fontWeight: 600 }}>, {eur(v - c.budget, true)} over</span> : <span className="soft"> of {eur(c.budget, true)}</span>)}</span></div>
          {c.budget !== null && <div className="bar" style={{ ['--c' as string]: `var(--${c.color})`, marginTop: 6 }}><i style={{ width: `${Math.min(100, c.budget > 0 ? (v / c.budget) * 100 : 100)}%` }} />{!c.fixed && per !== 'day' && <b style={{ left: `${pace * 100}%` }} />}</div>}</div>)}
        {budgets.some((b) => b.c.budget !== null && !b.c.fixed) ? <p className="soft sm">The line marks today. Left of it, you are on pace.</p> : <button className="link" onClick={() => go('cats')}>Set budgets</button>}</div>
      {due && <><h2>Was it worth it?</h2><p><b>{due.name}</b>, <Money s={s} cents={-due.cents} /> on {date(day(due))}.</p><div className="chips wrap" style={{ marginTop: 10 }}>{([['yes', 'Yes'], ['no', 'No'], ['skip', 'Skip']] as const).map(([k, t]) => <button key={k} className="chip" onClick={() => save((x) => note(x, due.id, { worth: k }))}>{t}</button>)}</div></>}
      <AskPayer s={s} go={go} />
      {unseen !== null && <><h2>Your savings are not known since {month(`${unseen}-01`)}</h2><p className="sm">Some days were missed, or a message was not read. Type what is in your accounts and it goes on from there.</p><button className="link" onClick={() => go('savings')}>Type the balances</button></>}
      {link().state === 'again' && <><h2>Trading 212 needs you</h2><p className="sm">It no longer accepts the key. The figures stay as they were.</p><button className="link" onClick={() => go('stocks')}>Connect again</button></>}
      <div className="row"><h2>Just in</h2>{asking > 0 && <span className="sm soft">{asking} to answer</span>}</div>
      {newest.length === 0 && <p className="soft">Nothing yet. The next notification of a payment shows up here.</p>}
      {newest.map((p) => <div key={p.id}><Row s={s} p={p} go={go} />
        {p.sure !== undefined && p.cat !== null && isDaily(s, p) && <div className="row" style={{ alignItems: 'center' }}><p className="sm">Filed by itself, {p.sure}% sure.</p><span className="answer"><button className="link" onClick={() => { save((x) => apply(x, `cat|${p.id}|${p.cat}`, today)); phone.untell(p.id) }}>Right</button><button className="link" onClick={() => go(`payment/${encodeURIComponent(p.id)}`)}>Change</button></span></div>}</div>)}
      <button className="link" onClick={() => go('cash')}>Add a payment</button>
    </>
  )
}

function Sliders({ s, today, goal, set }: { s: State; today: string; goal: State['goal']; set: (g: State['goal']) => void }) {
  const spent = spentByDay(s), past: string[] = []
  // The last six months: long enough to be fair, short enough to be about now.
  for (let d = addDays(today, -183); d < today; d = addDays(d, 1)) if (known(s, d)) past.push(d)
  return <>{([['wd', false, 'A weekday', 10000], ['we', true, 'A weekend day', 20000]] as const).map(([k, w, name, max]) => {
    const days = past.filter((d) => weekend(d) === w)
    const met = days.filter((d) => (spent.get(d) ?? 0) <= goal[k]).length
    return <div key={k}><div style={{ display: 'flex', gap: 16, alignItems: 'center', marginTop: 22 }}><div style={{ flex: 'none', lineHeight: 0 }}><Tile weekend={w} left={1} size={64} /></div><div style={{ flex: 1 }}><div className="row"><b>{name}</b><Num size={26}>{eur(goal[k], true)}</Num></div>
      <input type="range" min="0" max={Math.max(max, goal[k])} step="100" value={goal[k]} aria-label={name} aria-valuetext={eur(goal[k], true)} onChange={(e) => set({ ...goal, [k]: Number(e.target.value) })} /></div></div>
      {days.length >= 3 && <p className="soft sm" style={{ marginTop: 4 }}>You spend {eur(days.reduce((a, d) => a + (spent.get(d) ?? 0), 0) / days.length, true)} on average. This goal was met on {met} of {days.length} days.</p>}</div>
  })}</>
}

export function Goals({ s, today, go }: Screen) {
  const [goal, set] = useState(s.goal)
  const [name, setName] = useState(s.target?.name ?? ''), [target, setTarget] = useState(s.target ? eur(s.target.cents, true).replace(/[^\d.,]/g, '') : '')
  const [saved, setSaved] = useState(() => { const v = savedNow(s, today); return v === null ? '' : eur(v, true).replace(/[^\d.,]/g, '') })
  const b = budgetGoal(s, today), [follow, setFollow] = useState(s.follow && !!b?.goal)
  // Following the budgets the week is fixed: more for one kind of day is less for the other.
  const move = (g: State['goal']): void => {
    if (!follow || !b) return set(g)
    const w = Math.round(b.week / 100) * 100
    set(g.wd !== goal.wd ? { wd: Math.min(g.wd, Math.floor(w / 500) * 100), we: Math.max(0, Math.round((w - 5 * g.wd) / 200) * 100) } : { we: Math.min(g.we, Math.floor(w / 200) * 100), wd: Math.max(0, Math.round((w - 2 * g.we) / 500) * 100) })
  }
  const f = monthFacts({ ...s, goal }, monthOf(today), today), kept = f.planned
  const have = typed(saved), want = typed(target)
  const bad = (target !== '' && want === null) || (saved !== '' && have === null) || (want !== null && want > 0 && name.trim() === '')
  const keep = (): void => {
    const was = savedNow(s, today)
    save((x) => ({ ...x, goal, tilt: tiltOf(goal), follow: b?.goal ? follow : x.follow, target: want !== null && want > 0 ? { name: name.trim(), cents: want } : null, saved: have === null ? null : was !== null && Math.round(was / 100) === Math.round(have / 100) ? x.saved : { cents: have, month: monthOf(today) } }))
    go('home')
  }
  return (
    <><Back title="Your goals" />
      {b?.goal && <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}><div style={{ flex: 1 }}><b>Follow my budgets</b><p className="soft sm">{follow ? `They come to ${eur(b.week, true)} a week. Move a slider to divide it differently.` : `Your budgets come to ${eur(b.week, true)} a week; your goal is your own.`}</p></div><Switch on={follow} label="Follow my budgets" tap={() => { if (!follow && b.goal) set(b.goal); setFollow(!follow) }} /></div>}
      {b && !b.goal && <p className="soft sm">Once {b.missing.join(', ')} {b.missing.length === 1 ? 'has' : 'have'} a budget too, this goal can follow your budgets.</p>}
      <Sliders s={s} today={today} goal={goal} set={move} />
      <div className="row" style={{ marginTop: 24 }}><span>A week</span><b className="r">{eur(5 * goal.wd + 2 * goal.we, true)}</b></div><div className="row" style={{ marginTop: 8 }}><span>This month</span><b className="r">{eur(f.plan, true)}</b></div>
      {f.counted !== null && kept !== null && <div className="band"><h2 style={{ marginBottom: 2 }}>What that does to your savings</h2><p className="sm" style={{ marginBottom: 14 }}>{f.income !== null ? `With the ${eur(f.income, true)} that came in for ${month(today)}.` : `With ${eur(f.counted, true)}, your lowest recent month.`}</p>
        <svg viewBox="0 0 320 132" width="100%" role="img" aria-label={`Fixed costs ${eur(f.fixed, true)}, your days ${eur(f.plan, true)}, kept ${eur(kept, true)}`}>{(() => { let x = 0; const all = Math.max(f.counted, f.fixed + f.plan, 1); return ([['Fixed costs', f.fixed, 'rgba(255,255,255,.28)'], ['Your days', f.plan, '#fff'], ['Kept', Math.max(0, kept), '#f2b021']] as const).map(([t, v, c], i) => { const w = (v / all) * 320, at = x; x += w; return <g key={t}><rect x={at} width={Math.max(0, w - 2)} height="52" fill={c} /><rect y={70 + i * 22} width="12" height="12" fill={c} /><text x="20" y={81 + i * 22} fontSize="15" fill="#fff">{t}</text><text x="320" y={81 + i * 22} fontSize="15" fontWeight="700" textAnchor="end" fill="#fff">{eur(v, true)}</text></g> }) })()}</svg>
        <p style={{ marginTop: 12 }}>{kept > 0 ? <>{want !== null && have !== null && want > have && name && <>{name} in <b>{Math.ceil((want - have) / kept)} months</b>. </>}Five euros less each weekend day gets you {eur(daysOf(monthOf(today)).filter(weekend).length * 500, true)} more a month.</> : 'These goals use up all that came in. Lower one to start saving.'}</p></div>}
      <h2>Saving for something</h2><p className="soft sm">The app cannot see your savings account. Fill in what is in it now; each month's result is added.</p>
      <label className="field"><span>What for</span><input type="text" value={name} maxLength={30} onChange={(e) => setName(e.target.value)} /></label>
      <label className="field"><span>How much it costs, in €</span><input type="text" inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} /></label>
      <label className="field"><span>Saved now, in €</span><input type="text" inputMode="decimal" value={saved} onChange={(e) => setSaved(e.target.value)} /></label>
      <button className="main" style={{ width: '100%', marginTop: 22 }} disabled={bad} onClick={keep}>Save goals</button></>
  )
}

export function Setup({ s, today, go }: Screen) {
  const [goal, set] = useState(s.goal), st = status()
  const start = (): void => { save((x) => ({ ...x, set: true, goal, cover: x.cover.some((c) => c.to === null) ? x.cover : [...x.cover, { from: today, to: null }] })); phone.ask('notify'); go('home') }
  return (
    <><div className="top"><h1>Finance</h1></div>
      <p>It reads what ING tells you and keeps count. Everything stays on this phone.</p>
      <h2>1. Let it read ING's notifications</h2>
      {st.access ? <p><b>Done.</b> {st.bank ? 'The ING app is on this phone.' : 'The ING app was not found on this phone.'}</p> : <>
        <p className="soft sm">Android shows a list. Turn on Finance. Notifications of every app but ING are dropped unread. Google Wallet can be added later in Settings.</p><button className="main" style={{ marginTop: 12 }} onClick={() => phone.ask('access')}>Open the setting</button>
        <p className="soft sm" style={{ marginTop: 14 }}>If Android refuses: open App info, tap the three dots at the top, then "Allow restricted settings", and try again.</p><button className="link" onClick={() => phone.ask('info')}>App info</button></>}
      <h2>2. What would you like to spend?</h2><Sliders s={s} today={today} goal={goal} set={set} /><p className="soft sm" style={{ marginTop: 14 }}>That is {eur(5 * goal.wd + 2 * goal.we, true)} a week. Rent, bills and subscriptions are counted apart.</p>
      <button className="main" style={{ width: '100%', marginTop: 24 }} disabled={!st.access} onClick={start}>Start counting</button>
      <button className="link" style={{ marginTop: 10 }} onClick={() => go('backup')}>I have a backup</button></>
  )
}
export { day }
