/**
 * Reads one picture, off the main process (a quarter of a second at 3440 × 1440, which the windows and the keys would wait
 * out): it is handed the picture as it starts, answers once, and is ended, and the picture goes with it (reader.ts).
 */
import { parentPort, workerData } from 'node:worker_threads'
import { readPicture } from './reading.js'

const { width, height, data } = workerData as { width: number; height: number; data: Uint8Array }
parentPort?.postMessage(readPicture({ width, height, bgra: data }))
