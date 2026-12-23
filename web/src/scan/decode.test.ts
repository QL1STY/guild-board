
import { describe, expect, it } from 'vitest'

import { pixels as pngPixels } from '../fixtures/png.ts'
import { findCode } from './decode.ts'
import { makeCode } from './make.ts'

const pixels = (name: string) => pngPixels(new URL(`../fixtures/codes/${name}`, import.meta.url))

const RESULT = 'GB1:R:MAP1.DPS.TEAM-A/1234567+0:59.3.ABCD'

describe('a code in a picture', () => {
  it('is found small in a full screen, as a PNG and as a JPEG', { timeout: 60_000 }, () => {
    expect(findCode(pixels('screen.png'))).toBe(RESULT)
    expect(findCode(pixels('screen-q80.png'))).toBe(RESULT)
  })

  it('is found tilted', { timeout: 60_000 }, () => {
    expect(findCode(pixels('tilted.png'))).toMatch(/^GB1:P:AAECAw/)
  })

  it('is not made up where there is none', { timeout: 60_000 }, () => {
    expect(findCode(pixels('none.png'))).toBeNull()
  })

  it('is drawn as 29 by 29 squares for the longest code of a map', () => {
    const squares = makeCode('GB1:R:' + 'A1$%*+-./:'.repeat(5) + 'ZZZZZ')
    expect(squares).toHaveLength(29)
    expect(squares.every((line) => line.length === 29)).toBe(true)
  })

  it('reads back what it draws', () => {
    for (const text of [RESULT, 'GB1:P:abc-_xyz']) {
      const squares = makeCode(text)
      const cell = 4
      const side = (squares.length + 8) * cell
      const data = new Uint8ClampedArray(side * side * 4).fill(255)
      squares.forEach((line, row) => line.forEach((dark, column) => {
        if (!dark) return
        for (let y = 0; y < cell; y += 1) {
          for (let x = 0; x < cell; x += 1) {
            const at = (((row + 4) * cell + y) * side + (column + 4) * cell + x) * 4
            data.fill(0, at, at + 3)
          }
        }
      }))
      expect(findCode({ data, width: side, height: side })).toBe(text)
    }
  })
})
