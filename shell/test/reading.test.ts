import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, expect, test, vi } from 'vitest'
import type { Picture } from '../src/capture.js'
import { readInWorker, workerStarter, type WorkerLike } from '../src/reader.js'
import { readPicture } from '../src/reading.js'
import { pixels } from '../../web/src/fixtures/png.js'

const SHELL = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const PAGE = pixels(new URL('../../web/src/fixtures/report-pages/danica-yae-odette-anastasya.png', import.meta.url))

/** The page as the screen gives it: blue, green, red. */
function screenPicture(): Picture {
  const bgra = Buffer.from(PAGE.data)
  for (let at = 0; at < bgra.length; at += 4) [bgra[at], bgra[at + 2]] = [bgra[at + 2], bgra[at]]
  return { width: PAGE.width, height: PAGE.height, bgra }
}
const blank = (value: number): Picture => ({ width: 320, height: 180, bgra: new Uint8Array(320 * 180 * 4).fill(value) })

test('a result goes to the core with the names the core has', () => {
  const read = readPicture(screenPicture())
  expect(read).toMatchObject({
    report: { day: '2026-12-22', window: 60, targets: 1, whole: true, own: true, seconds: 60, damage: 23798964, dps: 396649, crits: 191, hits: 268 },
  })
  const { report } = read as { report: { characters: Record<string, unknown>[] } }
  expect(report.characters[0]).toEqual({
    id: 10000147, name: 'Danica', damage: 443768, dps: 7396, biggest_hit: 75106, crits: 6, hits: 48,
    crit_rate: 14.3, crit_dmg: 98.2, atk: 3231, max_hp: 19778, energy_recharge: 217.8,
  })
  expect(Object.keys(report)).toEqual(['day', 'window', 'targets', 'whole', 'own', 'seconds', 'damage', 'dps', 'crits', 'hits', 'characters', 'check', 'minute'])
})

test('a black picture is no picture, whatever its fourth bytes say', () => {
  const black = blank(0)
  for (let at = 3; at < black.bgra.length; at += 4) black.bgra[at] = 255
  expect(readPicture(black)).toEqual({ problem: 'no_picture' })
  black.bgra[black.bgra.length - 4] = 1 // one blue pixel, the last: a picture, without the page
  expect(readPicture(black)).toEqual({ problem: 'no_report' })
})

test('why a page is not read stays in the shell', () => {
  const picture = screenPicture()
  // Yae Miko's damage laid over Danica's: the reader says what disagreed, and only the problem goes on.
  for (let y = 0; y < 40; y += 1) {
    const at = ((286 + y) * picture.width + 780) * 4
    picture.bgra.set(picture.bgra.slice(at, at + 200 * 4), ((286 + y) * picture.width + 516) * 4)
  }
  expect(readPicture(picture)).toEqual({ problem: 'unreadable' })
})

/** A worker that answers, fails or ends as the test says. */
function fakeWorker() {
  const listeners = new Map<string, (value: unknown) => void>()
  const worker: WorkerLike = {
    on: (event: string, listener: (value: any) => void) => listeners.set(event, listener),
    terminate: vi.fn(async () => 0),
  }
  return { worker, emit: (event: string, value?: unknown) => listeners.get(event)?.(value) }
}

test('the worker is handed its own copy, the picture is wiped here, and the worker is ended with its answer', async () => {
  const fake = fakeWorker()
  const picture = blank(7)
  let handed: Uint8Array | null = null
  const answer = readInWorker(picture, (data, transfer) => {
    handed = data.data
    expect(transfer).toEqual([data.data.buffer])
    return fake.worker
  })
  expect(handed![0]).toBe(7)
  expect(picture.bgra.every((byte) => byte === 0)).toBe(true)
  fake.emit('message', { problem: 'no_report' })
  expect(await answer).toEqual({ problem: 'no_report' })
  expect(fake.worker.terminate).toHaveBeenCalledTimes(1)
})

test('a worker that throws, ends without a word, cannot start or does not answer is a page not read', async () => {
  for (const event of ['error', 'exit']) {
    const fake = fakeWorker()
    const answer = readInWorker(blank(7), () => fake.worker)
    fake.emit(event, new Error('made up'))
    expect(await answer, event).toEqual({ problem: 'unreadable' })
    expect(fake.worker.terminate).toHaveBeenCalledTimes(1)
  }
  const picture = blank(7)
  expect(
    await readInWorker(picture, () => {
      throw new Error('made up')
    }),
  ).toEqual({ problem: 'unreadable' })
  expect(picture.bgra[0]).toBe(0)
  vi.useFakeTimers()
  const silent = fakeWorker()
  const answer = readInWorker(blank(7), () => silent.worker)
  await vi.advanceTimersByTimeAsync(20_000)
  expect(await answer).toEqual({ problem: 'unreadable' })
  expect(silent.worker.terminate).toHaveBeenCalledTimes(1)
  vi.useRealTimers()
})

// The worker as the build makes it: compiled, and started from its file.
let built = ''
beforeAll(() => {
  built = mkdtempSync(join(tmpdir(), 'gb-reader-'))
  const tsc = createRequire(import.meta.url).resolve('typescript/bin/tsc')
  execFileSync(process.execPath, [tsc, '-p', SHELL, '--outDir', built])
}, 60_000)
afterAll(() => {
  if (built !== '') rmSync(built, { recursive: true, force: true })
})

test('the compiled worker reads a page', { timeout: 30_000 }, async () => {
  const start = workerStarter(join(built, 'reader-worker.js'))
  expect(await readInWorker(screenPicture(), start)).toMatchObject({ report: { dps: 396649 } })
})
