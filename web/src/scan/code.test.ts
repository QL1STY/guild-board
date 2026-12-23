import { describe, expect, it } from 'vitest'

import vectors from '../fixtures/phone-vectors.json'
import { readCode } from './code.ts'

const hex = (bytes: Uint8Array) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
const PAIR = vectors.pair.text
const BODY = PAIR.slice('GB1:P:'.length)

describe('a code of Guild Board', () => {
  it('reads the key and the one-time code of a pairing', () => {
    const read = readCode(PAIR)
    expect(read.kind).toBe('pair')
    if (read.kind !== 'pair') return
    expect(hex(read.key)).toBe(vectors.key)
    expect(hex(read.code)).toBe(vectors.pair.code)
  })

  it('takes a pairing of exactly 86 characters of base64url', () => {
    for (const body of [BODY.slice(1), `${BODY}A`, `${BODY}==`, `${BODY.slice(1)}!`, `${BODY.slice(1)}+`, '']) {
      expect(readCode(`GB1:P:${body}`)).toEqual({ kind: 'other' })
    }
  })

  it('says of a kind it does not know that it needs a newer Guild Board', () => {
    expect(readCode('GB1:Z:x')).toEqual({ kind: 'newer' })
  })

  it('reads a result whose code is 61 allowed characters in all, and no longer one', () => {
    const body = `0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ$%*+-./:${'A'.repeat(11)}`
    expect(`GB1:R:${body}`).toHaveLength(61)
    expect(readCode(`GB1:R:${body}`)).toEqual({ kind: 'result', body })
    for (const wrong of [`${body}A`, `${body.slice(1)}a`, 'A B', '']) {
      expect(readCode(`GB1:R:${wrong}`)).toEqual({ kind: 'other' })
    }
  })

  it('calls anything else not a code of ours', () => {
    for (const text of ['https://example.com', 'GB2:P:x', 'gb1:P:x', 'GB1:', '']) {
      expect(readCode(text)).toEqual({ kind: 'other' })
    }
  })
})
