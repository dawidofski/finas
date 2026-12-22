import { exportBundle } from '../db/backup'
import { db } from '../db/db'
import { getSettings } from '../db/seed'
import { epochMsToIso } from '../lib/dates'
import { forgetTarget, rememberTarget, targetHandle, type BackupTarget, type PermissionState } from './handleStore'

/**
 * One backup file on the phone, written over once a day.
 *
 * The owner picks the file once; the browser hands the app a way back to that same file, which is kept (handleStore)
 * and used on every later launch. Writing replaces what was there, so the file is always the latest and nothing piles
 * up. At most one write per day: the day of the last one is kept in the settings row and compared with today's.
 *
 * WHAT IS WRITTEN is the plain backup, the same text the Download backup button gives, and it is **not encrypted**:
 * the encrypted one needs a passphrase, and asking for it every day is not something that can run on its own. Every
 * screen that offers this says so.
 *
 * IT NEVER REPLACES A FULLER BACKUP. After a loss of site data the app is empty, and an owner who points it at the same
 * file again would have their only copy written over with nothing. So an empty app writes nothing at all, and a file that
 * holds more transactions or more corrections than the app does is left alone until the owner says otherwise.
 *
 * Nothing leaves the device: the file is written through the browser, to a place the owner chose.
 *
 * The clock is not read here. `today` (a UTC day) and `at` (the instant) are handed in by the caller, as everywhere else.
 */

/** The name the file picker starts with. The owner may change it; what matters is the file, not its name. */
export const SUGGESTED_NAME = 'finance-backup-latest.json'

interface PickerWindow {
  showOpenFilePicker?: (options?: { multiple?: boolean; types?: Array<{ description: string; accept: Record<string, string[]> }> }) => Promise<BackupTarget[]>
  showSaveFilePicker?: (options?: { suggestedName?: string; types?: Array<{ description: string; accept: Record<string, string[]> }> }) => Promise<BackupTarget>
}

const picker = (): PickerWindow['showSaveFilePicker'] =>
  (typeof window === 'undefined' ? undefined : (window as unknown as PickerWindow).showSaveFilePicker)

/** Whether this browser can hand the app a file to write over. Chrome on Android can; some browsers cannot. */
export const canChooseFile = (): boolean => typeof picker() === 'function'

export type DailyState =
  /** This browser cannot write over a file, so there is nothing to offer. */
  | { kind: 'unsupported' }
  /** No file has been chosen: the daily backup is off. */
  | { kind: 'off' }
  /** A file is chosen and can be written without asking again. */
  | { kind: 'ready'; name: string; lastDay: string | null }
  /** A file is chosen, and the browser wants the owner to allow writing to it again. */
  | { kind: 'needs-tap'; name: string; lastDay: string | null }

export type RunOutcome =
  /** The file was written over just now. */
  | 'written'
  /** Today's backup was already made; nothing was read or written. */
  | 'already-today'
  | 'off'
  | 'unsupported'
  /** The browser wants permission, and only a tap of the owner's can give it. */
  | 'needs-tap'
  | 'failed'
  /** The app holds no transactions, so there is nothing worth keeping and nothing was written. */
  | 'nothing-to-save'
  /** The file holds more than the app does. It was left exactly as it is. */
  | 'file-has-more'

/** How much a backup holds: what the owner would miss. */
interface Holding { transactions: number; corrections: number }

const holdingOfApp = async (): Promise<Holding> =>
  ({ transactions: await db.transactions.count(), corrections: await db.annotations.count() })

/**
 * What the chosen file holds now, or null when it is not a backup of this app (a new, empty file; something else). A file
 * that cannot be read at all throws, and the run reports a failure rather than writing over something it could not see.
 */
async function holdingOfFile(handle: BackupTarget): Promise<Holding | null> {
  if (handle.getFile === undefined) return null
  const text = await (await handle.getFile()).text()
  if (text.trim() === '') return null
  let parsed: unknown
  try { parsed = JSON.parse(text) } catch { return null }
  const tables = (parsed as { tables?: Record<string, unknown> } | null)?.tables
  if (tables === undefined || tables === null) return null
  const size = (name: string) => (Array.isArray(tables[name]) ? (tables[name] as unknown[]).length : 0)
  return { transactions: size('transactions'), corrections: size('annotations') }
}

/** The day of the last daily backup, as a UTC day, or null when there has not been one. */
async function lastDayOf(): Promise<string | null> {
  const at = (await getSettings()).backup.lastBackupAt
  return at === null ? null : epochMsToIso(at)
}

