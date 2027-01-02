import { encryptBundle } from '../../src/db/encryptedBackup'
import type { Bundle } from '../../src/db/backup'
import { formatEur } from '../../src/lib/money'
import { askers, change, current, phone, status } from './bridge'
import { detailOf } from './detail'
import { followBudgets } from './figures'
import type { State } from './model'
import { summaryOf } from './share'
import { sweep, takeStocks, type Got } from './stocks'
import { wealthShare } from './wealth'
import { apply, deafened, morning, READER, rescue, take, tellPayment, watch, widgetOf, type Notice, type Tell } from './work'

export const today = (): string => status().now.slice(0, 10)

/** The app's own widget, the totals other apps may read, and the single payments, savings and income if one of them may have those. */
export function show(): void {
  const s = current(), st = status(), day = st.now.slice(0, 10)
  phone.widget(JSON.stringify(widgetOf(s, day)))
  phone.share(JSON.stringify(summaryOf(s, day, st.access)))
  const apps = askers()
  if (apps.some((a) => a.on && a.pays)) phone.detail(JSON.stringify(detailOf(s, day, st.access)))
  if (apps.some((a) => a.on && a.wealth)) phone.wealth(JSON.stringify(wealthShare(s, day)))
}

/** Takes in what is new, answers taps on notifications, tells the owner, and redraws the widget. The same with the app open or closed. */
export function catchUp(): void {
  const day = today()
  const { access, gap } = status()
  change((s) => followBudgets(watch(deafened(s, gap), access, day), day))
  const taps = JSON.parse(phone.actions()) as string[]
  if (taps.length > 0) change((s) => taps.reduce((x, t) => apply(x, t, day), s))
  phone.wallet(current().wallet)
  if (current().reader !== READER) { const all = JSON.parse(phone.notices(0)) as Notice[]; change((s) => rescue(s, all)) }
  const waiting = JSON.parse(phone.notices(current().last)) as Notice[]
  let tells: Tell[] = []
  if (waiting.length > 0) {
    let got: ReturnType<typeof take> | null = null
    const s = change((x) => { got = take(x, waiting); return got.state })
    const { fresh, unread } = got as unknown as ReturnType<typeof take>
    // Only what has just happened is told: a pile picked up after a restart is not news one by one.
    const recent = (at: string): boolean => at.slice(0, 10) === day
    tells = [
      ...fresh.filter((p) => recent(p.at)).slice(-3).map((p) => tellPayment(s, p, day)),
      ...unread.filter((u) => recent(u.at) && !u.hidden).slice(-1).map((u): Tell => ({ id: u.id, title: `${u.from ? 'Google Wallet' : 'ING'} sent a sentence I do not know`, body: `${u.title} ${u.text}`.trim(), tile: false, open: `teach/${u.id}`, actions: [] })),
      ...unread.filter((u) => recent(u.at) && u.hidden).slice(-1).map((u): Tell => ({ id: u.id, title: `Android hid a message from ${u.from ? 'Google Wallet' : 'ING'}`, body: 'If it was a payment, tap to type it in. It is not counted until then.', tile: false, open: `teach/${u.id}`, actions: [] })),
    ]
  }
  const got = JSON.parse(phone.stocksGot()) as Got[], newest = got[got.length - 1]
  change((s) => sweep(takeStocks(s, got)))
  if (newest) phone.stocksTaken(newest.n)
  const before = current()
  if (before.set) {
    const m = morning(before, day)
    if (m.tells.length > 0) { change((s) => ({ ...s, told: m.state.told })); tells.push(...m.tells) }
  }
  const s = current()
  if (s.set && s.tell) for (const t of tells) phone.tell(JSON.stringify(s.hide ? quiet(t) : t))
  show()
}
/** With amounts hidden, a notification on the lock screen gives none away either. */
export const quiet = (t: Tell): Tell => ({ ...t, title: t.title.replace(/[\d.,]*\d\s?€/g, '•••'), body: t.body.replace(/[\d.,]*\d\s?€/g, '•••') })

export const BACKUP = 'finance-phone'
export const backupText = (s: State): Promise<string> =>
  encryptBundle({ format: BACKUP, on: today(), state: { ...s, pass: null } } as unknown as Bundle, s.pass ?? '')
/** The backup file chosen once is written over once a day. */
export async function dailyBackup(): Promise<void> {
  const s = current(), day = today()
  if (s.pass === null || s.backedUp === null || s.backedUp >= day) return
  if (phone.overwrite(await backupText(s))) change((x) => ({ ...x, backedUp: day }))
}
export { formatEur }
