/**
 * The phone's copy of what the PC's pages show (the design, section 4). Its rows are kept as they came, sealed, and opened in
 * memory. A newer copy takes the old one's place only once every part has come, opened and matched its hash, so there is never
 * a mix. Only the server's own `gone` deletes anything.
 */

import type { Clock } from './clock.ts'
import { type Bytes, fromBase64, openKey, type PhoneKey, rowName, sha256Hex, toHex, unpack, unseal } from './crypt.ts'
import { type Keep, type Pairing, readPairing, writePairing } from './keep.ts'
import { Gone, Offline, type Row, type Server } from './server.ts'

const FORMAT = 1
const BATCH = 50
/** How often a refresh begins again because the PC sent a newer copy while it was reading. */
const AGAIN = 3

/** The plan's C3. */
export type Manifest = {
  format: number
  number: number
  made_at: string
  read_at: string | null
  pc: string
  guildboard: string
  theme: unknown
  parts: Record<string, { name: string; sha256: string }>
}

/** A copy at rest: the sealed manifest and the sealed rows by name, in base64. */
export type Saved = { number: number; manifest: string; rows: Record<string, string> }

export type Store = {
  read: () => Promise<Saved | null>
  write: (saved: Saved) => Promise<void>
  clear: () => Promise<void>
}

/** `changed`: the phone was connected anew, or left, while this refresh was under way, so that its answer is about nothing now. */
export type Refreshed = 'new' | 'same' | 'offline' | 'gone' | 'none' | 'update' | 'changed'

export function memoryStore(): Store {
  let kept: Saved | null = null
  return {
    read: async () => kept,
    write: async (saved) => {
      kept = saved
    },
    clear: async () => {
      kept = null
    },
  }
}

/** The store of the app: one record in IndexedDB, so that a write takes effect whole or not at all. */
export function idbStore(database = 'guildboard-phone'): Store {
  async function run<T>(mode: IDBTransactionMode, ask: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const opening = indexedDB.open(database, 1)
      opening.onupgradeneeded = () => opening.result.createObjectStore('copy')
      opening.onsuccess = () => resolve(opening.result)
      opening.onerror = () => reject(opening.error)
    })
    try {
      return await new Promise<T>((resolve, reject) => {
        const transaction = db.transaction('copy', mode)
        const request = ask(transaction.objectStore('copy'))
        transaction.oncomplete = () => resolve(request.result)
        transaction.onabort = () => reject(transaction.error)
      })
    } finally {
      db.close()
    }
  }
  return {
    read: async () => (await run<Saved | undefined>('readonly', (store) => store.get('copy'))) ?? null,
    write: async (saved) => void (await run('readwrite', (store) => store.put(saved, 'copy'))),
    clear: async () => void (await run('readwrite', (store) => store.delete('copy'))),
  }
}

/** A copy opened in memory, with each part's sealed row beside its value. */
type Opened = { manifest: Manifest; saved: Saved; values: Map<string, unknown> }

async function openManifest(key: PhoneKey, number: number, sealed: string): Promise<Manifest> {
  return (await unpack(await unseal(key, `manifest:${number}`, fromBase64(sealed)))) as Manifest
}

/** One part's value, only if the row is this route's, opens, and holds what the manifest says. */
async function openPart(key: PhoneKey, route: string, part: { name: string; sha256: string }, body: string | undefined): Promise<unknown> {
  if (body === undefined || part.name !== (await rowName(key, route))) throw new Error('A part of the copy is missing.')
  const packed = await unseal(key, part.name, fromBase64(body))
  if ((await sha256Hex(packed)) !== part.sha256) throw new Error('A part of the copy is not what was sent.')
  return unpack(packed)
}

export class Copy {
  private readonly server: Server
  private readonly keep: Keep
  private readonly store: Store
  private readonly clock: Clock
  private pairing: Pairing | null = null
  private key: PhoneKey | null = null
  private opened: Opened | null = null
  private loading: Promise<void> | null = null
  private refreshing: Promise<Refreshed> | null = null
  /** A code whose claim got no answer, with its token: the same scan asks again with the same one. */
  private claiming: { code: string; token: Bytes } | null = null
  /** Goes up when the pairing changes, so that a refresh begun before writes nothing after. */
  private generation = 0

  constructor({ server, keep, store, clock }: { server: Server; keep: Keep; store: Store; clock: Clock }) {
    this.server = server
    this.keep = keep
    this.store = store
    this.clock = clock
  }

  get paired(): boolean {
    return this.pairing !== null
  }

  get manifest(): Manifest | null {
    return this.opened?.manifest ?? null
  }

  /** The part of a route as the PC sent it (the plan's C2), or nothing when the copy has none. */
  part(route: string): unknown {
    return this.opened?.values.get(route)
  }

  /** How many milliseconds ago the PC made this copy. */
  age(now: Date): number | null {
    return this.opened === null ? null : Math.max(0, now.getTime() - Date.parse(this.opened.manifest.made_at))
  }

  /** Reads the key and the kept copy, once; again at the next call where the phone could not read them. */
  load(): Promise<void> {
    this.loading ??= this.read().catch((error: unknown) => {
      this.loading = null
      throw error
    })
    return this.loading
  }

