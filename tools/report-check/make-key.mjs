/**
 * Makes the key of the results' check, once, in ~/.guildboard/report-check-key.json: with it what the map's graph is given (`keys` and
 * `start`). Beside it, report-check-key.sql is what puts them into the online project's database, to paste into its SQL editor by hand
 * (cloud/README.md). It prints where the files are and nothing of the key. Neither file goes into a repository, a chat or a picture.
 *   node tools/report-check/make-key.mjs
 */
import { randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { made } from './check.mjs'

const folder = join(homedir(), '.guildboard')
const file = join(folder, 'report-check-key.json')
const sql = join(folder, 'report-check-key.sql')

/** Writes a file that is not there yet. false when it is, and it stays as it is. */
function once(path, text) {
  try {
    writeFileSync(path, text, { flag: 'wx', mode: 0o600 })
    return true
  } catch (error) {
    if (error.code !== 'EEXIST') throw error
    return false
  }
}

const bytes = randomBytes(16)
const key = [0, 4, 8, 12].map((at) => bytes.readInt32LE(at))
mkdirSync(folder, { recursive: true })
if (once(file, JSON.stringify({ key, ...made(key) }, null, 2) + '\n')) {
  console.log(`The key is in ${file}. Keep a copy of it where you keep the release key.`)
} else {
  console.log(`There is a key in ${file} already, and it stays: a published map may use it.`)
}
// From the file, so that the SQL is of the key that is kept.
const { keys, start } = JSON.parse(readFileSync(file, 'utf8'))
once(sql, `insert into private.report_keys (keys, start_x, start_y)\nvalues (array[${keys.join(',')}], ${start[0]}, ${start[1]});\n`)
console.log(`The SQL that puts it into the database is in ${sql}: paste it into the project's SQL editor.`)
