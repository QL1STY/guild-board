/** Answers a page's request from the copy, in place of the core (the design, section 4). Nothing is asked of anyone. */

import { ApiError, type Transport } from '../api.ts'
import type { Clock } from './clock.ts'
import type { Copy } from './copy.ts'

export const NOT_ON_PHONE = 'This is not on the phone.'
export const ONLY_SHOWS = 'The phone only shows what your PC sent.'

/** A part of the copy (the plan's C2): one answer, or the answers from each moment at which it changes. */
export type Part = { answer: unknown } | { frames: { from: string; answer: unknown }[]; until: string }

/** The answer of a part at `now`: of frames, the last that has begun; the first before it, and the last for good after `until`. */
export function frameAt(part: Part, now: Date): unknown {
  if (!('frames' in part)) return part.answer
  let found = part.frames[0]
  for (const frame of part.frames) if (Date.parse(frame.from) <= now.getTime()) found = frame
  return found?.answer
}

export function phoneTransport(copy: Pick<Copy, 'part'>, clock: Pick<Clock, 'now'>): Transport {
  return async (method, path) => {
    if (method !== 'GET') throw new ApiError(409, ONLY_SHOWS)
    const part = copy.part(path)
    const answer = typeof part === 'object' && part !== null ? frameAt(part as Part, clock.now()) : undefined
    if (answer === undefined) throw new ApiError(404, NOT_ON_PHONE)
    return structuredClone(answer)
  }
}
