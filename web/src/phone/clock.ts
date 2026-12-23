/** The device's clock, set right by the server's when the two differ by over 60 seconds (the design, section 4). */

export type Clock = { now: () => Date; set: (serverNow: string) => void }

const ALLOWED_MS = 60_000

export function phoneClock(device: () => number = Date.now): Clock {
  let ahead = 0
  return {
    now: () => new Date(device() + ahead),
    set(serverNow) {
      const difference = Date.parse(serverNow) - device()
      if (!Number.isNaN(difference)) ahead = Math.abs(difference) > ALLOWED_MS ? difference : 0
    },
  }
}
