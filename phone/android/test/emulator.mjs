// Runs the real app in an emulator, with Android's shell standing in for the bank. usage: node emulator.mjs <app.apk> <test.apk> <out dir>
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
const [app, test, out] = process.argv.slice(2), me = 'io.github.dawidofski.finas', bank = `${me}/${me}.Listener`
const adb = (...a) => execFileSync('adb', a, { encoding: 'utf8', maxBuffer: 5e7 })
const sh = (c) => adb('shell', c), wait = (ms) => new Promise((r) => setTimeout(r, ms))
const raw = (...a) => execFileSync('adb', ['exec-out', ...a], { maxBuffer: 5e7 })
const shot = async (n) => { await wait(1500); writeFileSync(`${out}/${n}.png`, raw('screencap', '-p')) }
const state = () => { const t = sh(`run-as ${me} cat files/state.json 2>/dev/null || true`); return t.startsWith('{') ? JSON.parse(t) : null }
const post = (id, title, text) => sh(`cmd notification post -S bigtext -t '${title}' '${id}' '${text}' > /dev/null`)
const wallet = (title, text) => sh(`am broadcast -f 32 -n ${me}.test/${me}.Wallet --es title '${title}' --es text '${text}' > /dev/null`)
const reader = (more = '') => { const t = sh(`am broadcast -f 32 -n ${me}.test/${me}.Reader ${more}`), m = /data="(.*)"/s.exec(t), [status, json] = (m?.[1] ?? t).split('~'); return { status, json: json?.startsWith('{') ? JSON.parse(json) : null, raw: t } }
/** What the other app gets at a path that has rows: how the answer is, what is said about it, and the rows. */
const rows = (path, more = '') => { const t = sh(`am broadcast -f 32 -n ${me}.test/${me}.Reader --es path '${path}' ${more}`), l = (/data="(.*)"/s.exec(t)?.[1] ?? t).split('~'), all = []; for (let i = 0; i + 2 < l.length; i += 3) all.push({ status: l[i], json: l[i + 1].startsWith('{') ? JSON.parse(l[i + 1]) : null, at: Number(l[i + 2]) }); return { status: all[0]?.status, head: all[0]?.json, items: all.slice(1), raw: t } }
const fail = (m) => { throw new Error(m) }
const ok = (m, b) => { if (!b) fail(m); console.log('ok   ' + m) }
const until = async (m, f, s = 25) => { let last; for (let i = 0; i < s * 2; i++) { try { last = await f(); if (last) { console.log('ok   ' + m); return last } } catch (e) { last = e } await wait(500) } fail(`${m} (${last})`) }
const tells = () => sh('dumpsys notification --noredact').split('NotificationRecord(').filter((r) => r.includes(`pkg=${me} `)).join('\n')
let port = 9400
/** Runs a script in the page on screen. */
async function page(code) {
  const pid = sh(`pidof ${me}`).trim().split(' ')[0]
  adb('forward', `tcp:${++port}`, `localabstract:webview_devtools_remote_${pid}`)
  const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json()
  const t = list.find((x) => x.type === 'page' && x.url.startsWith('https://finance.invalid/') && !x.url.includes('?quiet')) ?? fail('no page: ' + JSON.stringify(list))
  const ws = new WebSocket(`ws://127.0.0.1:${port}${new URL(t.webSocketDebuggerUrl).pathname}`)
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = () => j(new Error('devtools refused')) })
  const answer = await new Promise((r) => { ws.onmessage = (m) => r(JSON.parse(m.data)); ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: code, awaitPromise: true, returnByValue: true } })) })
  ws.close()
  if (answer.result?.exceptionDetails) fail(answer.result.exceptionDetails.exception?.description ?? 'page error')
  return answer.result?.result?.value
}
const press = (t) => page(`(()=>{const e=[...document.querySelectorAll('button,a')].find(e=>e.innerText.trim()===${JSON.stringify(t)}&&!e.disabled);if(!e)throw new Error('no '+${JSON.stringify(t)}+' in: '+document.body.innerText.slice(0,600));e.click()})()`)
/** Taps a switch, once it is there. */
const flick = (label) => page(`(async()=>{for(let i=0;i<50;i++){const e=document.querySelector('[aria-label="${label}"]');if(e)return e.click();await new Promise(r=>setTimeout(r,200))}throw new Error('no switch ${label} in: '+document.body.innerText.slice(0,300))})()`)
const words = () => page('document.body.innerText')
/** Taps something outside the page, by the words on it. */
async function tap(re) {
  for (let i = 0; i < 5; i++) {
    sh('uiautomator dump /sdcard/u.xml > /dev/null 2>&1 || true')
    const x = sh('cat /sdcard/u.xml'), n = [...x.matchAll(/<node [^>]*>/g)].map((m) => m[0]).find((v) => re.test(/ text="([^"]*)"/.exec(v)?.[1] ?? '') || re.test(/content-desc="([^"]*)"/.exec(v)?.[1] ?? ''))
    if (n) { const [, a, b, c, d] = /bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(n).map(Number); sh(`input tap ${(a + c) / 2} ${(b + d) / 2}`); return true }
    await wait(800)
  }
  return false
}
const launch = () => sh(`am start -W -n ${me}/.Main > /dev/null`), home = () => sh('input keyevent HOME')

