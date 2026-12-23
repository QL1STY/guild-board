/*
 * Learns the shapes of the game's letters from screenshots of the map's Report page, and writes web/src/results/shapes.ts.
 *
 *     node --experimental-strip-types tools/report-reader/learn.mjs <folder> [--write | --check]
 *
 * The folder holds the screenshots as raw pixels and `all.json`, which says what each of them reads (tools/report-reader/README.md):
 * they show the player's UID and stay out of the repository. --check leaves each picture out in turn, learns from the others and reads it.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const from = (name) => import(pathToFileURL(path.join(ROOT, 'web', 'src', 'results', name)).href)
const { cutLine, lastWord, runs, ROWS, TYPE, mostLike, signs, widthOf } = await from('lines.ts')
const { findReport } = await from('place.ts')
const report = await from('report.ts')

const folder = process.argv[2]
const { pictures, truth } = JSON.parse(readFileSync(path.join(folder, 'all.json'), 'utf8'))
const pixels = (p) => ({ width: p.width, height: p.height, data: readFileSync(path.join(folder, p.file)) })

/** Every text of a page whose words are known, and its place. */
function texts(n) {
  const t = truth[n]
  if (t.rows !== undefined) return t.rows.map(({ text, ...box }) => ({ text, box, gap: 0 }))
  const out = []
  const add = (text, box, gap = 0) => out.push({ text, box, gap })
  const { xs, width } = report.cards(t.cards.length)
  add('Perygeum', { x: 98, y: 48, w: 170, h: 44, size: 30 })
  add(t.head, report.HEAD)
  add(t.day, report.DAY, 14)
  add(`${t.total} damage`, report.TOTAL)
  add(t.line, report.UNDER)
  add('Target', { x: 278, y: 678, w: 174, h: 28, size: 19 })
  add('Ruin Guard', { x: 278, y: 706, w: 174, h: 42, size: 27 })
  add('1 enemy', { x: 278, y: 748, w: 174, h: 30, size: 20 })
  add('Damage every 2 s', { x: 520, y: 630, w: 240, h: 32, size: 20 })
  add(t.peak, { x: 950, y: 630, w: 172, h: 32, size: 20 })
  add('Reactions', { x: 1176, y: 630, w: 200, h: 32, size: 20 })
  t.reactions.forEach((name, i) => add(name, { x: 1176, y: 666 + i * 29, w: 250, h: 29, size: 20 }))
  t.elements.forEach((name, i) => add(name, { x: 92 + (i % 2) * 210, y: 522 + Math.floor(i / 2) * 28, w: 78, h: 26, size: 19 }))
  t.cards.forEach(([name, damage, share, ...values], i) => {
    const x = xs[i]
    add(name, report.nameBox(x, width))
    add(damage, report.damageBox(x, width))
    add(share, { x: x + width - 90, y: 323, w: 76, h: 32, size: 19 })
    values.slice(0, 8).forEach((value, line) => add(value, report.lineBox(x, width, line), 12))
    for (const [line, label] of [[0, 'DPS'], [2, 'Crits'], [3, 'CRIT Rate'], [4, 'CRIT DMG'], [5, 'ATK'], [6, 'Max HP'], [7, 'Recharge']]) {
      add(label, { ...report.lineBox(x, width, line), w: 104, size: 18 })
    }
  })
  return out
}

/** The mean of the samples of one letter, at their middle width. */
function mean(samples) {
  const cols = samples.map((s) => s.cols).sort((a, b) => a - b)[Math.floor(samples.length / 2)]
  const ink = new Float32Array(cols * ROWS)
  let count = 0
  for (const s of samples) {
    if (Math.abs(s.cols - cols) > 2) continue
    count += 1
    for (let c = 0; c < cols; c += 1) {
      const at = cols === 1 ? 0 : (c * (s.cols - 1)) / (cols - 1)
      const low = Math.floor(at)
      const high = Math.min(s.cols - 1, low + 1)
      for (let r = 0; r < ROWS; r += 1) ink[c * ROWS + r] += s.ink[low * ROWS + r] * (1 - at + low) + s.ink[high * ROWS + r] * (at - low)
    }
  }
  return { cols, ink: ink.map((v) => v / count) }
}

