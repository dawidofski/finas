import { useEffect, useState } from 'react'
import { link, phone } from './bridge'
import { catchUp } from './run'
import { answerMove, toAnswer } from './stocks'
import { Back, changeState, Chip, date, inCurrency, Num, save, type Screen } from './ui'

const NO: Record<string, string> = {
  key: 'Trading 212 does not know this key and secret. Copy both again.', permission: 'Trading 212 refused it. The key needs Account data and History, Transactions. If it is limited to certain IP addresses, make one that is unrestricted.',
  busy: 'Trading 212 asks to wait. Try again in a minute.', net: 'Trading 212 could not be reached. Is the phone online?', odd: 'Trading 212 gave an answer this app does not understand. Nothing was kept.', keystore: 'This phone could not lock the key away, so it was not kept.',
}

/** The link with Trading 212. A key typed here goes straight to the phone's keystore; this page never gets it back. */
export function Invested({ s }: Screen) {
  const l = link(), [key, setKey] = useState(''), [secret, setSecret] = useState(''), [busy, setBusy] = useState(false), [no, setNo] = useState<string | null>(null), [sure, setSure] = useState(false), last = s.stocks?.values[s.stocks.values.length - 1], ask = toAnswer(s)
  useEffect(() => { const on = (e: Event): void => { const [what, how] = (e as CustomEvent<[string, string]>).detail; if (what !== 'stocks') return; setBusy(false); setNo(how === 'ok' ? null : how); if (how === 'ok') { setKey(''); setSecret('') } changeState.on() }; addEventListener('phone', on); return () => removeEventListener('phone', on) }, [])
  const money = (c: number, cur: string): string => (s.hide ? '•••' : inCurrency(c, cur)), forget = (all: boolean): void => { catchUp(); phone.stocksForget(); if (all) save((x) => ({ ...x, stocks: null })); setSure(false); changeState.on() }
  return (
    <><Back title="Trading 212" />
      {last && s.stocks && <><p className="soft sm">Worth, stocks and cash there together</p><p><Num size={34}>{money(last.cents, s.stocks.currency)}</Num></p><p className="soft sm" style={{ marginTop: 6 }}>Read on {date(last.at.slice(0, 10))} at {last.at.slice(11)}.{s.stocks.currency !== 'EUR' && ' It is not in euros, so it is shown as it is and not added to your savings.'}</p></>}
      {l.state === 'on' && <p style={{ marginTop: 14 }}><b>Connected.</b> {l.ok ? 'It is read once a day, and once more late on the last day of a month.' : 'The first figures come in about a minute, when the phone is online.'}</p>}
      {l.state === 'again' && <div className="band" style={{ marginTop: 14 }}><p><b>Connect again</b></p><p className="sm">{l.why === 'keystore' ? 'The phone can no longer open the key.' : NO[l.why] ?? 'Trading 212 no longer accepts the key.'} The figures stay as they were.</p></div>}
      {ask.map((m) => <div key={m.id}><h2>What was this at Trading 212?</h2><p>{money(m.cents, m.currency)}{m.on !== '' && ` on ${date(m.on)} ${m.on.slice(0, 4)}`}. Until you say, what you paid in is not known from then on.</p><div className="chips wrap" style={{ marginTop: 10 }}>{([[1, 'I paid it in'], [-1, 'I took it out'], [0, 'Neither']] as const).map(([v, t]) => <Chip key={v} on={false} tap={() => save((x) => answerMove(x, m.id, v))}>{t}</Chip>)}</div></div>)}
      {l.state !== 'on' && <><h2>{l.state === 'again' ? 'A new key' : 'Connect'}</h2>
        <ol className="steps" style={{ paddingLeft: 20 }}><li>In Trading 212: menu, Settings, API (Beta), Generate API key.</li><li>Switch on <b>Account data</b> and <b>History, Transactions</b>.</li><li>Leave <b>Orders, Execute</b> and <b>Pies, Write</b> off.</li><li>Choose unrestricted IP access: a phone's address keeps changing.</li></ol>
        <p className="sm" style={{ marginTop: 10 }}>This app cannot see which permissions a key has, so check them yourself.</p>
        <form autoComplete="off" onSubmit={(e) => { e.preventDefault(); if (busy || !key.trim() || !secret.trim()) return; setBusy(true); setNo(null); phone.stocksConnect(key, secret) }}>
          <label className="field"><span>API key</span><input type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} /></label><label className="field"><span>API secret</span><input type="password" autoComplete="off" value={secret} onChange={(e) => setSecret(e.target.value)} /></label>
          {no && <p role="alert" style={{ marginTop: 12 }}>{NO[no] ?? NO.odd}</p>}<button className="main" type="submit" style={{ marginTop: 14, width: '100%' }} disabled={busy || !key.trim() || !secret.trim()}>{busy ? 'Trying it…' : 'Connect'}</button></form></>}
      <h2>What it does</h2><p>It reads two things: what the account is worth, and money paid in or taken out. It cannot buy, sell or move anything, and keeps no list of your stocks.</p><p className="soft sm" style={{ marginTop: 8 }}>The key is locked by this phone, sent to Trading 212 and nobody else, and is not in your backup.</p>
      {(l.state !== 'none' || s.stocks) && (sure ? <div style={{ marginTop: 20 }}><p>To end the key itself, delete it in Trading 212 too.</p>{l.state !== 'none' && <button className="link" onClick={() => forget(false)}>Forget the key, keep the figures</button>}<br /><button className="link" onClick={() => forget(true)}>{l.state !== 'none' ? 'Forget both' : 'Remove the figures'}</button><br /><button className="link" onClick={() => setSure(false)}>Cancel</button></div> : <button className="link" style={{ marginTop: 20 }} onClick={() => setSure(true)}>Disconnect</button>)}</>
  )
}
