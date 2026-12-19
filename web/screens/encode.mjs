/**
 * Encodes the promo footage that `npm run promo` films (screens/promo.spec.ts) into MP4 files for Claude's design system (the
 * winter design, section 11.2). The spec leaves each scene's frames in `promo/.frames/<scene>/` of the pictures' folder (the
 * `screenshots` folder at the root of the repository, which git ignores, or the folder GB_SCREENS_DIR names), as PNG files with
 * `frames.json`: each frame's time from Chrome DevTools' screencast, and when the filming ended. Here each frame lasts until the
 * next one came (ffmpeg's concat demuxer with durations), and the film is made 60 frames a second (`fps=60`), H.264 in yuv420p.
 * The CRF starts high in quality and goes up until the file is under 20 MB, the design system's cap. Each `<scene>.mp4` goes
 * into `promo/`, and its frames are deleted once it is written.
 *
 * ffmpeg is a developer tool on this PC only, never shipped or run by Guild Board: the one GB_FFMPEG names, else the first on
 * PATH. Run with `node screens/encode.mjs` from web/ (npm run promo does, after the filming; `--check`, before it, only says
 * whether ffmpeg is there). Its parts that need no ffmpeg are tested with `node --test screens/encode.test.mjs`.
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

/** The design system's cap on a file: 20 MB. */
export const LIMIT_BYTES = 20_000_000
/** The frames a second of every video. */
export const FPS = 60
/** The first CRF tried: a high bitrate. x264 halves the bitrate about every 6 CRF. */
export const FIRST_CRF = 16
/** The highest CRF tried, once at least before a scene over the cap is given up: beyond it the scene is made shorter instead. */
export const MOST_CRF = 34

/** The pictures' folder, as screens/out.ts names it: GB_SCREENS_DIR, else `screenshots` at the root of the repository. */
export function screensOut(env = process.env) {
  return env.GB_SCREENS_DIR
    ? path.resolve(env.GB_SCREENS_DIR)
    : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'screenshots')
}

/**
 * The concat demuxer's list for frames filmed at their times (seconds): each frame lasts until the next one came, the last until
 * the filming ended, and at least one frame of the video. Of two frames at one time the later one is kept. Each picture is read
 * at a thousand frames a second (`option framerate 1000`), so that its time is kept to the millisecond: at the image reader's
 * own 25, every time would be rounded to 40 ms. The demuxer takes the last entry's duration only when a file follows it, so the
 * last frame is named again.
 */
export function concatList(frames, ended) {
  if (frames.length === 0) throw new Error('The film has no frames to encode.')
  const sorted = frames.map((frame, order) => ({ ...frame, order })).sort((one, other) => one.t - other.t || one.order - other.order)
  const kept = sorted.filter((frame, index) => index === sorted.length - 1 || frame.t < sorted[index + 1].t)
  const entry = (file) => [`file '${file.replaceAll("'", "'\\''")}'`, 'option framerate 1000']
  const lines = ['ffconcat version 1.0']
  kept.forEach((frame, index) => {
    const next = index + 1 < kept.length ? kept[index + 1].t : Math.max(ended, frame.t + 1 / FPS)
    lines.push(...entry(frame.file), `duration ${(next - frame.t).toFixed(6)}`)
  })
  lines.push(...entry(kept.at(-1).file))
  return `${lines.join('\n')}\n`
}

/** How long the film lasts: from its first frame to the end of the filming, and one frame of the video at least. */
export function filmSeconds(frames, ended) {
  const first = Math.min(...frames.map((frame) => frame.t))
  return Math.max(ended - first, 1 / FPS)
}

/**
 * The CRF to make the video again at, when the file made at `crf` is `size` bytes; null when it is under the cap. The step aims
 * at 90 % of the cap, x264 halving the bitrate about every 6 CRF, and is one at least.
 */
export function nextCrf(crf, size, limit = LIMIT_BYTES) {
  if (size < limit) return null
  return crf + Math.max(1, Math.ceil(6 * Math.log2(size / (limit * 0.9))))
}

/** ffmpeg's program: the one GB_FFMPEG names (null when there is no file there), else the first on PATH; null when none. */
export function findFfmpeg(env = process.env, exists = fs.existsSync) {
  if (env.GB_FFMPEG) return exists(env.GB_FFMPEG) ? env.GB_FFMPEG : null
  const name = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg'
  const folders = (env.PATH ?? env.Path ?? '').split(path.delimiter).map((one) => one.trim().replace(/^"(.*)"$/, '$1'))
  for (const folder of folders.filter(Boolean)) {
    const program = path.join(folder, name)
    if (exists(program)) return program
  }
  return null
}