/** Where each letter of `text` lies in the line, by the shapes that are known; a letter with none takes what is left between its neighbours. */
function lay(line, shapes, text) {
  const letters = signs(text)
  const n = line.cols
  const blank = new Float32Array(n)
  for (let c = 0; c < n; c += 1) for (let r = 0; r < ROWS; r += 1) blank[c] += line.ink[c * ROWS + r] ** 2
  let best = new Float64Array(n + 1).fill(Infinity)
  best[0] = 0
  const from = []
  const settle = (row, back) => { for (let c = 0; c < n; c += 1) if (row[c] + blank[c] < row[c + 1]) { row[c + 1] = row[c] + blank[c]; back[c + 1] = back[c] } }
  settle(best, [])
  for (const letter of letters) {
    const next = new Float64Array(n + 1).fill(Infinity)
    const back = []
    const shape = shapes[letter]
    for (let c = 0; c < n; c += 1) {
      if (best[c] === Infinity) continue
      for (let w = shape?.cols ?? 6; w <= (shape?.cols ?? 26) && c + w <= n; w += 1) {
        let cost = 14
        if (shape !== undefined) { cost = 0; for (let i = 0, at = c * ROWS; i < w * ROWS; i += 1, at += 1) cost += (line.ink[at] - shape.ink[i]) ** 2 }
        if (best[c] + cost < next[c + w]) { next[c + w] = best[c] + cost; back[c + w] = [c, c + w] }
      }
    }
    settle(next, back)
    from.push(back)
    best = next
  }
  const out = []
  for (let i = letters.length - 1, at = n; i >= 0; i -= 1) { const place = from[i][at]; if (!place) return null; out.unshift(place); at = place[0] }
  return { places: out, cost: best[n] / letters.length }
}

export function learn(chosen) {
  const lines = chosen.flatMap((p) => {
    const picture = pixels(p)
    const place = findReport(picture)
    return texts(p.n).flatMap(({ text, box, gap }) => {
      const line = cutLine(picture, place, box)
      return line === null ? [] : [{ text, line: gap > 0 ? lastWord(line, (gap * TYPE) / box.size) : line }]
    })
  })
  const samples = {}
  const keep = (letter, line, a, b) => (samples[letter] ??= []).push({ cols: b - a, ink: line.ink.slice(a * ROWS, b * ROWS) })
  const touching = []
  for (const { text, line } of lines) {
    const letters = signs(text)
    const found = runs(line)
    if (found.length !== letters.length) touching.push({ text, line })
    else found.forEach(([a, b], i) => keep(letters[i], line, Math.max(0, a - 1), Math.min(line.cols, b + 1)))
  }
  const shapes = Object.fromEntries(Object.entries(samples).map(([letter, all]) => [letter, mean(all)]))
  // The letters that never stand alone: taken from between the known ones, in the lines where those lie well. The first guess of a
  // shape places it better in the next round.
  for (let round = 0; round < 4; round += 1) {
    const apart = {}
    for (const { text, line } of touching) {
      const letters = signs(text)
      if (letters.every((letter) => letter in samples)) continue
      const laid = lay(line, shapes, text)
      if (laid === null || laid.cost > 16) continue
      laid.places.forEach(([a, b], i) => {
        if (letters[i] in samples) return
        const inside = runs({ cols: b - a, ink: line.ink.slice(a * ROWS, b * ROWS) }, 0.2)
        if (inside.length === 0) return
        const left = a + inside[0][0] - 1
        const right = a + inside.at(-1)[1] + 1
        const wide = right - left - 2
        // As wide as the map says the letter is, but for the space around it: anything else is a piece of its neighbours.
        if (left < 0 || right > line.cols || wide > widthOf(letters[i]) + 1 || wide < widthOf(letters[i]) * 0.6) return
        ;(apart[letters[i]] ??= []).push({ cols: right - left, ink: line.ink.slice(left * ROWS, right * ROWS), cost: laid.cost })
      })
    }
    // The better half of the lines teaches: a badly laid one blurs the shape.
    for (const [letter, all] of Object.entries(apart)) shapes[letter] = mean(all.sort((x, y) => x.cost - y.cost).slice(0, Math.max(3, Math.ceil(all.length / 2))))
  }
  return shapes
}

const LEARNT = new Set(['full', '1080p', '900p'])
const teaches = (p) => LEARNT.has(p.kind) && truth[p.n].teaches !== false
const isPage = (n) => truth[n].cards !== undefined
const num = (text) => Number(text.replace(/[ ,%]/g, ''))

/** What a reading has other than the truth. */
function misses(reading, t) {
  if (!('report' in reading)) return [`${reading.problem} ${reading.at ?? ''}`]
  const r = reading.report
  const out = []
  if (r.damage !== num(t.total) || r.dps !== num(t.dps) || r.day !== t.dayIso) out.push(`team ${r.damage} ${r.dps} ${r.day}`)
  r.characters.forEach((c, i) => {
    const have = [c.name, c.damage, null, c.dps, c.biggestHit, `${c.crits} of ${c.hits}`, c.critRate, c.critDmg, c.atk, c.maxHp, c.energyRecharge]
    have.forEach((v, k) => { if (v !== null && v !== (k === 0 || k === 5 ? t.cards[i][k] : num(t.cards[i][k]))) out.push(`${t.cards[i][0]}: ${v} for ${t.cards[i][k]}`) })
  })
  return out
}

