/**
 * Asks the browser to keep this app's data when the device runs low on space. Without it the data is "best effort" and may
 * be cleared to make room. The browser decides, usually without asking the owner anything, and an installed app is more
 * likely to be granted it. It is no protection against the owner clearing site data: only a backup is.
 */
export type Protection = 'protected' | 'not-protected' | 'unknown'

export async function protectStorage(): Promise<Protection> {
  try {
    const storage = navigator.storage as StorageManager | undefined
    if (storage?.persist === undefined || storage.persisted === undefined) return 'unknown'
    return (await storage.persisted()) || (await storage.persist()) ? 'protected' : 'not-protected'
  } catch { return 'unknown' }
}