try {
  adb('install', '-r', app); adb('install', '-r', test)
  const wants = /requested permissions:([\s\S]*?)install permissions:/.exec(sh(`dumpsys package ${me}`))?.[1] ?? ''
  ok('it asks for four permissions and no more', [...new Set([...wants.matchAll(/android\.permission\.(\w+)/g)].map((m) => m[1]))].sort().join() === 'ACCESS_NETWORK_STATE,INTERNET,POST_NOTIFICATIONS,RECEIVE_BOOT_COMPLETED')
  // What the first version left on the phone: its notifications, in a table without the column that says who sent them.
  sh(`run-as ${me} mkdir -p databases`)
  sh(`run-as ${me} sqlite3 databases/notices "CREATE TABLE notice (n INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE NOT NULL, ms INTEGER NOT NULL, title TEXT NOT NULL, text TEXT NOT NULL); CREATE TABLE tap (n INTEGER PRIMARY KEY AUTOINCREMENT, what TEXT NOT NULL); INSERT INTO notice VALUES (1,'v1',${Date.now() - 864e5},'Aviso','Hola'); PRAGMA user_version=1;"`)
  sh(`pm grant ${me}.test android.permission.POST_NOTIFICATIONS`); sh(`pm grant ${me} android.permission.POST_NOTIFICATIONS`); adb('logcat', '-c')

  launch(); await until('the page opens from inside the app', async () => (await words()).includes('Start counting'))
  ok('its fonts load', await page('document.fonts.ready.then(()=>document.fonts.check("16px Asap")&&[...document.fonts].some(f=>f.status==="loaded"))'))
  ok('it can reach nothing outside', await page('fetch("https://example.com").then(()=>false,()=>true)'))
  ok('it cannot start without access', await page('[...document.querySelectorAll("button")].find(b=>b.innerText==="Start counting").disabled'))
  await shot('1-setup')
  post('early', 'Compra', 'Compra de 1,00 € en ANTES')
  sh(`cmd notification allow_listener ${bank}`)
  await until('it notices the access by itself', async () => (await words()).includes('Done.'))
  await press('Start counting'); await until('a payment from before is there', async () => state()?.set && state().pays.some((p) => p.name === 'ANTES'))

  home(); await wait(1500)
  post('one', 'Compra', 'Compra de 12,50 € en SUPER PLAZA'); post('two', 'Bizum recibido', 'Persona Ejemplo te ha enviado 15,00 €')
  await until('with the app closed, payments are read', () => { const l = state().pays; return l.length === 3 && l.some((p) => p.cents === -1250 && p.cat === 'food') && l.some((p) => p.is === 'ask') })
  await until('it says what is left today', () => /left today/.test(tells()))
  let pressed = false
  for (let i = 0; i < 4 && !pressed; i++) {
    sh('cmd statusbar expand-notifications'); await wait(5000); await shot('2-shade'); pressed = await tap(/^income$/i)
    for (let k = 0; k < 2 && !pressed; k++) { await tap(/^expand$/i); await wait(2000); pressed = await tap(/^income$/i) }
    if (!pressed) { sh('cmd statusbar collapse'); await wait(1500) }
  }
  ok('the notification has a button to answer with', pressed)
  await until('an answer on the notification is remembered', () => state().pays.some((p) => p.is === 'income' && p.cents === 1500))
  sh('cmd statusbar collapse')
  ok('only one of them says what is left today', (tells().match(/left today/g) ?? []).length > 0 && tells().split('pkg=').filter((r) => /left today/.test(r)).length === 1)

  post('one', 'Compra', 'Compra de 12,50 € en SUPER PLAZA'); await wait(4000); ok('shown again, not counted again', state().pays.length === 3)
  post('odd', 'ING', 'Movimiento 14,20 € KIOSCO UNO, tarjeta *1234')
  await until('a sentence it does not know is kept', () => state().unread.length === 1)
  launch(); await page('location.hash="home"'); await until('and asked about', async () => (await words()).includes('Explain it')); await shot('3-home')
  await press('Explain it'); await wait(600); await press('KIOSCO'); await press('UNO,'); await press('I paid'); await wait(300); await shot('4-teach'); await press('Read it like this from now on')
  await until('explained once', () => state().pays.some((p) => p.name === 'KIOSCO UNO' && p.cents === -1420))
  home(); post('odd2', 'ING', 'Movimiento 3,00 € OTRO SITIO, tarjeta *9999')
  await until('and read by itself after that', () => state().pays.some((p) => p.name === 'OTRO SITIO' && p.cents === -300))

  post('pay1', 'Movimiento', 'Cargo de 900,00 € de Empresa Ejemplo'); await until('income in odd words is taken for spending', () => state().pays.some((p) => p.cents === -90000))
  launch(); await page(`location.hash='payment/'+encodeURIComponent(${JSON.stringify(state().pays.find((p) => p.cents === -90000)?.id ?? '')})`); await wait(500); await press('No, it is income')
  await until('told so, it is income', () => state().pays.some((p) => p.cents === 90000 && p.is === 'income'))
  home(); post('pay2', 'Movimiento', 'Cargo de 910,00 € de Empresa Ejemplo'); await until('and the next one is income by itself', () => state().pays.some((p) => p.cents === 91000 && p.is === 'income'))
  launch(); await page(`location.hash='payment/'+encodeURIComponent(${JSON.stringify(state().pays.find((p) => p.cents === -300)?.id ?? '')})`); await wait(500); await press('+ New category'); await wait(300)
  await page(`(()=>{const e=document.querySelector('form input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'Pets');e.dispatchEvent(new Event('input',{bubbles:true}))})()`); await wait(200); await press('Add and use it')
  await until('a new category is made on the payment itself', () => { const c = state().cats.find((x) => x.name === 'Pets'); return !!c && state().pays.some((p) => p.cents === -300 && p.cat === c.id) }); home()

  post('bill', 'ING', 'tu recibo de LUZ EJEMPLO S.A. por importe de 41.70 ha sido cargado en tu cuenta terminada en ****')
  const bills = () => state().pays.filter((p) => p.cents === -4170 && p.name === 'Recibo LUZ EJEMPLO S.A.').length
  await until('a bill without a euro sign is counted', () => bills() === 1)
  launch(); await page(`(()=>{const s=JSON.parse(Phone.load());s.pays=s.pays.filter(p=>p.cents!==-4170);delete s.reader;return Phone.save(JSON.stringify(s),Phone.rev())})()`)
  const had = state().pays.length; ok('as the earlier version left it', bills() === 0); home(); await wait(1000); launch()
  await until('one that was dropped before is found again', () => bills() === 1); await wait(1500); ok('and nothing else comes with it', state().pays.length === had + 1); home()
  ok('it knows how Android says a text is hidden', (await (launch(), wait(1000).then(() => page('JSON.parse(Phone.status()).hiding')))).length > 5); home()
  const code = (c, i) => post(i, 'ING', `tu recibo de AGUA EJEMPLO S.A. por importe de ${c} ha sido cargado en tu cuenta terminada en 1234`)
  code('52.10', 'hid1'); code('52.20', 'hid2'); await until('two bills whose words Android hides are both kept', () => state().unread.filter((u) => u.hidden).length === 2)
  launch(); await page('location.hash="home"'); await until('and asked about on Today', async () => (await words()).includes('Android hid 2 messages from ING')); await press('Sort it out'); await wait(600); await shot('4-hidden')
  await page(`(()=>{const set=(e,v)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,v);e.dispatchEvent(new Event('input',{bubbles:true}))},f=document.querySelectorAll('input');set(f[0],'52,10');set(f[1],'Agua Ejemplo')})()`); await wait(300); await press('I paid this')
  await until('typed in, it counts', () => state().pays.some((p) => p.cents === -5210) && state().unread.length === 1); await wait(600); await press('It was not a payment'); await until('and the other can be put away', () => state().unread.length === 0)
  sh(`appops set ${me} RECEIVE_SENSITIVE_NOTIFICATIONS allow`); sh(`cmd notification disallow_listener ${bank}`); await wait(2500); sh(`cmd notification allow_listener ${bank}`); await wait(4000); home()
  code('52.30', 'hid3'); await until('once Finance is allowed to see them, such a bill is read by itself', () => state().pays.some((p) => p.cents === -5230 && p.name === 'Recibo AGUA EJEMPLO S.A.'))
  ok('what the first version kept is still there', JSON.parse(await (launch(), wait(1500).then(() => page('Phone.notices(0)')))).some((x) => x.id === 'v1' && x.src === 'ing'))
  const before1 = state().pays.length; wallet('Tienda Lejos', '€6.60 with Visa ••1234'); await wait(4000); ok('Google Wallet is dropped unread until it is switched on', state().pays.length === before1 && !(await page('Phone.notices(0)')).includes('Lejos'))
  await page('location.hash="sources"'); await wait(500); await page(`document.querySelector('[aria-label="Read Google Wallet too"]').click()`)
  await until('switched on, what is in the shade is read', () => state().wallet && state().pays.some((p) => p.name === 'Tienda Lejos' && p.cents === -660 && p.from === 'wallet')); await shot('4-settings')
  home(); wallet('Super Plaza', '€8.40 with Visa ••1234'); await until('a Wallet payment is read with the app closed', () => state().pays.some((p) => p.cents === -840))
  post('both', 'Compra', 'Compra de 8,40 € en SUPER PLAZA MADRID'); await until('the same one from the bank is joined to it', () => state().pays.filter((p) => p.cents === -840).length === 1 && state().pays.some((p) => p.cents === -840 && p.twin))
  launch(); await page('location.hash="sources"'); await wait(500); await press('Update app'); await wait(4000)
  ok('Update app opens the browser on the download', /github\.com\/dawidofski\/finas/.test(sh('dumpsys activity activities')) && !/ResumedActivity.*finas\/\.Main/.test(sh('dumpsys activity activities')))
  await page('location.hash="stats"'); await wait(800)
  const month = state().pays.filter((p) => p.is === 'spend' && p.at.slice(0, 7) === new Date().toISOString().slice(0, 7)).reduce((n, p) => n - p.cents, 0)
  ok('the month counts every payment, bills too', month > 0 && Math.round(Number((await page("document.querySelector('.num:not(h1):not(h2)').innerText")).replace(/[^\d,]/g, '').replace(',', '.')) * 100) === month); await shot('4-month')
  await page('location.hash="history"'); await until('history draws its periods', async () => (await words()).includes('The last 12 weeks')); await shot('4-history')
  await page('location.hash="cats"'); await wait(500)
  await page(`(async()=>{const set=(e,v)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,v);e.dispatchEvent(new Event('input',{bubbles:true}))};for(const e of [...document.querySelectorAll('input[aria-label^="Budget for"]')]){set(e,'10');await new Promise(r=>setTimeout(r,60))}})()`)
  await until('the daily goal follows the budgets', () => state().goal.wd !== 2500 && state().goal.wd > 0)
  const first = reader(); ok('another app gets nothing before it is allowed', first.status === 'not_allowed' && first.json === null)
  sh(`am start -W -a android.intent.action.VIEW -d open:share -n ${me}/.Main > /dev/null`)
  await until('it is listed by name after asking', async () => (await words()).includes('Life Widget')); ok('and still gets nothing', reader().status === 'not_allowed'); await shot('4-share')
  await flick('Share totals with Life Widget')
  const got = await until('switched on, it gets the totals', () => { const r = reader('--es watch 1'); return r.status === 'ok' && r.json }), text = JSON.stringify(got)
  const spentNow = state().pays.filter((p) => p.is === 'spend').reduce((a, p) => a - p.cents, 0)
  ok('and they are right', got.money.month.spent === spentNow && got.money.days.length === 30 && got.money.categories.some((c) => c.name === 'Pets' && c.month === 300))
  ok('without a shop, a person or a message', state().pays.every((p) => !text.includes(p.name) && !text.includes(p.raw?.[1] ?? '~')))
  home(); adb('logcat', '-c'); post('told', 'Compra', 'Compra de 1,10 € en SITIO NUEVO')
  await until('a new payment reaches it', () => reader().json?.money.month.spent === spentNow + 110); await until('and it is told of the change', () => adb('logcat', '-d', '-s', 'reader').includes('told of a change'), 60)
  ok('it cannot write', /UnsupportedOperation|Read only/.test(sh('content delete --uri content://io.github.dawidofski.finas.share/summary 2>&1 || true')))
  ok('a third app is not let in with it', sh('content query --uri content://io.github.dawidofski.finas.share/summary 2>&1 || true').includes('not_allowed'))
  // Single payments: a switch of their own.
  const paths = ['payments', 'recurring', 'cover']
  ok('allowed for the totals only, it gets no single payment', paths.every((p) => { const r = rows(p); return r.status === 'not_allowed' && r.head === null && r.items.length === 0 }))
  const PAYS = 'Also share single payments with Life Widget'
  await page(`(()=>{const s=JSON.parse(Phone.load());s.pays.push({id:'old.x',at:'2025-03-04T12:00',cents:-1999,name:'Tienda Antigua',key:'TIENDA ANTIGUA',cat:'shop',is:'spend',src:'old'});s.cover.unshift({from:'2025-03-01',to:'2025-03-31',old:true});return Phone.save(JSON.stringify(s),Phone.rev())})()`)
  launch(); await page('location.hash="share"'); await wait(500); await flick(PAYS); await shot('4-share-payments')
  const every = await until('with the second switch on, it gets them', () => { const r = rows('payments', '--es changes 1'); return r.status === 'ok' && r }), mine = state().pays
  ok('every one of them, with the right amount', every.head.v === 1 && every.head.count === mine.length && every.items.length === mine.length && mine.every((p) => every.items.some((r) => r.status === 'item' && r.json.id === p.id && r.json.cents === p.cents && r.json.name === p.name)))
  ok('but not what the bank wrote', mine.every((p) => !p.raw?.[1] || !every.raw.includes(p.raw[1])))
  const imported = rows('payments?from=2025-03-04&to=2025-03-04').items; ok('an imported one says its time is not real', imported.length === 1 && imported[0].json.src === 'import' && imported[0].json.timeKnown === false && every.head.first === '2025-03-04' && every.head.timesFrom > '2025-03-04')
  const seen = rows('cover'); ok('the days it could not see are named', seen.status === 'ok' && seen.head.reading === true && seen.items.some((r) => r.json.from === '2025-04-01' && r.json.why === 'gap') && seen.items.some((r) => r.json.from === null))
  ok('and what is recurring can be asked for', rows('recurring').status === 'ok')
  ok('nothing changed since then', rows(`payments?changedSince=${every.head.moment}`).items.length === 0)
  ok('a third app gets none of it', paths.every((p) => sh(`content query --uri content://io.github.dawidofski.finas.share/${p} 2>&1 || true`).includes('not_allowed')))
  home(); adb('logcat', '-c'); post('buy', 'Compra', 'Compra de 33,30 € en ZAPATOS NORTE'); await until('a new payment comes as a change', () => { const r = rows(`payments?changedSince=${every.head.moment}`).items; return r.length === 1 && r[0].json.cents === -3330 && r[0].json.timeKnown === true })
  await until('and it is told', () => adb('logcat', '-d', '-s', 'reader').includes('told of a payment'), 60)
  const bought = state().pays.find((p) => p.cents === -3330).id, then = rows('payments').head.moment
  post('return', 'Devolución', 'Devolución de compra de 33,30 € en ZAPATOS NORTE'); const back = await until('a refund names its purchase', () => rows(`payments?changedSince=${then}`).items.map((r) => r.json).find((p) => p.kind === 'refund' && p.cents === 3330 && p.refundOf === bought))
  await until('and the totals say what came back, without taking it off', () => { const m = reader().json?.money; return m && m.refunded.today === 3330 && m.month.spent === spentNow + 110 + 3330 })
  const last = rows('payments').head.moment
  launch(); await page(`location.hash='payment/'+encodeURIComponent(${JSON.stringify(back.id)})`); await wait(500); await press('Delete this payment'); await wait(200); await press('Delete it')
  await until('a deleted one is told as deleted, without its shop', () => { const r = rows(`payments?changedSince=${last}`).items.find((x) => x.status === 'deleted'); return r && r.json.id === back.id && r.json.deleted === true && !('name' in r.json) && !('cents' in r.json) })
  ok('and is not among the payments', rows('payments').items.every((r) => r.json.id !== back.id))
  const old = Date.now() - 61 * 864e5; sh(`run-as ${me} sqlite3 databases/share "UPDATE pay SET changed=${old} WHERE gone=1"`)
  launch(); await page(`location.hash='payment/'+encodeURIComponent(${JSON.stringify(bought)})`); await wait(500); await press('Impulse')
  await until('what the owner says about a payment is shared', () => rows('payments').items.some((r) => r.json.id === bought && r.json.tags.includes('impulse')))
  ok('two months later the deletion can still be asked for', rows(`payments?changedSince=${old - 1}`).items.some((r) => r.status === 'deleted' && r.json.id === back.id))
  await page('location.hash="sources"'); await wait(500); await flick('Hide amounts'); await wait(500)
  ok('with amounts hidden, there is nothing to read', paths.every((p) => { const r = rows(p); return r.status === 'hidden' && r.head === null && r.items.length === 0 }) && reader().json.money === null)
  await flick('Hide amounts'); await until('and shown again, there is', () => rows('payments').status === 'ok'); home(); await wait(1000)
  // As if they were worked out yesterday: the file is changed while the app is not running.
  const [day0, day1] = [0, 1].map((n) => sh(`date -d @$(( $(date +%s) - ${n} * 86400 )) +%F`).trim())
  sh(`run-as ${me} sh -c 'kill -9 $(pidof ${me}); sleep 0.3; sed -i s/${day0}/${day1}/g shared_prefs/share.xml'`)
  const stale = reader(), stale2 = rows('payments'); ok(`on a new day, yesterday is not given out (${stale.status}, ${stale2.status})`, stale.status === 'not_ready' && stale.json === null && (stale2.status === 'not_ready' || stale2.head.date === day0))
  await until('and today is, once it is worked out', () => { const r = reader(), p = rows('payments'); return r.status === 'ok' && r.json.date === day0 && p.status === 'ok' && p.head.date === day0 }, 60)
  // Savings and income: a third switch.
  const more = ['wealth', 'income'], WEALTH = 'Also share savings and income with Life Widget'
  ok('allowed for totals and payments, it gets no savings or income', more.every((x) => { const r = rows(x); return r.status === 'not_allowed' && r.head === null && r.items.length === 0 }))
  const kept = state().pays.length; launch(); await page(`(()=>{const s=JSON.parse(Phone.load());delete s.accounts;delete s.balances;delete s.labels;return Phone.save(JSON.stringify(s),Phone.rev())})()`); home(); await wait(800); launch()
  await page('location.hash="savings"'); await until('what the version before saved still opens', async () => (await words()).includes('Your accounts')); ok('with every payment', state().pays.length === kept)
  await page('location.hash="share"'); await wait(500); await flick(WEALTH)
  const none = await until('with the third switch on, it is answered', () => { const r = rows('wealth', '--es changes 1'); return r.status === 'ok' && r }); ok('no balance gives no row, not a zero', none.head.v === 1 && none.head.count === 0 && none.head.first === null && none.items.length === 0); await shot('4-share-wealth')
  const came = rows('income'), all = state().pays.filter((x) => x.is === 'income').reduce((n, x) => n + x.cents, 0)
  ok('income of a payer without a label is undecided, own money and refunds are not in it', came.head.v === 1 && came.items.every((r) => r.json.source === 'undecided') && came.items.reduce((n, r) => n + r.json.cents, 0) === all)
  const type = (label, v) => page(`(()=>{const e=document.querySelector('[aria-label=${JSON.stringify(label)}]')??[...document.querySelectorAll('label')].find(l=>l.innerText.startsWith(${JSON.stringify(label)})).querySelector('input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'${v}');e.dispatchEvent(new Event('input',{bubbles:true}))})()`)
  const then1 = new Date(`${day0}T00:00:00Z`), end = new Date(Date.UTC(then1.getUTCFullYear(), then1.getUTCMonth(), 0)).toISOString().slice(0, 10)
  await page('location.hash="savings"'); await wait(500); await type('Add an account', 'Hucha'); await wait(200); await press('Add it'); await wait(300); adb('logcat', '-c')
  await type('Balance of Hucha, in €', '1.234,56'); await type('Day of the balance of Hucha', end); await wait(200); await press('Save balance')
  await until('a typed balance is given for its month', () => { const r = rows('wealth'), x = r.items[0]?.json; return r.head.first === end.slice(0, 7) && x.month === end.slice(0, 7) && x.savingsCents === 123456 && x.how === 'entered' && !r.raw.includes('Hucha') }); await shot('4-savings')
  await until('and it is told of it', () => adb('logcat', '-d', '-s', 'reader').includes('told of a payment'), 60)
  // This computer stands in for Trading 212. The key, the account and every amount are invented.
  const KEY = 'inventedkey', SECRET = 'inventedsecret', mon212 = end.slice(0, 7), asked = []; let says = 401
  const three = new Date(Date.UTC(then1.getUTCFullYear(), then1.getUTCMonth() - 3, 5)).toISOString()
  const deposit = (n, dateTime, amount) => ({ type: 'DEPOSIT', reference: `r${n}`, dateTime, amount, currency: 'EUR' })
  const there = createServer((q, r) => {
    const u = new URL(q.url, 'http://x'); asked.push({ method: q.method, path: u.pathname, auth: q.headers.authorization, at: Date.now() })
    const body = u.pathname.endsWith('/summary') ? { id: 1, currency: 'EUR', totalValue: 1500.5, cash: { availableToTrade: 0.5, inPies: 0, reservedForOrders: 0 }, investments: { currentValue: 1500, totalCost: 1, realizedProfitLoss: 0, unrealizedProfitLoss: 0 } }
      : u.searchParams.has('cursor') ? { items: [deposit(1, three, 50)], nextPagePath: null } : { items: [deposit(2, `${mon212}-05T10:00:00.000Z`, 100.25)], nextPagePath: 'limit=50&cursor=77' }
    r.writeHead(says, { 'content-type': 'application/json' }); r.end(says === 200 ? JSON.stringify(body) : '{}')
  }).listen(8212, '127.0.0.1'); there.unref(); adb('reverse', 'tcp:8212', 'tcp:8212')
  const give = async () => { await type('API key', KEY); await type('API secret', SECRET); await wait(200); await press('Connect') }, kept212 = () => sh(`run-as ${me} cat shared_prefs/stocks.xml 2>/dev/null || true`)
  await page('location.hash="stocks"'); await wait(500); await shot('4-stocks'); await give(); await until('a key Trading 212 refuses is not kept', async () => (await words()).includes('does not know this key') && !kept212().includes('"box"'))
  says = 200; await give(); await until('a good one is', async () => (await words()).includes('Connected.'))
  const first212 = rows('wealth'); ok('before the first figures every new field is null', first212.head.investedSource === null && first212.items.every((x) => x.json.investedPaidInCents === null && x.json.putAsideCents === null))
  const put = await until('what was paid in is added up over all pages', () => { const r = rows('wealth'), x = r.items.find((i) => i.json.month === mon212)?.json; return r.head.investedSource === 'trading212' && r.head.investedFetchedAt && x.investedPaidInCents === 15025 && x.investedCurrency === 'EUR' && { r, x } }, 60)
  ok('and beside the savings', put.x.savingsCents === 123456 && put.x.putAsideCents === 138481 && (put.x.investedValueCents === null || put.x.investedValueCents === 150050)); ok('a month without savings has no sum', put.r.items.some((x) => x.json.savingsCents === null && x.json.investedPaidInCents === 5000 && x.json.putAsideCents === null))
  await page('location.hash="home"'); await page('location.hash="stocks"'); await until('the screen has the total', async () => (await words()).includes('1.500,50')); await shot('4-stocks-on')
  ok('it only read, and only two things', asked.every((a) => a.method === 'GET' && ['/api/v0/equity/account/summary', '/api/v0/equity/history/transactions'].includes(a.path) && a.auth === `Basic ${Buffer.from(`${KEY}:${SECRET}`).toString('base64')}`))
  const bare = (t) => ![KEY, SECRET, Buffer.from(`${KEY}:${SECRET}`).toString('base64')].some((x) => t.includes(x))
  ok('the key is not readable in what it keeps, in its data or in the log', kept212().includes('"box"') && bare(kept212()) && bare(JSON.stringify(state())) && bare(adb('logcat', '-d')) && bare(await page('Phone.stocks()+Phone.stocksGot()+document.documentElement.outerHTML')))
  const again212 = asked.length; home(); await wait(500); launch(); await wait(4000); ok('it does not ask twice a day', asked.length === again212)
  const back212 = () => { home(); sh(`run-as ${me} sh -c 'kill -9 $(pidof ${me}); sleep 0.3; sed -i "s/name=.okAt. value=.[0-9]*./name=\\"okAt\\" value=\\"1\\"/;s/name=.tryAt. value=.[0-9]*./name=\\"tryAt\\" value=\\"0\\"/" shared_prefs/stocks.xml'`); launch() }
  says = 500; back212(); await until('it asks again the next day', () => asked.length > again212, 60); await wait(2000); ok('an error changes nothing', kept212().includes('>on<') && rows('wealth').items.find((i) => i.json.month === mon212).json.investedPaidInCents === 15025)
  says = 403; back212(); await until('a key that is refused later is thrown away', () => kept212().includes('>again<') && !kept212().includes('"box"'), 60); await page('location.hash="home"'); await until('and it says to connect again', async () => (await words()).includes('Connect again')); await shot('4-again')
  const last212 = rows('wealth'); ok('the figures stay, with their time', last212.head.investedFetchedAt === put.r.head.investedFetchedAt && last212.items.find((i) => i.json.month === mon212).json.putAsideCents === 138481)
  const stop212 = asked.length; home(); launch(); await wait(4000); ok('and it stops asking', asked.length === stop212); there.close()

  const payer = state().pays.find((x) => x.cents === 90000); await page(`location.hash='payment/'+encodeURIComponent(${JSON.stringify(payer.id)})`); await wait(500); await press('+ New project'); await wait(200); await type('Nickname of the project', 'alpha'); await wait(200); await press('Use it')
  await until('a labelled payer is given by its nickname only', () => { const r = rows('income'); return r.items.some((x) => x.json.source === 'project:alpha' && x.json.count === 2 && x.json.cents === 181000) && !r.raw.includes(payer.name) })
  ok('a third app gets neither', more.every((x) => sh(`content query --uri content://io.github.dawidofski.finas.share/${x} 2>&1 || true`).includes('not_allowed')))
  await page('location.hash="sources"'); await wait(500); await flick('Hide amounts'); await wait(500); ok('hidden amounts hide these too', more.every((x) => { const r = rows(x); return r.status === 'hidden' && r.head === null && r.items.length === 0 })); await flick('Hide amounts'); await until('and they come back', () => rows('wealth').status === 'ok'); home(); await wait(1000)
  sh(`run-as ${me} sh -c 'kill -9 $(pidof ${me}); sleep 0.3; sed -i s/${day0}/${day1}/g shared_prefs/share.xml'`)
  const late = rows('income'); ok(`on a new day they are not ready first (${late.status})`, late.status === 'not_ready' && late.head === null); await until('and then they are', () => more.every((x) => { const r = rows(x); return r.status === 'ok' && r.head.date === day0 }), 60)
  launch(); await page('location.hash="share"'); await wait(500); await flick(WEALTH); await wait(300); ok('the third switch off leaves the other two', more.every((x) => rows(x).status === 'not_allowed') && rows('payments').status === 'ok' && reader().status === 'ok'); await flick(WEALTH); await wait(300)
  launch(); await page('location.hash="share"'); await wait(500); await flick(PAYS); await wait(300); ok('the second switch off leaves the totals', rows('payments').status === 'not_allowed' && reader().status === 'ok'); await flick(PAYS); await wait(300)
  launch(); await page('location.hash="share"'); await wait(500); await flick('Share totals with Life Widget'); await wait(300); ok('both off with the first', rows('payments').status === 'not_allowed'); ok('and the third with them', more.every((x) => rows(x).status === 'not_allowed')); ok('switched off, it gets nothing again', reader().status === 'not_allowed' && reader().json === null)
  launch(); await page('location.hash="backup"'); await wait(500)
  await page(`(async()=>{const set=(e,v)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,v);e.dispatchEvent(new Event('input',{bubbles:true}))};for(const e of document.querySelectorAll('input[type=password]'))set(e,'invented words for a test')})()`)
  await press('Save to a file'); await wait(4000); ok('Android asks where to save', await tap(/^save$/i))
  await until('the backup is written', () => state().backedUp !== null); ok('and can be written over', await page('Phone.overwrite(\'{"format":"x"}\')'))

  await page('location.hash="sources"'); await wait(500); await press('Put the widget on the home screen'); await wait(2500); await shot('5-pin')
  await tap(/^add( automatically| to home screen)?$/i); await wait(2500); home(); await shot('6-widget')
  const widgets = sh('dumpsys appwidget'); console.log(widgets.includes('Widget$Wide') && /views=android.widget.RemoteViews/.test(widgets) ? 'ok   the widget is on the home screen' : 'note the widget could not be placed by the test')
  sh(`am instrument -w ${me}.test/${me}.Pictures > /dev/null`); writeFileSync(`${out}/7-widgets.png`, raw('run-as', me, 'cat', 'files/widgets.png'))
  const net = sh(`run-as ${me} cat files/net.txt`); console.log('note ' + net.trim().replace(/\n/g, ', ')); ok('Android lets it connect to nothing else', /^other SSLHandshakeException/m.test(net) && /^plain IOException/m.test(net)); console.log(/^there \d/m.test(net) ? 'ok   and to Trading 212 it does' : 'note Trading 212 itself was not reached from here')

  adb('reboot'); adb('wait-for-device'); await until('the phone restarts', () => sh('getprop sys.boot_completed').trim() === '1', 180); await wait(15000)
  const before = state().pays.length; post('three', 'Compra', 'Compra de 2,00 € en DESPUES')
  await until('after a restart it reads without being opened', () => state().pays.length === before + 1, 60)
  // Android stops the app for memory again and again, and then no longer starts the listener.
  const live = () => (/Live notification listeners[\s\S]*?Snoozed notification/.exec(sh('dumpsys notification'))?.[0] ?? '').includes(me)
  home(); let kills = 0
  for (; kills < 12 && (kills === 0 || live()); kills++) { await until(`killed, time ${kills + 1}`, () => { sh(`run-as ${me} sh -c 'kill -9 $(pidof ${me})' 2>/dev/null || true`); return true }); await wait(10000) }
  console.log(`note after ${kills} kills the listener is ${live() ? 'still there' : 'gone'}`); console.log('note ' + sh(`dumpsys activity services ${me}/.Listener`).split('\n').filter((l) => /app=|[rR]estart|binder=/.test(l)).map((l) => l.trim()).join(', ')); ok('the listener is stopped and stays so', !live())
  const held = state().pays.length; post('four', 'Compra', 'Compra de 3,00 € en SORDO'); await wait(1000); launch()
  await until('opening the app starts the listener again', live, 40); await until('and what was still in the shade is counted', () => state().pays.length === held + 1)
  ok('the half-hourly check is planned', sh(`dumpsys jobscheduler ${me}`).includes(`${me}/.Watch`))
  sh(`cmd notification disallow_listener ${bank}`); await wait(4000); launch()
  await until('it says so when it can no longer read', async () => (await words()).includes('cannot read your notifications')); await shot('8-no-access')
  ok('and stops calling days known', state().cover.every((c) => c.to !== null))
  sh(`cmd notification allow_listener ${bank}`); await until('and starts again', () => state().cover.some((c) => c.to === null))
  sh('cmd uimode night yes'); await wait(3000); await page('location.hash="stats"'); await shot('9-dark')
  const log = adb('logcat', '-d', '-b', 'crash'); ok('it never crashed', !log.includes(me) || !console.log(log))
  console.log('ALL PASSED')
} catch (e) {
  console.log('FAILED: ' + e.message); writeFileSync(`${out}/logcat.txt`, adb('logcat', '-d').split('\n').slice(-1500).join('\n')); try { await shot('failed'); writeFileSync(`${out}/state.json`, JSON.stringify(state(), null, 1)) } catch { /* the first failure is what matters */ }
  process.exit(1)
}
process.exit(0)
