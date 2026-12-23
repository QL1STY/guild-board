/// <reference types="node" />
/* Reads a picture for a unit test, which has no canvas. */
import { readFileSync } from 'node:fs'
import { inflateSync } from 'node:zlib'

/** The pixels of a PNG as a canvas writes one: 8 bits a channel, RGB or RGBA, not interlaced. */
export function pixels(url: URL) {
  const file = readFileSync(url)
  const width = file.readUInt32BE(16)
  const height = file.readUInt32BE(20)
  const channels = file[25] === 6 ? 4 : 3
  const chunks: Buffer[] = []
  for (let at = 8; at < file.length; at += 12 + file.readUInt32BE(at)) {
    if (file.toString('latin1', at + 4, at + 8) === 'IDAT') chunks.push(file.subarray(at + 8, at + 8 + file.readUInt32BE(at)))
  }
  const raw = inflateSync(Buffer.concat(chunks))
  const line = width * channels
  const out = Buffer.alloc(line * height)
  for (let row = 0; row < height; row += 1) {
    const filter = raw[row * (line + 1)]
    for (let i = 0; i < line; i += 1) {
      const at = row * line + i
      const left = i >= channels ? out[at - channels] : 0
      const up = row > 0 ? out[at - line] : 0
      const corner = row > 0 && i >= channels ? out[at - line - channels] : 0
      const [a, b, c] = [Math.abs(up - corner), Math.abs(left - corner), Math.abs(left + up - 2 * corner)]
      const paeth = a <= b && a <= c ? left : b <= c ? up : corner
      const add = [0, left, up, (left + up) >> 1, paeth][filter]
      out[at] = raw[row * (line + 1) + 1 + i] + add
    }
  }
  const data = new Uint8ClampedArray(width * height * 4).fill(255)
  for (let i = 0; i < width * height; i += 1) data.set(out.subarray(i * channels, i * channels + 3), i * 4)
  return { data, width, height }
}
