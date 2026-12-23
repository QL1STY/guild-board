/**
 * Opening what the PC sealed (the plan's C1): the phone's half of src/guildboard/phone/crypt.py, over the web view's own Web
 * Crypto, held to the same vectors. The phone seals nothing.
 */

export type Bytes = Uint8Array<ArrayBuffer>

/** The two keys made from K: one opens the values, one names the rows. */
export type PhoneKey = { content: CryptoKey; names: CryptoKey }

/** A value that this key did not seal for this place. It says nothing of the key or the value. */
export class NotOurs extends Error {
  constructor() {
    super('This is not a value of this phone.')
    this.name = 'NotOurs'
  }
}

const NONCE = 12
const TAG = 16

const utf8 = (text: string): Bytes => new TextEncoder().encode(text)

export const toHex = (bytes: Uint8Array): string => Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')

export const fromHex = (hex: string): Bytes => Uint8Array.from(hex.match(/../g) ?? [], (pair) => parseInt(pair, 16))

export const fromBase64 = (text: string): Bytes => Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0))

export const sha256Hex = async (bytes: Bytes): Promise<string> => toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)))

const hmacKey = (raw: BufferSource) => crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])

export async function openKey(raw: Uint8Array): Promise<PhoneKey> {
  const main = await hmacKey(new Uint8Array(raw))
  const derived = (label: string) => crypto.subtle.sign('HMAC', main, utf8(label))
  return {
    content: await crypto.subtle.importKey('raw', await derived('guildboard phone content 1'), 'AES-GCM', false, ['decrypt']),
    names: await hmacKey(await derived('guildboard phone names 1')),
  }
}

/** The name of a route's row on the server, which does not tell the route. */
export async function rowName(key: PhoneKey, route: string): Promise<string> {
  return toHex(new Uint8Array(await crypto.subtle.sign('HMAC', key.names, utf8(route))))
}

export async function openGcm(content: CryptoKey, nonce: Bytes, about: Bytes, sealed: Bytes): Promise<Bytes> {
  try {
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce, additionalData: about }, content, sealed))
  } catch {
    throw new NotOurs()
  }
}

/** The gzipped bytes inside `nonce || ciphertext || tag`, sealed for `about`: a row's name, or `manifest:<number>`. */
export async function unseal(key: PhoneKey, about: string, sealed: Bytes): Promise<Bytes> {
  if (sealed.length < NONCE + TAG) throw new NotOurs()
  return openGcm(key.content, sealed.slice(0, NONCE), utf8(about), sealed.slice(NONCE))
}

/** The JSON inside the gzipped bytes. */
export async function unpack(packed: Bytes): Promise<unknown> {
  return JSON.parse(await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'))).text())
}
