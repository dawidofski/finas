import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/** What keeps an app that holds bank data from becoming one that talks to the world. */
const root = 'phone/android/app', java = `${root}/java/io/github/dawidofski/finas`
const all = readdirSync(java).map((f) => ({ f, t: readFileSync(join(java, f), 'utf8') })), page = readdirSync('phone/src').filter((f) => !f.includes('.test.')).map((f) => ({ f, t: readFileSync(join('phone/src', f), 'utf8') }))
const manifest = readFileSync(`${root}/AndroidManifest.xml`, 'utf8'), net = readFileSync(`${root}/res/xml/network.xml`, 'utf8'), stocks = all.find((x) => x.f === 'Stocks.java')!.t

describe('the one way out', () => {
  it('asks for four permissions and no more', () => {
    expect([...manifest.matchAll(/uses-permission android:name="android\.permission\.(\w+)"/g)].map((m) => m[1]).sort()).toEqual(['ACCESS_NETWORK_STATE', 'INTERNET', 'POST_NOTIFICATIONS', 'RECEIVE_BOOT_COMPLETED'])
  })
  it('trusts one host and no other, and nothing unencrypted', () => {
    expect(manifest).toContain('android:networkSecurityConfig="@xml/network"')
    expect([...net.matchAll(/<domain [^>]*>([^<]+)</g)].map((m) => m[1])).toEqual(['live.trading212.com'])
    expect(net).toMatch(/<base-config cleartextTrafficPermitted="false">\s*<trust-anchors ?\/>\s*<\/base-config>/); expect(net).not.toContain('"true"')
    expect(readFileSync(`${root}/res/values/strings.xml`, 'utf8')).toContain('>https://live.trading212.com<')
  })
  it('has network code in one file, which only reads two addresses', () => {
    const NET = /HttpURLConnection|openConnection|openStream|\bSocket|URLConnection|DownloadManager|okhttp/
    expect(all.filter((x) => NET.test(x.t)).map((x) => x.f)).toEqual(['Stocks.java'])
    expect([...stocks.matchAll(/"(\/api\/[^"]+)"/g)].map((m) => m[1])).toEqual(['/api/v0/equity/account/summary', '/api/v0/equity/history/transactions'])
    expect(stocks.match(/openConnection/g)).toHaveLength(1); expect(stocks).toContain('setRequestMethod("GET")'); expect(stocks).toContain('setInstanceFollowRedirects(false)')
    expect(stocks).not.toMatch(/setDoOutput|"(POST|PUT|DELETE|PATCH)"|getOutputStream/)
  })
  it('has no word for an order or a pie, and logs nothing', () => {
    for (const x of [...all, ...page]) { expect(x.t, x.f).not.toMatch(/equity\/(orders|pies|positions)/); expect(x.t, x.f).not.toMatch(/\bLog\.\w\(|System\.out|printStackTrace|console\./) }
  })
  it('keeps the page itself off the network', () => {
    expect(all.find((x) => x.f === 'Web.java')!.t).toContain('setBlockNetworkLoads(true)')
    expect(readFileSync('phone/vite.config.ts', 'utf8')).toContain("default-src 'none'"); expect(readFileSync('phone/vite.config.ts', 'utf8')).not.toContain('connect-src')
  })
})
