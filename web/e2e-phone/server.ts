/*
 * A stand-in for the online server and for the PC: seals the recording of the demo core with the real formats (contracts C1
 * to C5) and answers the phone's calls in the page. The recording is `parts.json` and `manifest.json`, as the core
 * writes them: `uv run python -m guildboard.phone.record --out web/e2e-phone/recording --demo-now 2026-10-13T12:10:03+00:00`.
 */
import type { Page } from '@playwright/test'
import { createCipheriv, createHash, createHmac, randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

const here = path.dirname(fileURLToPath(import.meta.url))
const read = (name: string) => JSON.parse(readFileSync(path.join(here, 'recording', name), 'utf8'))

/** The demo's Tuesday 13 October 2026, 14:10 in Warsaw. */
export const T0 = new Date('2026-10-13T12:10:03Z')

const K = Buffer.alloc(32, 7)
const T = Buffer.alloc(32, 9)
export const PAIR_CODE = `GB1:P:${Buffer.concat([K, T]).toString('base64url')}`

const derive = (label: string) => createHmac('sha256', K).update(`guildboard phone ${label} 1`).digest()
const rowName = (route: string) => createHmac('sha256', derive('names')).update(route).digest('hex')

function seal(value: unknown, aad: string) {
  const zipped = gzipSync(Buffer.from(JSON.stringify(value), 'utf8'))
  const nonce = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', derive('content'), nonce).setAAD(Buffer.from(aad, 'utf8'))
  const body = Buffer.concat([nonce, cipher.update(zipped), cipher.final(), cipher.getAuthTag()]).toString('base64')
  return { body, sha256: createHash('sha256').update(zipped).digest('hex') }
}

export type Stand = {
  /** ok: answers the copy. none: nothing sent yet. gone: the PC disconnected the phone. down: no network. */
  state: 'ok' | 'none' | 'gone' | 'down'
  format: number
  now: Date
  number: number
  theme: string
  /** The board's notes lack a field this version reads. */
  spoil?: boolean
  /** When the PC last read the account, instead of the recording's. */
  readAt?: string
  /** The functions the phone called, in order. */
  calls: string[]
}

export async function standIn(page: Page, over: Partial<Stand> = {}): Promise<Stand> {
  const stand: Stand = { state: 'ok', format: 1, now: T0, number: 1, theme: 'slate', calls: [], ...over }
  const parts = read('parts.json') as Record<string, unknown>
  const manifest = read('manifest.json') as Record<string, unknown>
  const status = parts['/api/phone/status'] as { frames: { answer: { theme: string; last_ok_at: string } }[] }
  const board = parts['/api/board'] as { frames: { answer: { notes: { expeditions?: unknown } } }[] }
  const expeditions = board.frames.map((frame) => frame.answer.notes.expeditions)

  const sealed = () => {
    for (const frame of status.frames) {
      frame.answer.theme = stand.theme
      if (stand.readAt !== undefined) frame.answer.last_ok_at = stand.readAt
    }
    board.frames.forEach((frame, i) => (frame.answer.notes.expeditions = stand.spoil ? undefined : expeditions[i]))
    const rows = new Map<string, string>()
    const list: Record<string, { name: string; sha256: string }> = {}
    for (const [route, part] of Object.entries(parts)) {
      const name = rowName(route)
      const { body, sha256 } = seal(part, name)
      rows.set(name, body)
      list[route] = { name, sha256 }
    }
    const head = seal({ ...manifest, format: stand.format, theme: stand.theme, number: stand.number, parts: list }, `manifest:${stand.number}`)
    return { rows, manifest: head.body }
  }

  let copy: ReturnType<typeof sealed> | null = null
  let held = 0
  await page.route('https://tspjpcyhpkfetwzolzvi.supabase.co/**', async (route) => {
    const request = route.request()
    const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' }
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    if (stand.state === 'down') return route.abort('internetdisconnected')
    const name = new URL(request.url()).pathname.split('/').at(-1)!
    stand.calls.push(name)
    const answer = (json: unknown) => route.fulfill({ status: 200, headers, json })
    if (name === 'phone_claim') {
      return request.postDataJSON().p_code === T.toString('hex')
        ? answer({ ok: true })
        : route.fulfill({ status: 400, headers, json: { code: 'P0001', message: 'phone_code' } })
    }
    if (name === 'phone_leave' || stand.state === 'gone') return answer({ state: 'gone' })
    if (stand.state === 'none') return answer({ state: 'none', now: stand.now.toISOString() })
    if (held !== stand.number) {
      held = stand.number
      copy = sealed()
    }
    if (name === 'phone_manifest') return answer({ state: 'ok', now: stand.now.toISOString(), number: stand.number, manifest: copy!.manifest })
    const names = request.postDataJSON().p_names as string[]
    const rows = copy!.rows
    return answer({ state: 'ok', rows: names.map((n) => ({ name: n, body: rows.get(n)! })) })
  })
  return stand
}
