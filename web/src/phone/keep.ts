/**
 * Where the phone holds its key and its token (the plan's C7). In the app that is the plugin `Keep`, which encrypts the value
 * under a key of the Android Keystore; in a browser it is held in memory alone.
 */

import { type Bytes, fromHex, toHex } from './crypt.ts'

export type Keep = {
  get: () => Promise<{ value: string | null }>
  set: (options: { value: string }) => Promise<void>
  clear: () => Promise<void>
}

export type Pairing = { key: Bytes; token: Bytes }

export function memoryKeep(): Keep {
  let kept: string | null = null
  return {
    get: async () => ({ value: kept }),
    set: async ({ value }) => {
      kept = value
    },
    clear: async () => {
      kept = null
    },
  }
}

export function nativeKeep(): Keep {
  const capacitor = (globalThis as { Capacitor?: { Plugins?: { Keep?: Keep } } }).Capacitor
  return capacitor?.Plugins?.Keep ?? memoryKeep()
}

const HEX_32 = /^[0-9a-f]{64}$/

export async function readPairing(keep: Keep): Promise<Pairing | null> {
  const { value } = await keep.get()
  try {
    const { key, token } = JSON.parse(value ?? '') as { key: string; token: string }
    return HEX_32.test(key) && HEX_32.test(token) ? { key: fromHex(key), token: fromHex(token) } : null
  } catch {
    return null
  }
}

export async function writePairing(keep: Keep, { key, token }: Pairing): Promise<void> {
  await keep.set({ value: JSON.stringify({ key: toHex(key), token: toHex(token) }) })
}
