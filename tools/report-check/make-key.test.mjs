import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { made } from './check.mjs'

const script = fileURLToPath(new URL('make-key.mjs', import.meta.url))

/** A run whose home folder is a temporary one, never the real one: that is checked before the script runs at all. */
function at(home) {
  const env = { ...process.env, HOME: home, USERPROFILE: home }
  const seen = spawnSync(process.execPath, ['-p', "require('os').homedir()"], { env, encoding: 'utf8' }).stdout.trim()
  assert.equal(seen, home)
  return () => spawnSync(process.execPath, [script], { env, encoding: 'utf8' })
}

/** Whether anything of the key was printed. */
const tells = (run, { key, keys, start }) => [...key, ...keys, ...start].some((word) => (run.stdout + run.stderr).includes(String(word)))

test('the key is made once, with the SQL that puts it into the database, and neither is printed', () => {
  const home = mkdtempSync(join(tmpdir(), 'gb-key-'))
  try {
    const run = at(home)
    const json = join(home, '.guildboard', 'report-check-key.json')
    const sql = join(home, '.guildboard', 'report-check-key.sql')
    const first = run()
    assert.equal(first.status, 0, first.stderr)
    const held = JSON.parse(readFileSync(json, 'utf8'))
    assert.deepEqual({ keys: held.keys, start: held.start }, made(held.key))
    const written = readFileSync(sql, 'utf8')
    assert.equal(written, `insert into private.report_keys (keys, start_x, start_y)\nvalues (array[${held.keys.join(',')}], ${held.start[0]}, ${held.start[1]});\n`)
    assert.ok(!tells(first, held))

    // Again: the key stays as it is, and so does its SQL.
    const again = run()
    assert.equal(again.status, 0, again.stderr)
    assert.equal(readFileSync(json, 'utf8'), JSON.stringify(held, null, 2) + '\n')
    assert.equal(readFileSync(sql, 'utf8'), written)
    assert.ok(!tells(again, held))

    // A key made before there was an SQL file gets one.
    unlinkSync(sql)
    const later = run()
    assert.equal(later.status, 0, later.stderr)
    assert.ok(existsSync(sql))
    assert.equal(readFileSync(sql, 'utf8'), written)
    assert.ok(!tells(later, held))
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})
