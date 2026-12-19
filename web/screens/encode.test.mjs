// The promo encoder's parts that need no ffmpeg and no film (screens/encode.mjs). Run with: node --test screens/encode.test.mjs
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import {
  FIRST_CRF,
  FPS,
  LIMIT_BYTES,
  MOST_CRF,
  concatList,
  encodeArgs,
  encodeScene,
  filmSeconds,
  findFfmpeg,
  missingText,
  nextCrf,
} from './encode.mjs'

const lines = (text) => text.trim().split('\n')

test('each frame lasts until the next one came, and the last until the filming ended', () => {
  const list = concatList([{ file: 'f00000.png', t: 10 }, { file: 'f00001.png', t: 10.02 }, { file: 'f00002.png', t: 10.05 }], 10.5)
  // Each picture is read at a thousand frames a second, so that its time is kept to the millisecond: at the image reader's own
  // 25, every time would be rounded to 40 ms.
  assert.deepEqual(lines(list), [
    'ffconcat version 1.0',
    "file 'f00000.png'",
    'option framerate 1000',
    'duration 0.020000',
    "file 'f00001.png'",
    'option framerate 1000',
    'duration 0.030000',
    "file 'f00002.png'",
    'option framerate 1000',
    'duration 0.450000',
    // The concat demuxer takes the last entry's duration only when a file follows it: the last frame is named again.
    "file 'f00002.png'",
    'option framerate 1000',
  ])
})

test('the film lasts from its first frame to the end of the filming, one frame of the video at least', () => {
  assert.equal(filmSeconds([{ file: 'b.png', t: 12 }, { file: 'a.png', t: 10.25 }], 16.5), 6.25)
  assert.equal(filmSeconds([{ file: 'a.png', t: 5 }], 5), 1 / FPS)
})

test('frames are put in the order of their times, and of two at one time the later one stays', () => {
  const list = concatList(
    [{ file: 'b.png', t: 2 }, { file: 'a.png', t: 1 }, { file: 'a2.png', t: 1 }, { file: 'c.png', t: 3 }],
    4,
  )
  assert.deepEqual(lines(list).filter((line) => line.startsWith('file')), ["file 'a2.png'", "file 'b.png'", "file 'c.png'", "file 'c.png'"])
  assert.deepEqual(lines(list).filter((line) => line.startsWith('duration')), ['duration 1.000000', 'duration 1.000000', 'duration 1.000000'])
})

test('the last frame lasts at least one frame of the video, when the filming ended as it came', () => {
  const durations = lines(concatList([{ file: 'a.png', t: 5 }], 5)).filter((line) => line.startsWith('duration'))
  assert.deepEqual(durations, [`duration ${(1 / FPS).toFixed(6)}`])
})

