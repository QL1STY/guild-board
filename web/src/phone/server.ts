/**
 * The phone's four functions of the online project (the plan's C5). The phone has no account: it names itself by its own
 * token. Every failure is Offline, save the two the server itself says: the phone is gone, or a pairing code is not good.
 */

/** The same project and publishable key as the core's (netpolicy.py, cloud/__init__.py); a test holds them equal. */
export const CLOUD_HOST = 'tspjpcyhpkfetwzolzvi.supabase.co'
export const CLOUD_KEY = 'sb_publishable_26S4cv0tPoejhONXbnfyAg_0NWJok8P'

const ANSWER_WITHIN_MS = 20_000

export class Offline extends Error {
  constructor() {
    super('The online server cannot be reached.')
    this.name = 'Offline'
  }
}

/** The server does not know this phone. It is the one answer that makes a phone delete anything. */
export class Gone extends Error {
  constructor() {
    super('This phone was disconnected.')
    this.name = 'Gone'
  }
}

export class WrongCode extends Error {
  constructor() {
    super('This code has been used or is too old.')
    this.name = 'WrongCode'
  }
}

export type ManifestAnswer = { state: 'none'; now: string } | { state: 'ok'; now: string; number: number; manifest: string }
export type Row = { name: string; body: string }
export type PartsAnswer = { state: 'moved' } | { state: 'ok'; rows: Row[] }

/** `code` and `token` are hex; `tokenHash` is the hex SHA-256 of the token's bytes. */
export type Server = {
  claim: (code: string, tokenHash: string, name: string) => Promise<void>
  manifest: (token: string) => Promise<ManifestAnswer>
  parts: (token: string, number: number, names: string[]) => Promise<PartsAnswer>
  leave: (token: string) => Promise<void>
}

type Fields = Record<string, unknown>

export function phoneServer(fetcher: typeof fetch = (...args) => fetch(...args)): Server {
  async function ask(name: string, args: Fields): Promise<{ ok: boolean; status: number; data: Fields }> {
    const limit = new AbortController()
    const timer = setTimeout(() => limit.abort(), ANSWER_WITHIN_MS)
    try {
      const response = await fetcher(`https://${CLOUD_HOST}/rest/v1/rpc/${name}`, {
        method: 'POST',
        headers: { apikey: CLOUD_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify(args),
        cache: 'no-store',
        credentials: 'omit',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        signal: limit.signal,
      })
      const data: unknown = await response.json()
      if (typeof data !== 'object' || data === null) throw new Offline()
      return { ok: response.ok, status: response.status, data: data as Fields }
    } catch {
      throw new Offline()
    } finally {
      clearTimeout(timer)
    }
  }

  /** An answer about this phone: its state is read, and `gone` is thrown from nothing but a good answer. */
  async function about(name: string, args: Fields): Promise<Fields> {
    const { ok, data } = await ask(name, args)
    if (!ok) throw new Offline()
    if (data.state === 'gone') throw new Gone()
    return data
  }

  return {
    async claim(code, tokenHash, name) {
      const { ok, status, data } = await ask('phone_claim', { p_code: code, p_token_hash: tokenHash, p_name: name })
      if (status === 400 && data.code === 'P0001' && data.message === 'phone_code') throw new WrongCode()
      if (!ok || data.ok !== true) throw new Offline()
    },
    async manifest(token) {
      const data = await about('phone_manifest', { p_token: token })
      const { state, now, number, manifest } = data
      if (typeof now === 'string') {
        if (state === 'none') return { state, now }
        if (state === 'ok' && Number.isInteger(number) && typeof manifest === 'string') {
          return { state, now, number: number as number, manifest }
        }
      }
      throw new Offline()
    },
    async parts(token, number, names) {
      const data = await about('phone_parts', { p_token: token, p_number: number, p_names: names })
      if (data.state === 'moved') return { state: 'moved' }
      if (data.state === 'ok' && Array.isArray(data.rows)) return { state: 'ok', rows: data.rows as Row[] }
      throw new Offline()
    },
    async leave(token) {
      try {
        await about('phone_leave', { p_token: token })
      } catch (error) {
        if (error instanceof Gone) return
        throw error
      }
      throw new Offline() // the server answers 'gone' and nothing else
    },
  }
}
