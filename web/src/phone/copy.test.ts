import { describe, expect, it, vi } from 'vitest'

import { phoneClock } from './clock.ts'
import { Copy, memoryStore } from './copy.ts'
import { type Bytes, openKey, rowName, sha256Hex, toHex } from './crypt.ts'
import { memoryKeep, readPairing } from './keep.ts'
import { Gone, Offline, type Server, WrongCode } from './server.ts'

const K = Uint8Array.from({ length: 32 }, (_, i) => i)
const CODE = Uint8Array.from({ length: 32 }, (_, i) => 255 - i)
const MADE = '2026-12-22T10:00:00+00:00'

/** The PC's half, for the tests: gzip and seal under K, as src/guildboard/phone/crypt.py does. */
async function packed(value: unknown): Promise<Bytes> {
  const stream = new Blob([JSON.stringify(value)]).stream().pipeThrough(new CompressionStream('gzip'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

async function sealed(about: string, bytes: Bytes): Promise<string> {
  const main = await crypto.subtle.importKey('raw', K, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const raw = await crypto.subtle.sign('HMAC', main, new TextEncoder().encode('guildboard phone content 1'))
  const content = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt'])
  const nonce = crypto.getRandomValues(new Uint8Array(12))
  const out = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce, additionalData: new TextEncoder().encode(about) }, content, bytes)
  return btoa(String.fromCharCode(...nonce, ...new Uint8Array(out)))
}

/** A copy as the server holds it. */
async function push(number: number, values: Record<string, unknown>, extra: object = {}) {
  const key = await openKey(K)
  const parts: Record<string, { name: string; sha256: string }> = {}
  const rows = new Map<string, string>()
  for (const [route, value] of Object.entries(values)) {
    const name = await rowName(key, route)
    const bytes = await packed({ answer: value })
    parts[route] = { name, sha256: await sha256Hex(bytes) }
    rows.set(name, await sealed(name, bytes))
  }
  const manifest = { format: 1, number, made_at: MADE, read_at: null, pc: 'PC', guildboard: '2.3.0', parts, ...extra }
  return { number, parts, rows, manifest: await sealed(`manifest:${number}`, await packed(manifest)) }
}

type Pushed = Awaited<ReturnType<typeof push>>

async function setup() {
  let held: Pushed | null = null
  const server = {
    claim: vi.fn<Server['claim']>(async () => {}),
    manifest: vi.fn<Server['manifest']>(async () =>
      held === null ? { state: 'none', now: MADE } : { state: 'ok', now: MADE, number: held.number, manifest: held.manifest },
    ),
    parts: vi.fn<Server['parts']>(async (_token, number, names) =>
      number !== held!.number
        ? { state: 'moved' }
        : { state: 'ok', rows: names.filter((name) => held!.rows.has(name)).map((name) => ({ name, body: held!.rows.get(name)! })) },
    ),
    leave: vi.fn<Server['leave']>(async () => {}),
  }
  const keep = memoryKeep()
  const store = memoryStore()
  const clock = phoneClock(() => Date.parse(MADE))
  const open = () => new Copy({ server, keep, store, clock })
  const copy = open()
  await copy.pair(K, CODE, 'Pixel')
  return { server, keep, store, copy, open, hold: (next: Pushed | null) => (held = next) }
}

const FIRST = { '/api/board': { n: 1 }, '/api/timers': { t: 1 } }

describe('pairing', () => {
  it('sends the code and the hash of a new token, and keeps the key with it', async () => {
    const { server, keep } = await setup()
    const pairing = (await readPairing(keep))!
    expect(pairing.key).toEqual(K)
    expect(server.claim).toHaveBeenCalledExactlyOnceWith(toHex(CODE), await sha256Hex(pairing.token), 'Pixel')
  })

  it('asks once more with the same token when the answer was lost, and keeps it for the same code', async () => {
    const { server } = await setup()
    const keep = memoryKeep()
    const copy = new Copy({ server, keep, store: memoryStore(), clock: phoneClock() })
    server.claim.mockClear()
    server.claim.mockRejectedValueOnce(new Offline()).mockRejectedValueOnce(new Offline())
    await expect(copy.pair(K, CODE, 'Pixel')).rejects.toThrow(Offline)
    expect(await readPairing(keep)).toBeNull()
    await copy.pair(K, CODE, 'Pixel')
    expect(new Set(server.claim.mock.calls.map(([, hash]) => hash)).size).toBe(1)
    expect(server.claim).toHaveBeenCalledTimes(3)
    expect(copy.paired).toBe(true)
  })

  it('keeps nothing for a code that is not good, and asks only once', async () => {
    const { server } = await setup()
    const keep = memoryKeep()
    const copy = new Copy({ server, keep, store: memoryStore(), clock: phoneClock() })
    server.claim.mockClear()
    server.claim.mockRejectedValue(new WrongCode())
    await expect(copy.pair(K, CODE, 'Pixel')).rejects.toThrow(WrongCode)
    expect(server.claim).toHaveBeenCalledOnce()
    expect(copy.paired).toBe(false)
    expect(await readPairing(keep)).toBeNull()
  })
})

describe('a refresh', () => {
  it('has nothing until the PC has sent', async () => {
    const { copy } = await setup()
    expect(await copy.refresh()).toBe('none')
    expect(copy.part('/api/board')).toBeUndefined()
    expect(copy.age(new Date(MADE))).toBeNull()
  })

  it('takes the copy, keeps it sealed and opens it again at the next start', async () => {
    const { copy, open, hold, store } = await setup()
    hold(await push(1, FIRST))
    expect(await copy.refresh()).toBe('new')
    expect(copy.part('/api/board')).toEqual({ answer: { n: 1 } })
    expect(copy.manifest?.pc).toBe('PC')
    expect(copy.age(new Date('2026-12-23T10:00:00Z'))).toBe(86_400_000)
    expect(JSON.stringify(await store.read())).not.toContain('/api/')
    const next = open()
    await next.load()
    expect(next.paired).toBe(true)
    expect(next.part('/api/timers')).toEqual({ answer: { t: 1 } })
    expect(await next.refresh()).toBe('same')
  })

  it('takes only the parts whose hash changed, and drops what the manifest does not name', async () => {
    const { copy, open, hold, server, store } = await setup()
    hold(await push(1, FIRST))
    await copy.refresh()
    server.parts.mockClear()
    const second = await push(2, { '/api/board': { n: 2 } })
    hold(second)
    expect(await copy.refresh()).toBe('new')
    expect(server.parts.mock.calls.map(([, , names]) => names)).toEqual([[second.parts['/api/board'].name]])
    expect(copy.part('/api/board')).toEqual({ answer: { n: 2 } })
    expect(copy.part('/api/timers')).toBeUndefined()
    expect(Object.keys((await store.read())!.rows)).toEqual([second.parts['/api/board'].name])
    const next = open()
    await next.load()
    expect(next.part('/api/board')).toEqual({ answer: { n: 2 } })
  })

  it('asks for 50 parts a call at most', async () => {
    const { copy, hold, server } = await setup()
    hold(await push(1, Object.fromEntries(Array.from({ length: 120 }, (_, i) => [`/api/${i}`, i]))))
    expect(await copy.refresh()).toBe('new')
    expect(server.parts.mock.calls.map(([, , names]) => names.length)).toEqual([50, 50, 20])
  })

  it('refuses a lower number', async () => {
    const { copy, hold } = await setup()
    hold(await push(5, FIRST))
    await copy.refresh()
    hold(await push(4, { '/api/board': { n: 4 } }))
    expect(await copy.refresh()).toBe('same')
    expect(copy.part('/api/board')).toEqual({ answer: { n: 1 } })
  })

  it('begins again when the PC sent meanwhile, three times at most', async () => {
    const { copy, hold, server } = await setup()
    hold(await push(1, FIRST))
    server.parts.mockResolvedValueOnce({ state: 'moved' })
    expect(await copy.refresh()).toBe('new')
    expect(server.manifest).toHaveBeenCalledTimes(2)
    hold(await push(2, { '/api/board': { n: 2 } }))
    server.manifest.mockClear()
    server.parts.mockResolvedValue({ state: 'moved' })
    expect(await copy.refresh()).toBe('offline')
    expect(server.manifest).toHaveBeenCalledTimes(4)
  })

  it('keeps the old copy whole when a part is missing, wrong or not ours', async () => {
    const { copy, hold, store } = await setup()
    hold(await push(1, FIRST))
    await copy.refresh()
    const before = await store.read()
    const values = { '/api/board': { n: 2 }, '/api/timers': { t: 2 } }
    const spoil: ((next: Pushed, board: string) => Promise<unknown> | unknown)[] = [
      (next, board) => next.rows.delete(board),
      (next, board) => next.rows.set(board, 'AAAA'),
      (next, board) => next.rows.set(board, next.rows.get(next.parts['/api/timers'].name)!),
      async (next, board) => next.rows.set(board, await sealed(board, await packed({ answer: 'other' }))),
      (next) => (next.manifest = 'AAAA'),
      async (next) => (next.manifest = (await push(3, values)).manifest), // sealed for another number
    ]
    for (const each of spoil) {
      const next = await push(2, values)
      await each(next, next.parts['/api/board'].name)
      hold(next)
      expect(await copy.refresh()).toBe('offline')
      expect(copy.part('/api/board')).toEqual({ answer: { n: 1 } })
      expect(await store.read()).toEqual(before)
    }
  })

  it('says to update for a format it does not know', async () => {
    const { copy, hold } = await setup()
    hold(await push(1, FIRST, { format: 2 }))
    expect(await copy.refresh()).toBe('update')
    expect(copy.part('/api/board')).toBeUndefined()
  })

  it('takes a manifest with fields it does not know', async () => {
    const { copy, hold } = await setup()
    hold(await push(1, FIRST, { something: 'new' }))
    expect(await copy.refresh()).toBe('new')
  })

  it('deletes nothing when the server cannot be reached', async () => {
    const { copy, hold, server, keep, store } = await setup()
    hold(await push(1, FIRST))
    await copy.refresh()
    server.manifest.mockRejectedValue(new Offline())
    expect(await copy.refresh()).toBe('offline')
    expect(await readPairing(keep)).not.toBeNull()
    expect(await store.read()).not.toBeNull()
    expect(copy.part('/api/board')).toBeDefined()
  })

  it('deletes the key and the copy when the server says gone', async () => {
    const { copy, hold, server, keep, store } = await setup()
    hold(await push(1, FIRST))
    await copy.refresh()
    server.manifest.mockRejectedValue(new Gone())
    expect(await copy.refresh()).toBe('gone')
    expect(await readPairing(keep)).toBeNull()
    expect(await store.read()).toBeNull()
    expect(copy.paired).toBe(false)
    expect(copy.part('/api/board')).toBeUndefined()
    expect(await copy.refresh()).toBe('gone')
  })

  it('runs once for two that ask at the same time', async () => {
    const { copy, hold, server } = await setup()
    hold(await push(1, FIRST))
    expect(await Promise.all([copy.refresh(), copy.refresh()])).toEqual(['new', 'new'])
    expect(server.manifest).toHaveBeenCalledOnce()
  })
})

describe('a pairing that changed while a refresh was under way', () => {
  it.each(['an answer', 'gone', 'no network'])('is not told as a disconnect: %s', async (end) => {
    const { server, copy, keep, hold } = await setup()
    hold(await push(1, FIRST))
    let come = () => {}
    const held = new Promise<void>((resolve) => (come = resolve))
    const answer = server.manifest.getMockImplementation()!
    server.manifest.mockImplementationOnce(async (token) => {
      await held
      if (end === 'gone') throw new Gone()
      if (end === 'no network') throw new Offline()
      return answer(token)
    })
    const old = copy.refresh()
    await vi.waitFor(() => expect(server.manifest).toHaveBeenCalledTimes(1))
    await copy.pair(K, new Uint8Array(32), 'Pixel')
    const kept = (await keep.get()).value
    come()
    expect(await old).toBe('changed')
    expect(copy.paired).toBe(true)
    expect((await keep.get()).value).toBe(kept)
    expect(await copy.refresh()).toBe('new')
  })

  it('gives up the place of the pairing it replaces', async () => {
    const { server, copy, keep } = await setup()
    const before = (await readPairing(keep))!.token
    await copy.pair(K, new Uint8Array(32), 'Pixel')
    expect(server.leave.mock.calls).toEqual([[toHex(before)]])
  })

  it('stays connected when the old place cannot be given up', async () => {
    const { server, copy } = await setup()
    server.leave.mockRejectedValue(new Offline())
    await copy.pair(K, new Uint8Array(32), 'Pixel')
    expect(copy.paired).toBe(true)
  })
})

describe('disconnecting from the phone', () => {
  it('deletes once the server has said so', async () => {
    const { copy, hold, server, keep, store } = await setup()
    hold(await push(1, FIRST))
    await copy.refresh()
    server.leave.mockRejectedValueOnce(new Offline())
    await expect(copy.disconnect()).rejects.toThrow(Offline)
    expect(await readPairing(keep)).not.toBeNull()
    await copy.disconnect()
    expect(await readPairing(keep)).toBeNull()
    expect(await store.read()).toBeNull()
    expect(copy.paired).toBe(false)
  })
})

describe('a phone whose own storage fails', () => {
  it('reads the key again at the next try, after a read that failed', async () => {
    const keep = memoryKeep()
    await keep.set({ value: JSON.stringify({ key: toHex(K), token: toHex(CODE) }) })
    const get = vi.spyOn(keep, 'get').mockRejectedValueOnce(new Error('no'))
    const { server } = await setup()
    const copy = new Copy({ server, keep, store: memoryStore(), clock: phoneClock() })
    await expect(copy.load()).rejects.toThrow('no')
    expect(copy.paired).toBe(false)
    await copy.load()
    expect(copy.paired).toBe(true)
    expect(get).toHaveBeenCalledTimes(2)
  })

  it('says it is gone, and drops the copy, even if the key cannot be cleared', async () => {
    const keep = memoryKeep()
    await keep.set({ value: JSON.stringify({ key: toHex(K), token: toHex(CODE) }) })
    vi.spyOn(keep, 'clear').mockRejectedValue(new Error('no'))
    const { server } = await setup()
    server.manifest.mockRejectedValue(new Gone())
    const store = memoryStore()
    await store.write({ number: 1, manifest: '', rows: {} })
    const copy = new Copy({ server, keep, store, clock: phoneClock() })
    expect(await copy.refresh()).toBe('gone')
    expect(copy.paired).toBe(false)
    expect(await store.read()).toBeNull()
  })
})
