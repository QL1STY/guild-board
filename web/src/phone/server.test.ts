/// <reference types="node" />
import { readFileSync } from 'node:fs'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { CLOUD_HOST, CLOUD_KEY, Gone, Offline, phoneServer, WrongCode } from './server.ts'

const python = (path: string) => readFileSync(new URL(`../../../src/guildboard/${path}`, import.meta.url), 'utf-8')
const answering = (status: number, body: string) => vi.fn<typeof fetch>(async () => new Response(body, { status }))
const json = (value: unknown, status = 200) => answering(status, JSON.stringify(value))

afterEach(() => vi.useRealTimers())

describe("the phone's server", () => {
  it("is the core's online project", () => {
    expect(python('netpolicy.py')).toContain(`CLOUD_HOST = "${CLOUD_HOST}"`)
    expect(python('cloud/__init__.py')).toContain(`CLOUD_KEY = "${CLOUD_KEY}"`)
  })

  it('posts to its function with the publishable key, no cookie and no referrer', async () => {
    const fetcher = json({ state: 'ok', rows: [] })
    await phoneServer(fetcher).parts('ab', 3, ['cd'])
    const [url, init] = fetcher.mock.calls[0]
    expect(url).toBe(`https://${CLOUD_HOST}/rest/v1/rpc/phone_parts`)
    expect(init).toMatchObject({ method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error' })
    expect(init?.headers).toEqual({ apikey: CLOUD_KEY, 'Content-Type': 'application/json' })
    expect(JSON.parse(String(init?.body))).toEqual({ p_token: 'ab', p_number: 3, p_names: ['cd'] })
  })

  it('reads each state of a manifest and of parts', async () => {
    const manifest = { state: 'ok', now: '2026-12-22T10:00:00.5+00:00', number: 4, manifest: 'AA==' }
    expect(await phoneServer(json(manifest)).manifest('ab')).toEqual(manifest)
    expect(await phoneServer(json({ state: 'none', now: 'x' })).manifest('ab')).toEqual({ state: 'none', now: 'x' })
    expect(await phoneServer(json({ state: 'moved' })).parts('ab', 1, [])).toEqual({ state: 'moved' })
  })

  it("says gone only when the server's own answer does", async () => {
    const gone = () => phoneServer(json({ state: 'gone' }))
    await expect(gone().manifest('ab')).rejects.toThrow(Gone)
    await expect(gone().parts('ab', 1, [])).rejects.toThrow(Gone)
    await expect(gone().leave('ab')).resolves.toBeUndefined()
  })

  it('is offline for no network, a 4xx, a 500, HTML and answers that make no sense', async () => {
    const broken = [
      vi.fn<typeof fetch>(async () => {
        throw new TypeError('Failed to fetch')
      }),
      answering(500, '{"state":"gone"}'),
      answering(404, '{"state":"gone"}'),
      answering(200, '<!doctype html><p>gone</p>'),
      json(null),
      json({ state: 'other' }),
      json({ state: 'ok' }),
    ]
    for (const fetcher of broken) {
      const server = phoneServer(fetcher)
      await expect(server.manifest('ab')).rejects.toThrow(Offline)
      await expect(server.parts('ab', 1, [])).rejects.toThrow(Offline)
      await expect(server.leave('ab')).rejects.toThrow(Offline)
      await expect(server.claim('ab', 'cd', 'Phone')).rejects.toThrow(Offline)
    }
  })

  it('is offline when no answer comes in time', async () => {
    vi.useFakeTimers()
    const never = vi.fn<typeof fetch>(
      (_, init) => new Promise((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('aborted')))),
    )
    const asked = expect(phoneServer(never).manifest('ab')).rejects.toThrow(Offline)
    await vi.advanceTimersByTimeAsync(60_000)
    await asked
  })

  it('tells a wrong, used or late code from every other failure', async () => {
    const refused = json({ code: 'P0001', message: 'phone_code' }, 400)
    await expect(phoneServer(refused).claim('ab', 'cd', 'Phone')).rejects.toThrow(WrongCode)
    await expect(phoneServer(json({ code: 'P0001', message: 'other' }, 400)).claim('ab', 'cd', 'x')).rejects.toThrow(Offline)
    await expect(phoneServer(json({ ok: true })).claim('ab', 'cd', 'Phone')).resolves.toBeUndefined()
  })

  it('puts no token in the text of a failure', async () => {
    const failure = await phoneServer(answering(500, 'no')).manifest('5ec2e7').catch((error: unknown) => String(error))
    expect(failure).not.toContain('5ec2e7')
  })
})