  /** Claims a scanned code and keeps the key. Throws `WrongCode` or `Offline`, and keeps nothing then. */
  async pair(key: Uint8Array, code: Uint8Array, name: string): Promise<void> {
    await this.load()
    const asked = toHex(code)
    if (this.claiming?.code !== asked) this.claiming = { code: asked, token: crypto.getRandomValues(new Uint8Array(32)) }
    const { token } = this.claiming
    const claim = async () => this.server.claim(asked, await sha256Hex(token), name)
    // The server takes the same token again, so a lost answer is asked for once more.
    await claim().catch((error: unknown) => {
      if (error instanceof Offline) return claim()
      throw error
    })
    const pairing = { key: new Uint8Array(key), token }
    const before = this.pairing
    const opened = await openKey(pairing.key)
    this.generation += 1
    this.opened = null
    await this.store.clear()
    await writePairing(this.keep, pairing)
    this.pairing = pairing
    this.key = opened
    this.claiming = null
    // The PC would list this phone twice. Tried once: a place not given up is seen there, and can be disconnected.
    if (before !== null) void this.server.leave(toHex(before.token)).catch(() => {})
  }

  /** Takes a newer copy if there is one. One runs at a time; a second asker gets the first's answer. */
  refresh(): Promise<Refreshed> {
    this.refreshing ??= this.ask().finally(() => {
      this.refreshing = null
    })
    return this.refreshing
  }

  /** The phone leaves by itself. Throws `Offline`, and keeps everything, until the server has answered. */
  async disconnect(): Promise<void> {
    await this.load()
    if (this.pairing === null) return
    await this.server.leave(toHex(this.pairing.token))
    await this.wipe()
  }

  private async read(): Promise<void> {
    const pairing = await readPairing(this.keep)
    if (pairing === null) return
    const key = await openKey(pairing.key)
    this.pairing = pairing
    this.key = key
    try {
      const saved = await this.store.read()
      if (saved === null) return
      const manifest = await openManifest(key, saved.number, saved.manifest)
      const values = new Map<string, unknown>()
      for (const [route, part] of Object.entries(manifest.parts)) {
        values.set(route, await openPart(key, route, part, saved.rows[part.name]))
      }
      this.opened = { manifest, saved, values }
    } catch {
      // A copy that cannot be opened is no copy: the next refresh takes it whole. Nothing is deleted for it.
    }
  }

  private async ask(): Promise<Refreshed> {
    await this.load()
    const generation = this.generation
    const { pairing, key } = this
    if (pairing === null || key === null) return 'gone'
    const token = toHex(pairing.token)
    try {
      for (let again = 0; again <= AGAIN; again += 1) {
        const answer = await this.server.manifest(token)
        if (generation !== this.generation) return 'changed'
        this.clock.set(answer.now)
        if (answer.state === 'none') return 'none'
        const kept = this.opened
        if (kept !== null && answer.number <= kept.saved.number) return 'same'
        const manifest = await openManifest(key, answer.number, answer.manifest)
        if (manifest.format !== FORMAT) return 'update'
        if (manifest.number !== answer.number) return 'offline'
        const next = await this.take(key, token, answer.number, answer.manifest, manifest)
        if (generation !== this.generation) return 'changed'
        if (next === null) continue
        // A phone whose storage is full shows the new copy all the same, and reads it again at its next start.
        await this.store.write(next.saved).catch(() => {})
        if (generation !== this.generation) return 'changed'
        this.opened = next
        return 'new'
      }
      return 'offline'
    } catch (error) {
      if (generation !== this.generation) return 'changed'
      if (!(error instanceof Gone)) return 'offline'
      await this.wipe()
      return 'gone'
    }
  }

  /** The copy of a manifest, with the rows that changed asked for and the others taken from the kept one; null when it moved. */
  private async take(key: PhoneKey, token: string, number: number, sealed: string, manifest: Manifest): Promise<Opened | null> {
    const kept = this.opened
    const parts = Object.entries(manifest.parts)
    const unchanged = (route: string) => kept?.manifest.parts[route]?.sha256 === manifest.parts[route].sha256
    const wanted = parts.filter(([route]) => !unchanged(route)).map(([, part]) => part.name)
    const came = new Map<string, Row['body']>()
    for (let from = 0; from < wanted.length; from += BATCH) {
      const answer = await this.server.parts(token, number, wanted.slice(from, from + BATCH))
      if (answer.state === 'moved') return null
      for (const row of answer.rows) came.set(row.name, row.body)
    }
    const rows: Saved['rows'] = {}
    const values = new Map<string, unknown>()
    for (const [route, part] of parts) {
      const body = unchanged(route) ? kept?.saved.rows[part.name] : came.get(part.name)
      values.set(route, await openPart(key, route, part, body))
      rows[part.name] = body!
    }
    return { manifest, saved: { number, manifest: sealed, rows }, values }
  }

  private async wipe(): Promise<void> {
    this.generation += 1
    this.pairing = null
    this.key = null
    this.opened = null
    // Each is tried whatever the other does. A key left behind opens nothing: the server no longer knows its phone.
    await Promise.allSettled([this.keep.clear(), this.store.clear()])
  }
}
