// Unpacks the .woff fonts the page uses to the .ttf Android draws the widget with. usage: node fonts.mjs <out dir>
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { inflateSync } from 'node:zlib'
const out = process.argv[2]
mkdirSync(out, { recursive: true })
for (const [family, weight] of [['asap', 400], ['asap', 700], ['sansita', 700]]) {
  const w = readFileSync(new URL(`../../node_modules/@fontsource/${family}/files/${family}-latin-${weight}-normal.woff`, import.meta.url))
  if (w.toString('latin1', 0, 4) !== 'wOFF') throw new Error('not a woff')
  const n = w.readUInt16BE(12), tables = []
  let at = 12 + n * 16
  const power = 2 ** Math.floor(Math.log2(n)), head = Buffer.alloc(at)
  w.copy(head, 0, 4, 8); head.writeUInt16BE(n, 4); head.writeUInt16BE(power * 16, 6); head.writeUInt16BE(Math.log2(power), 8); head.writeUInt16BE((n - power) * 16, 10)
  for (let i = 0; i < n; i++) {
    const e = 44 + i * 20, from = w.readUInt32BE(e + 4), packed = w.readUInt32BE(e + 8), size = w.readUInt32BE(e + 12)
    const raw = w.subarray(from, from + packed), data = packed < size ? inflateSync(raw) : raw
    if (data.length !== size) throw new Error('bad table')
    const h = 12 + i * 16
    w.copy(head, h, e, e + 4); head.writeUInt32BE(w.readUInt32BE(e + 16), h + 4); head.writeUInt32BE(at, h + 8); head.writeUInt32BE(size, h + 12)
    const padded = Buffer.alloc((size + 3) & ~3); data.copy(padded); tables.push(padded); at += padded.length
  }
  writeFileSync(`${out}/${family}-${weight}.ttf`, Buffer.concat([head, ...tables]))
}
