/**
 * The reading of one picture in a thread of its own (reader-worker.ts). The thread is given the only copy that is left, and
 * ends with its answer: nothing of the picture stays behind, also when the reading throws or never answers.
 */
import { Worker } from 'node:worker_threads'
import type { Picture } from './capture.js'
import type { Outcome } from './reading.js'

/** A reading takes a fraction of a second: one that has said nothing by now will not. */
const TIMEOUT_MS = 15_000

export interface WorkerPicture {
  width: number
  height: number
  data: Uint8Array
}

/** The part of a Node worker that is used here. */
export interface WorkerLike {
  on(event: 'message' | 'error' | 'exit', listener: (value: any) => void): unknown
  terminate(): Promise<unknown>
}

export type StartWorker = (picture: WorkerPicture, transfer: ArrayBuffer[]) => WorkerLike

/** Starts the reader's compiled file, `reader-worker.js`, with a picture that is moved to it and not copied. */
export function workerStarter(file: string): StartWorker {
  return (picture, transfer) => new Worker(file, { workerData: picture, transferList: transfer })
}

/** What `picture` holds, which is wiped here: a failure of the reading is a page that could not be read. */
export function readInWorker(picture: Picture, start: StartWorker): Promise<Outcome> {
  const failed: Outcome = { problem: 'unreadable' }
  let worker: WorkerLike
  try {
    const data = new Uint8Array(picture.bgra) // a buffer of its own, which can be moved
    worker = start({ width: picture.width, height: picture.height, data }, [data.buffer])
  } catch {
    return Promise.resolve(failed)
  } finally {
    picture.bgra.fill(0)
  }
  return new Promise((resolve) => {
    let done = false
    const end = (outcome: Outcome): void => {
      if (done) return
      done = true
      clearTimeout(timer)
      void worker.terminate().catch(() => undefined)
      resolve(outcome)
    }
    const timer = setTimeout(() => end(failed), TIMEOUT_MS)
    worker.on('message', (outcome: Outcome) => end(outcome))
    worker.on('error', () => end(failed))
    worker.on('exit', () => end(failed))
  })
}

/** What reads a picture, with the reader's compiled file: `main.ts` is handed this, and no picture. */
export function resultReader(file: string): (picture: Picture) => Promise<Outcome> {
  const start = workerStarter(file)
  return (picture) => readInWorker(picture, start)
}
