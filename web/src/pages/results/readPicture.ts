/*
 * A screenshot the player adds, read in the page by the reader (the plan of the Results page, part 1, part C). The
 * picture is decoded, read and let go here: only the result goes on, to the core.
 */

import { readReport, type Report } from '../../results/report.ts'
import { SHAPES } from '../../results/shapes.ts'
import type { ReportBody } from '../../resultstypes.ts'

/** A picture with more pixels than any screen's is not read. */
const MOST_PIXELS = 40_000_000

/** The reader's result in the wire's names (contract R1). */
export function toBody(report: Report): ReportBody {
  const { characters, ...page } = report
  return {
    ...page,
    characters: characters.map((one) => ({
      id: one.id,
      name: one.name,
      damage: one.damage,
      dps: one.dps,
      biggest_hit: one.biggestHit,
      crits: one.crits,
      hits: one.hits,
      crit_rate: one.critRate,
      crit_dmg: one.critDmg,
      atk: one.atk,
      max_hp: one.maxHp,
      energy_recharge: one.energyRecharge,
    })),
  }
}

export type PictureReading = { body: ReportBody } | { problem: 'no_report' | 'unreadable' }

/** Reads the Report page in a picture file. A file that is no picture cannot be read. */
export async function readPicture(file: Blob): Promise<PictureReading> {
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    return { problem: 'unreadable' }
  }
  const canvas = document.createElement('canvas')
  try {
    if (bitmap.width * bitmap.height > MOST_PIXELS) return { problem: 'unreadable' }
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (context === null) return { problem: 'unreadable' }
    context.drawImage(bitmap, 0, 0)
    const reading = readReport(context.getImageData(0, 0, canvas.width, canvas.height), SHAPES)
    return 'report' in reading ? { body: toBody(reading.report) } : { problem: reading.problem }
  } finally {
    bitmap.close()
    canvas.width = 0
    canvas.height = 0
  }
}