/** What the player is told when ffmpeg is not found. */
export function missingText(env = process.env) {
  if (env.GB_FFMPEG) return `GB_FFMPEG names ${env.GB_FFMPEG}, and there is no file there. Name ffmpeg.exe itself, or leave GB_FFMPEG out to use the one on PATH.`
  return [
    'ffmpeg was not found on PATH, and the footage needs it to be encoded.',
    'Install it with: winget install --id Gyan.FFmpeg -e (or download a build from https://ffmpeg.org/download.html),',
    'then open a new terminal and run npm run promo again, or name ffmpeg.exe in GB_FFMPEG.',
    'It is a developer tool for the footage only: Guild Board never ships or runs it.',
  ].join('\n')
}

/**
 * ffmpeg's arguments for one video: the concat list in, H.264 at 60 frames a second in yuv420p, at the film's size, out. It is cut
 * at the film's length (`seconds`): ffmpeg would hold the last frame as long as the gap before it, past the end of the filming.
 */
export function encodeArgs({ list, out, crf, width, height, seconds }) {
  return [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'concat', '-safe', '0', '-i', list,
    '-vf', `scale=${width}:${height}:flags=lanczos,fps=${FPS},format=yuv420p`,
    '-c:v', 'libx264', '-preset', 'slow', '-profile:v', 'high', '-crf', String(crf), '-pix_fmt', 'yuv420p',
    '-r', String(FPS), '-t', seconds.toFixed(3), '-movflags', '+faststart', '-an',
    out,
  ]
}

/**
 * Encodes one filmed scene into `out`: at CRF 16 first, then up by `nextCrf` until the file is under the cap, the last try at
 * CRF 34 (a step past it goes to 34 once). Answers whether the video was written. A file ffmpeg left when it failed, or one still
 * over the cap at 34, is removed, so that a broken or too large video never reaches the design system's Footage; the frames stay.
 * `run` is ffmpeg's runner (spawnSync), `log` where the lines go.
 */
export function encodeScene({
  ffmpeg, scene, folder, list, out, width, height, seconds, frames, limit = LIMIT_BYTES, run = spawnSync, log = console.log,
}) {
  for (let crf = FIRST_CRF; ; ) {
    const ran = run(ffmpeg, encodeArgs({ list, out, crf, width, height, seconds }), { stdio: 'inherit' })
    if (ran.status !== 0) {
      fs.rmSync(out, { force: true })
      log(`ffmpeg could not encode ${scene} (${ran.error?.message ?? `exit code ${ran.status}`}). Its frames stay in ${folder}.`)
      return false
    }
    const size = fs.statSync(out).size
    const next = nextCrf(crf, size, limit)
    if (next === null) {
      log(`${path.basename(out)}: ${(size / 1e6).toFixed(1)} MB, ${seconds.toFixed(1)} s from ${frames} frames, CRF ${crf}`)
      return true
    }
    if (crf >= MOST_CRF) {
      fs.rmSync(out, { force: true })
      log(`${scene} stays over ${limit / 1e6} MB at CRF ${crf}. Make the scene shorter in screens/promo.spec.ts. Its frames stay in ${folder}.`)
      return false
    }
    crf = Math.min(next, MOST_CRF)
  }
}

/** With `--check`, only whether ffmpeg is there, before the filming (npm run promo); else encodes every filmed scene. Answers the exit code. */
function main(args) {
  if (args.includes('--check')) {
    if (findFfmpeg() !== null) return 0
    console.log(missingText())
    return 1
  }
  const promo = path.join(screensOut(), 'promo')
  const filmed = path.join(promo, '.frames')
  const scenes = fs.existsSync(filmed)
    ? fs.readdirSync(filmed).filter((name) => fs.existsSync(path.join(filmed, name, 'frames.json'))).sort()
    : []
  if (scenes.length === 0) {
    console.log(`There is no filmed scene in ${filmed}. npm run promo films the scenes, then encodes them.`)
    return 1
  }
  const ffmpeg = findFfmpeg()
  if (ffmpeg === null) {
    console.log(missingText())
    return 1
  }
  for (const scene of scenes) {
    const folder = path.join(filmed, scene)
    const film = JSON.parse(fs.readFileSync(path.join(folder, 'frames.json'), 'utf8'))
    const list = path.join(folder, 'concat.txt')
    fs.writeFileSync(list, concatList(film.frames, film.ended))
    const out = path.join(promo, `${scene}.mp4`)
    const seconds = filmSeconds(film.frames, film.ended)
    if (!encodeScene({ ffmpeg, scene, folder, list, out, width: film.width, height: film.height, seconds, frames: film.frames.length })) {
      return 1
    }
    fs.rmSync(folder, { recursive: true, force: true })
  }
  if (fs.readdirSync(filmed).length === 0) fs.rmSync(filmed, { recursive: true, force: true })
  console.log(`The footage is in ${promo}.`)
  return 0
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  process.exitCode = main(process.argv.slice(2))
}
