import { describe, expect, it } from 'vitest'

import vectors from '../fixtures/phone-vectors.json'
import { fromBase64, fromHex, NotOurs, openGcm, openKey, rowName, sha256Hex, toHex, unpack, unseal } from './crypt.ts'

const key = () => openKey(fromHex(vectors.key))

describe('the sealed copy', () => {
  it('opens the published cases of AES-256-GCM', async () => {
    for (const nist of vectors.nist) {
      const content = await crypto.subtle.importKey('raw', fromHex(nist.key), 'AES-GCM', false, ['decrypt'])
      const plain = await openGcm(content, fromHex(nist.nonce), fromHex(nist.aad), fromHex(nist.sealed))
      expect(toHex(plain)).toBe(nist.plain)
    }
  })

  it('names a row as the core does', async () => {
    for (const { route, name } of vectors.routes) expect(await rowName(await key(), route)).toBe(name)
  })

  it('opens what the core seals', async () => {
    for (const each of vectors.sealed) {
      const packed = await unseal(await key(), each.about, fromBase64(each.sealed))
      expect(packed).toEqual(fromBase64(each.packed))
      expect(await sha256Hex(packed)).toBe(each.sha256)
      expect(await unpack(packed)).toEqual(each.value)
    }
  })

  it('refuses a changed byte, another row, another key and too little', async () => {
    const [{ about, sealed }] = vectors.sealed
    const bytes = fromBase64(sealed)
    const changed = bytes.slice()
    changed[20] ^= 1
    const other = await openKey(new Uint8Array(32))
    await expect(unseal(await key(), about, changed)).rejects.toThrow(NotOurs)
    await expect(unseal(await key(), 'manifest:1', bytes)).rejects.toThrow(NotOurs)
    await expect(unseal(other, about, bytes)).rejects.toThrow(NotOurs)
    await expect(unseal(await key(), about, bytes.slice(0, 27))).rejects.toThrow(NotOurs)
  })
})
