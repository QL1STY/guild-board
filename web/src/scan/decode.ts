/** Finds a QR code in the pixels of a picture: a camera's frame, or a whole screen with a small code somewhere in it. */

import jsQR from 'jsqr'

export type Pixels = { data: Uint8ClampedArray; width: number; height: number }

export function findCode({ data, width, height }: Pixels): string | null {
  return jsQR(data, width, height)?.data || null
}
