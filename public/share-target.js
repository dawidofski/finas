// Loaded into the service worker (vite.config.ts, workbox.importScripts). When a file is shared to the app from another app,
// Android posts it here. It is kept on this device just long enough for the Import screen to pick it up, which removes it.
// Nothing is sent anywhere: this request never leaves the phone.
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (event.request.method !== 'POST' || !url.pathname.endsWith('/share-target')) return
  event.respondWith((async () => {
    const home = url.href.slice(0, url.href.lastIndexOf('/share-target') + 1)
    try {
      const file = (await event.request.formData()).get('file')
      if (file && typeof file !== 'string') {
        const cache = await caches.open('finance-shared-file')
        await cache.put(home + 'shared-file', new Response(file, { headers: { 'x-file-name': encodeURIComponent(file.name || 'shared') } }))
      }
    } catch { /* the Import screen opens empty, and the file can be chosen there */ }
    return Response.redirect(home + '#/import', 303)
  })())
})
