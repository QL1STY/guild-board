import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'
import { copyOf, SOURCES } from '../scripts/copy-reader.mjs'
import { readReport } from '../src/results/report.js'
import { SHAPES } from '../src/results/shapes.js'
import { pixels } from '../../web/src/fixtures/png.js'

const HERE = dirname(fileURLToPath(import.meta.url))
const WEB = resolve(HERE, '..', '..', 'web', 'src', 'results')
const SHELL = resolve(HERE, '..', 'src', 'results')
const read = (file: string): string => readFileSync(file, 'utf8').replaceAll('\r\n', '\n')

test('the shell’s reader is every module of the interface’s reader, and no other', () => {
  const modules = readdirSync(WEB).filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts'))
  expect([...SOURCES].sort()).toEqual(modules.sort())
  expect(readdirSync(SHELL).sort()).toEqual(modules)
})

test('each copy is its source, but for the endings of its imports: run `npm run build` in shell/ when this fails', () => {
  for (const name of SOURCES) expect(read(join(SHELL, name)), name).toBe(copyOf(name, read(join(WEB, name))))
})

test('a copy says where it comes from and imports by .js', () => {
  const copy = copyOf('a.ts', "import { b, type C } from './b.ts'\nexport const at = 'x.ts'\n")
  expect(copy).toContain('web/src/results/a.ts')
  expect(copy).toContain("from './b.js'\nexport const at = 'x.ts'")
})

test('the copy reads a real page', () => {
  const page = pixels(new URL('../../web/src/fixtures/report-pages/danica-yae-odette-anastasya.png', import.meta.url))
  expect(readReport(page, SHAPES)).toMatchObject({ report: { dps: 396649 } })
})
