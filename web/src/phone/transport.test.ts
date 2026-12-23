import { describe, expect, it } from 'vitest'

import { ApiError } from '../api.ts'
import { frameAt, NOT_ON_PHONE, phoneTransport } from './transport.ts'

const at = (time: string) => new Date(`2026-12-22T${time}Z`)
const framed = {
  frames: [
    { from: '2026-12-22T10:00:00+00:00', answer: { ready: 0 } },
    { from: '2026-12-22T15:30:00+00:00', answer: { ready: 1 } },
  ],
  until: '2026-12-29T10:00:00+00:00',
}

describe('the frame of a moment', () => {
  it('is the last that has begun', () => {
    expect(frameAt(framed, at('09:00:00'))).toEqual({ ready: 0 }) // a clock behind the PC's
    expect(frameAt(framed, at('15:29:59'))).toEqual({ ready: 0 })
    expect(frameAt(framed, at('15:30:00'))).toEqual({ ready: 1 })
    expect(frameAt(framed, new Date('2027-01-05T00:00:00Z'))).toEqual({ ready: 1 })
  })

  it('is the answer of a part with no frames', () => {
    expect(frameAt({ answer: { n: 1 } }, at('10:00:00'))).toEqual({ n: 1 })
  })
})

describe("the phone's transport", () => {
  const parts: Record<string, unknown> = { '/api/timers': framed, '/api/primogems': { answer: { n: 1 } }, '/api/odd': { other: 1 } }
  let now = at('10:00:00')
  const transport = phoneTransport({ part: (route) => parts[route] }, { now: () => now })

  it("answers a page's request from the copy, by the clock", async () => {
    expect(await transport('GET', '/api/primogems', undefined)).toEqual({ n: 1 })
    expect(await transport('GET', '/api/timers', undefined)).toEqual({ ready: 0 })
    now = at('16:00:00')
    expect(await transport('GET', '/api/timers', undefined)).toEqual({ ready: 1 })
  })

  it('gives each asker an answer of its own', async () => {
    const answer = (await transport('GET', '/api/primogems', undefined)) as { n: number }
    answer.n = 5
    expect(await transport('GET', '/api/primogems', undefined)).toEqual({ n: 1 })
  })

  it('refuses anything but GET', async () => {
    for (const method of ['POST', 'PUT', 'DELETE'] as const) {
      await expect(transport(method, '/api/primogems', {})).rejects.toMatchObject({ status: 409 })
    }
  })

  it('has nothing for a route that is not in the copy, or a part it cannot read', async () => {
    for (const path of ['/api/status', '/api/primogems?x=1', '/api/odd', 'toString']) {
      const failure = await transport('GET', path, undefined).catch((error: unknown) => error)
      expect(failure).toBeInstanceOf(ApiError)
      expect(failure).toMatchObject({ status: 404, message: NOT_ON_PHONE })
    }
  })
})
