/**
 * The file another app shared to this one, left by the service worker (public/share-target.js) for the Import screen. It is
 * taken once: whatever becomes of it, it is removed from the device's cache before it is looked at.
 */
export const SHARED_CACHE = 'finance-shared-file'

export async function takeSharedFile(): Promise<File | null> {
  try {
    if (typeof caches === 'undefined' || !(await caches.has(SHARED_CACHE))) return null
    const cache = await caches.open(SHARED_CACHE)
    const [key] = await cache.keys()
    const kept = key === undefined ? undefined : await cache.match(key)
    const blob = kept === undefined ? null : await kept.blob()
    const name = decodeURIComponent(kept?.headers.get('x-file-name') ?? 'shared')
    await caches.delete(SHARED_CACHE)
    return blob === null ? null : new File([blob], name, { type: blob.type })
  } catch { return null }
}
