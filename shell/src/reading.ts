/**
 * A picture of the screen to what the core is told of it (`map_result`): the result on the map's Report page, in the names the
 * core has, or why there is none. The reader is the interface's (results/, copied by the build). Nothing here keeps, writes or
 * logs the picture or a number of it, and what did not agree on a page goes no further than this file.
 */
import type { Picture } from './capture.js'
import { readReport, type Report } from './results/report.js'
import { SHAPES } from './results/shapes.js'

export type Outcome = { report: WireReport } | { problem: 'no_report' | 'unreadable' | 'no_picture' }

export type WireReport = Omit<Report, 'characters'> & { characters: ReturnType<typeof wireCharacter>[] }

function wireCharacter(c: Report['characters'][number]) {
  const { biggestHit, critRate, critDmg, maxHp, energyRecharge, ...same } = c
  const { id, name, damage, dps, crits, hits, atk } = same
  return { id, name, damage, dps, biggest_hit: biggestHit, crits, hits, crit_rate: critRate, crit_dmg: critDmg, atk, max_hp: maxHp, energy_recharge: energyRecharge }
}

/** Whether every pixel is black, as Windows hands over a game that runs in full screen. The fourth byte says nothing. */
function black({ bgra }: Picture): boolean {
  for (let at = 0; at < bgra.length; at += 4) {
    if (bgra[at] !== 0 || bgra[at + 1] !== 0 || bgra[at + 2] !== 0) return false
  }
  return true
}

export function readPicture(picture: Picture): Outcome {
  if (black(picture)) return { problem: 'no_picture' }
  // The reader takes blue and red either way round.
  const reading = readReport({ width: picture.width, height: picture.height, data: picture.bgra }, SHAPES)
  if ('problem' in reading) return { problem: reading.problem }
  return { report: { ...reading.report, characters: reading.report.characters.map(wireCharacter) } }
}
