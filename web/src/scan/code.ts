/**
 * The one format of every QR code of Guild Board (the phone app's design, section 8): `GB1:<kind>:<body>`. `P` pairs a
 * phone: the key of the copy and the one-time code, 64 bytes as base64url. `R` is a result from a map, kept for later.
 */

export type Code =
  | { kind: 'pair'; key: Uint8Array<ArrayBuffer>; code: Uint8Array<ArrayBuffer> }
  | { kind: 'result'; body: string }
  | { kind: 'newer' }
  | { kind: 'other' }

/** 64 bytes as base64url without padding. */
const PAIR = /^[A-Za-z0-9_-]{86}$/
/** What a map can draw: the characters of a QR code's alphanumeric mode, without the space. The whole code, `GB1:R:` with it, is 61
 *  characters at most, as a QR code of 29 by 29 squares holds no more. */
const RESULT = /^[0-9A-Z$%*+\-./:]{1,55}$/

export function readCode(text: string): Code {
  const found = /^GB1:([A-Z]+):(.*)$/s.exec(text)
  if (found === null) return { kind: 'other' }
  const [, kind, body] = found
  if (kind === 'P') {
    if (!PAIR.test(body)) return { kind: 'other' }
    const bytes = Uint8Array.from(atob(body.replaceAll('-', '+').replaceAll('_', '/')), (letter) => letter.charCodeAt(0))
    return { kind: 'pair', key: bytes.slice(0, 32), code: bytes.slice(32) }
  }
  if (kind === 'R') return RESULT.test(body) ? { kind: 'result', body } : { kind: 'other' }
  return { kind: 'newer' }
}