if (process.argv.includes('--check')) {
  let right = 0
  for (const n of [...truth.keys()].filter(isPage)) {
    const shapes = learn(pictures.filter((p) => p.n !== n && teaches(p)))
    for (const p of pictures.filter((q) => q.n === n)) {
      const wrong = misses(report.readReport(pixels(p), shapes), truth[n])
      if (wrong.length === 0) right += 1
      else console.log(`picture ${n}, ${p.kind}: ${wrong.join('; ')}`)
    }
  }
  console.log(`${right} of ${pictures.filter((p) => isPage(p.n)).length} pages read whole, each by what the other pictures taught`)
}
const shapes = learn(pictures.filter(teaches))
console.log(`${Object.keys(shapes).length} letters: ${Object.keys(shapes).sort().join('')}`)
if (process.argv.includes('--check')) {
  // A name whose first letter was never seen: how sure is it still?
  const names = Object.values(report.NAMES)
  let sure = 0
  let wrong = 0
  let all = 0
  for (const p of pictures.filter((q) => q.kind === 'full' && isPage(q.n))) {
    const picture = pixels(p)
    const place = findReport(picture)
    const { xs, width } = report.cards(4)
    truth[p.n].cards.forEach(([name], i) => {
      for (const letter of new Set(signs(name))) {
        const { [letter]: _, ...rest } = shapes
        const found = mostLike(cutLine(picture, place, report.nameBox(xs[i], width)), rest, names)
        all += 1
        if (!report.believed(found)) continue
        if (found.text === name) sure += 1
        else { wrong += 1; console.log(`${name} without ${letter}: ${found.text}, cost ${found.cost.toFixed(1)}, lead ${found.lead.toFixed(1)}`) }
      }
    })
  }
  console.log(`names with one letter unknown: ${sure} of ${all} known, ${wrong} taken for another`)
  // A sheet of names, which taught nothing: every one of them read.
  for (const p of pictures.filter((q) => truth[q.n].names)) {
    const picture = pixels(p)
    const place = findReport(picture)
    const read = truth[p.n].rows.map(({ text, ...box }) => ({ text, found: mostLike(cutLine(picture, place, box), shapes, names) }))
    const right = read.filter(({ text, found }) => report.believed(found) && found.text === text)
    const taken = read.filter(({ text, found }) => report.believed(found) && found.text !== text)
    const doubt = read.filter(({ found }) => !report.believed(found))
    console.log(`the sheet of names, ${p.kind}: ${right.length} of ${read.length} read, ${taken.length} taken for another${doubt.length ? `, in doubt ${doubt.map(({ text, found }) => `${text} (${found.text} ${found.cost.toFixed(1)}, ${found.lead.toFixed(1)})`).join(', ')}` : ''}; highest cost ${Math.max(...right.map(({ found }) => found.cost)).toFixed(1)}, least lead ${Math.min(...right.map(({ found }) => found.lead)).toFixed(1)}`)
  }
}
if (process.argv.includes('--write')) {
  // Four bits a pixel, two pixels a byte.
  const packed = Object.entries(shapes).sort(([a], [b]) => (a < b ? -1 : 1)).map(([letter, { cols, ink }]) => {
    const bytes = Buffer.alloc(Math.ceil(ink.length / 2))
    ink.forEach((v, i) => { bytes[i >> 1] |= Math.round(Math.min(1, v) * 15) << (i % 2 === 0 ? 4 : 0) })
    return `  ${JSON.stringify(letter)}: [${cols}, '${bytes.toString('base64')}'],`
  })
  writeFileSync(path.join(ROOT, 'web', 'src', 'results', 'shapes.ts'), `/* Written by tools/report-reader/learn.mjs: do not edit. The shapes of the letters on the map's Report page, as screenshots show them. */
import { ROWS, type Shapes } from './lines.ts'

const PACKED: Record<string, [number, string]> = {
${packed.join('\n')}
}

export const SHAPES: Shapes = Object.fromEntries(Object.entries(PACKED).map(([letter, [cols, text]]) => {
  const bytes = atob(text)
  return [letter, { cols, ink: Float32Array.from({ length: cols * ROWS }, (_, i) => ((bytes.charCodeAt(i >> 1) >> (i % 2 === 0 ? 4 : 0)) & 15) / 15) }]
}))
`)
  console.log('written web/src/results/shapes.ts')
}