test('a quotation mark in a file name is kept inside the quoted name', () => {
  assert.match(concatList([{ file: "it's.png", t: 1 }], 2), /file 'it'\\''s\.png'/)
})

test('a film without frames is refused', () => {
  assert.throws(() => concatList([], 1), /no frames/i)
})

test('a file under 20 MB is kept at its CRF; one over it is made again at a CRF that should bring it under', () => {
  assert.equal(LIMIT_BYTES, 20_000_000)
  assert.ok(FIRST_CRF < MOST_CRF)
  assert.equal(nextCrf(FIRST_CRF, LIMIT_BYTES - 1, LIMIT_BYTES), null)
  // x264 halves the bitrate about every 6 CRF; the step aims at 90 % of the limit and is one at least.
  assert.equal(nextCrf(16, LIMIT_BYTES, LIMIT_BYTES), 17)
  assert.equal(nextCrf(16, LIMIT_BYTES * 1.5, LIMIT_BYTES), 21)
  assert.equal(nextCrf(16, LIMIT_BYTES * 4, LIMIT_BYTES), 16 + Math.ceil(6 * Math.log2(4 / 0.9)))
})

test('ffmpeg is the one GB_FFMPEG names, else the first on PATH', () => {
  const name = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg'
  const tools = path.join('C:', 'tools')
  const bin = path.join('D:', 'bin')
  const there = (...files) => (file) => files.includes(file)
  const own = path.join('E:', 'ff', 'ffmpeg.exe')
  assert.equal(findFfmpeg({ GB_FFMPEG: own, PATH: tools }, there(own, path.join(tools, name))), own)
  assert.equal(findFfmpeg({ GB_FFMPEG: own, PATH: tools }, there(path.join(tools, name))), null) // named, and not there
  const both = [tools, bin].join(path.delimiter)
  assert.equal(findFfmpeg({ PATH: both }, there(path.join(bin, name))), path.join(bin, name))
  assert.equal(findFfmpeg({ Path: both }, there(path.join(tools, name), path.join(bin, name))), path.join(tools, name))
  assert.equal(findFfmpeg({ PATH: both }, there()), null)
  assert.equal(findFfmpeg({}, there()), null)
})

test('a missing ffmpeg is said plainly, with where to get it', () => {
  const text = missingText({})
  assert.match(text, /ffmpeg was not found/)
  assert.match(text, /winget install --id Gyan\.FFmpeg -e/)
  assert.match(text, /GB_FFMPEG/)
  const own = path.join('E:', 'ff', 'ffmpeg.exe')
  assert.match(missingText({ GB_FFMPEG: own }), new RegExp(`GB_FFMPEG names ${own.replace(/[\\.]/g, '\\$&')}, and there is no file there`))
})

test('the video is H.264 at 60 frames a second in yuv420p, at the film\'s own size and length and the CRF chosen', () => {
  const args = encodeArgs({ list: 'concat.txt', out: 'x.mp4', crf: 18, width: 1080, height: 1350, seconds: 6.25 })
  const after = (flag) => args[args.indexOf(flag) + 1]
  assert.equal(after('-f'), 'concat')
  assert.equal(after('-i'), 'concat.txt')
  assert.equal(after('-vf'), 'scale=1080:1350:flags=lanczos,fps=60,format=yuv420p')
  assert.equal(after('-c:v'), 'libx264')
  assert.equal(after('-crf'), '18')
  assert.equal(after('-pix_fmt'), 'yuv420p')
  assert.equal(after('-r'), '60')
  // ffmpeg holds the last frame as long as the gap before it, past the end of the filming: the video is cut at the film's length.
  assert.equal(after('-t'), '6.250')
  assert.ok(args.includes('-an'))
  assert.equal(args.at(-1), 'x.mp4')
})

/**
 * A stand-in for ffmpeg: each run writes `out` at the size the list gives for its turn (a part of a file when it fails) and
 * answers the exit code; the CRFs it was asked for are kept.
 */
function fakeFfmpeg(turns) {
  const tried = []
  const run = (program, args) => {
    const crf = Number(args[args.indexOf('-crf') + 1])
    const turn = turns[tried.length]
    tried.push(crf)
    fs.writeFileSync(args.at(-1), Buffer.alloc(turn.size))
    return { status: turn.status ?? 0 }
  }
  return { run, tried }
}

function sceneIn(folder, run, limit) {
  const out = path.join(folder, 'scene.mp4')
  const said = []
  const done = encodeScene({
    ffmpeg: 'ffmpeg.exe', scene: 'scene', folder, list: path.join(folder, 'concat.txt'), out,
    width: 64, height: 48, seconds: 1, frames: 4, run, limit, log: (line) => said.push(line),
  })
  return { done, out, said }
}

test('a video ffmpeg could not finish is removed, so a broken file never reaches the design system', () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'gb-encode-'))
  try {
    const { run, tried } = fakeFfmpeg([{ size: 500, status: 1 }])
    const { done, out, said } = sceneIn(folder, run, 1000)
    assert.equal(done, false)
    assert.deepEqual(tried, [FIRST_CRF])
    assert.equal(fs.existsSync(out), false)
    assert.match(said.join('\n'), /ffmpeg could not encode scene \(exit code 1\)/)
  } finally {
    fs.rmSync(folder, { recursive: true, force: true })
  }
})

test(`a video still over the cap is tried once at CRF ${MOST_CRF} before it is given up`, () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'gb-encode-'))
  try {
    // 5,000 bytes over a cap of 1,000 at 16: the step aims at 34 or past it; the try at 34 comes in under the cap and is kept.
    const under = fakeFfmpeg([{ size: 5000 }, { size: 3000 }, { size: 900 }])
    const kept = sceneIn(folder, under.run, 1000)
    assert.equal(kept.done, true)
    assert.equal(under.tried[0], FIRST_CRF)
    assert.equal(under.tried.at(-1), MOST_CRF)
    assert.ok(under.tried.every((crf, index) => index === 0 || crf > under.tried[index - 1]))
    assert.equal(fs.statSync(kept.out).size, 900)
    assert.match(kept.said.join('\n'), new RegExp(`CRF ${MOST_CRF}`))
    // A step that would go past 34 goes to 34 once, and a file still over the cap there is removed.
    const over = fakeFfmpeg([{ size: 100_000 }, { size: 2000 }])
    const given = sceneIn(folder, over.run, 1000)
    assert.equal(given.done, false)
    assert.deepEqual(over.tried, [FIRST_CRF, MOST_CRF])
    assert.equal(fs.existsSync(given.out), false)
    assert.match(given.said.join('\n'), /stays over [\d.]+ MB at CRF 34/)
  } finally {
    fs.rmSync(folder, { recursive: true, force: true })
  }
})
