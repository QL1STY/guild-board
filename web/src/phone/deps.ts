/* The one place the screens meet the phone's data (copy.ts and what it is made of) and the code reader (../scan/). */
import { setTransport } from '../api.ts'
import { phoneClock } from './clock.ts'
import { Copy, idbStore, type Refreshed } from './copy.ts'
import { nativeKeep } from './keep.ts'
import { phoneServer } from './server.ts'
import { frameAt, phoneTransport, type Part } from './transport.ts'

export { readCode } from '../scan/code.ts'
export { findCode } from '../scan/decode.ts'
export { Offline, WrongCode } from './server.ts'
export type Refresh = Refreshed

const clock = phoneClock()
const copy = new Copy({ server: phoneServer(), keep: nativeKeep(), store: idbStore(), clock })
// Nothing on the phone ever asks a core: a page's request is answered from the copy.
setTransport(phoneTransport(copy, clock))

/** Reads what the phone keeps; false with nothing kept. */
export async function start(): Promise<boolean> {
  await copy.load()
  return copy.paired
}

export const pair = (key: Uint8Array, code: Uint8Array, name: string): Promise<void> => copy.pair(key, code, name)

export const refresh = (): Promise<Refresh> => copy.refresh()

/** The player's Disconnect. Throws `Offline`, and keeps everything, until the server has answered. */
export const disconnect = (): Promise<void> => copy.disconnect()

export const now = (): Date => clock.now()

/** The number of the copy that is shown. */
export const number = (): number | null => copy.manifest?.number ?? null

export const age = (at: Date): number | null => copy.age(at)

/** The answer the PC would give at `at`, from the copy; null for a route the copy lacks. */
export function answer<T>(route: string, at: Date): T | null {
  const part = copy.part(route) as Part | undefined
  return part === undefined || part === null ? null : ((frameAt(part, at) as T | undefined) ?? null)
}

/** The official address of one of the PC's pictures, where the copy names it. */
export function picture(address: string): string | null {
  const part = copy.part('pictures') as { answer?: Record<string, string> } & Record<string, unknown> | undefined
  const map = (part?.answer ?? part) as Record<string, string> | undefined
  return map?.[address] ?? null
}