/**
 * Asks the browser where this file stands. A browser that does not ask about permission at all (an older way of doing
 * it) has no `queryPermission`, and the only way to find out is to write: that counts as ready, and a refusal there is
 * reported as a failure rather than guessed at here.
 */
async function permissionOf(handle: BackupTarget, ask: boolean): Promise<PermissionState> {
  const current = handle.queryPermission === undefined ? 'granted' : await handle.queryPermission({ mode: 'readwrite' })
  if (current === 'granted' || !ask || handle.requestPermission === undefined) return current
  return handle.requestPermission({ mode: 'readwrite' })
}

export async function dailyState(): Promise<DailyState> {
  if (!canChooseFile()) return { kind: 'unsupported' }
  const handle = await targetHandle()
  if (handle === null) return { kind: 'off' }
  const lastDay = await lastDayOf()
  let allowed: PermissionState
  try { allowed = await permissionOf(handle, false) } catch { return { kind: 'needs-tap', name: handle.name, lastDay } }
  return allowed === 'granted'
    ? { kind: 'ready', name: handle.name, lastDay }
    : { kind: 'needs-tap', name: handle.name, lastDay }
}

/**
 * Writes today's backup over the chosen file, unless today's has already been made.
 *
 * `ask` is false when the app runs this by itself on opening: a browser that wants permission again can only be asked
 * from something the owner tapped, so that run reports `needs-tap` and the screen offers the tap. With `ask` true (the
 * owner tapped), the browser is asked, and a refusal is reported rather than retried.
 *
 * The database is read only once the day has been checked, so an ordinary launch reads one small row and stops.
 */
export async function runDailyBackup(today: string, at: number, { ask = false, replaceFuller = false, againToday = false }: { ask?: boolean; replaceFuller?: boolean; againToday?: boolean } = {}): Promise<RunOutcome> {
  if (!canChooseFile()) return 'unsupported'
  const handle = await targetHandle()
  if (handle === null) return 'off'
  if (!replaceFuller && !againToday && await lastDayOf() === today) return 'already-today'
  try {
    if (await permissionOf(handle, ask) !== 'granted') return 'needs-tap'
    const app = await holdingOfApp()
    if (app.transactions === 0) return 'nothing-to-save'
    const saved = replaceFuller ? null : await holdingOfFile(handle)
    if (saved !== null && (saved.transactions > app.transactions || saved.corrections > app.corrections)) return 'file-has-more'
    const text = JSON.stringify(await exportBundle(), null, 2)
    const file = await handle.createWritable()
    await file.write(text)
    await file.close()
  } catch {
    return 'failed'
  }
  // Only once the file is closed: a day marked as done over a write that failed would hide the failure until tomorrow.
  await db.settings.update('singleton', { backup: { lastBackupAt: at } })
  return 'written'
}

export type ChoiceOutcome = { ok: true; name: string } | { ok: false; reason: 'cancelled' | 'not-kept' | 'unsupported' | 'nothing-to-save' }

/**
 * Opens the browser's own file picker and keeps what it gives back. The owner makes the file wherever they like, a folder
 * that syncs elsewhere included. Cancelling is not a failure and changes nothing.
 *
 * `existing` uses the picker for OPENING a file. It matters: the picker for saving empties an existing file the moment it
 * is chosen, before this app is handed anything, so a backup picked there is gone whatever is checked afterwards. For the
 * same reason no picker opens at all while the app is empty: there is nothing to save, and only something to lose.
 */
export async function chooseFile({ existing = false }: { existing?: boolean } = {}): Promise<ChoiceOutcome> {
  const save = picker()
  const reopen = (window as unknown as PickerWindow).showOpenFilePicker
  if (save === undefined || (existing && reopen === undefined)) return { ok: false, reason: 'unsupported' }
  if ((await holdingOfApp()).transactions === 0) return { ok: false, reason: 'nothing-to-save' }
  const types = [{ description: 'Backup file', accept: { 'application/json': ['.json'] } }]
  let handle: BackupTarget
  try {
    const picked = existing && reopen !== undefined ? (await reopen({ multiple: false, types }))[0] : await save({ suggestedName: SUGGESTED_NAME, types })
    if (picked === undefined) return { ok: false, reason: 'cancelled' }
    handle = picked
  } catch {
    return { ok: false, reason: 'cancelled' }   // the owner closed the picker, or the browser refused to open it
  }
  return await rememberTarget(handle) ? { ok: true, name: handle.name } : { ok: false, reason: 'not-kept' }
}

/** Forgets the file. The file itself is left exactly as it is, on the phone. */
export async function stopDaily(): Promise<void> {
  await forgetTarget()
}
