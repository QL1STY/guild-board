// Brings the reader of a result's page (web/src/results/, the one source of it) into src/results/, where tsc compiles it with
// the shell. The interface's modules import each other by `.ts` and the shell's by `.js`: that ending is all that changes.
// `npm run build` runs this; the copies are tracked, and test/reader.test.ts fails when one is not its source.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const SOURCES = ['lines.ts', 'place.ts', 'report.ts', 'shapes.ts']

/** What src/results/`name` holds for the source's `text`. */
export function copyOf(name, text) {
  const header = `// Copied from web/src/results/${name} by shell/scripts/copy-reader.mjs: do not edit here.\n`
  return header + text.replaceAll('\r\n', '\n').replace(/(\bfrom\s+'\.\/[\w-]+)\.ts'/g, "$1.js'")
}

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
  const from = join(root, '..', 'web', 'src', 'results')
  const to = join(root, 'src', 'results')
  rmSync(to, { recursive: true, force: true })
  mkdirSync(to, { recursive: true })
  for (const name of SOURCES) writeFileSync(join(to, name), copyOf(name, readFileSync(join(from, name), 'utf8')))
}
