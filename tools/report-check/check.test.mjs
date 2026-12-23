import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { checkOf, made, roundKeys, rounds, wordsOf } from './check.mjs'

const { key, page, steps, check } = JSON.parse(readFileSync(new URL('example.json', import.meta.url), 'utf8'))
const hex = (words) => words.map((word) => (word >>> 0).toString(16).padStart(8, '0')).join(' ')

test("the cipher gives the paper's own answer for SIMON 64/128", () => {
  const keys = roundKeys([0x03020100, 0x0b0a0908, 0x13121110, 0x1b1a1918])
  assert.equal(hex(rounds(0x656b696c, 0x20646e75, keys, 44)), '44c8fc20 b9dfa07a')
})

test('the example has the answers written beside it, for the map and the server to be held to', () => {
  const graph = made(key)
  assert.deepEqual(graph.start, steps.start)
  assert.deepEqual(graph.keys, steps.keys)
  assert.deepEqual(wordsOf(page), steps.words)
  assert.equal(checkOf(page, graph), check)
})

test('the order of the characters on the page changes nothing', () => {
  assert.equal(checkOf({ ...page, characters: [...page.characters].reverse() }, made(key)), check)
})

test('any number that is one more gives other digits, and so does another key', () => {
  const seen = new Set([check])
  const graph = made(key)
  let tried = 0
  const other = (changed, how = graph) => {
    seen.add(checkOf(changed, how))
    tried += 1
  }
  for (const name of ['minute', 'damage', 'dps', 'seconds10', 'window', 'targets', 'mode']) other({ ...page, [name]: page[name] + 1 })
  other({ ...page, whole: !page.whole })
  page.characters.forEach((one, at) => {
    for (const name of Object.keys(one)) other({ ...page, characters: page.characters.map((c, i) => (i === at ? { ...c, [name]: c[name] + 1 } : c)) })
  })
  other(page, made([key[0] ^ 1, ...key.slice(1)]))
  assert.equal(seen.size, tried + 1)
})

test('one number that is one more changes half of the bits, wherever it stands', () => {
  const graph = made(key)
  const bits = (words) => {
    let [x, y] = graph.start
    for (let i = 0; i < words.length; i += 2) [x, y] = rounds(x ^ words[i], y ^ words[i + 1], graph.keys, i + 2 < words.length ? 12 : 44)
    return [x, y]
  }
  const ones = (n) => (n >>> 0).toString(2).replaceAll('0', '').length
  const words = wordsOf(page)
  const from = bits(words)
  const changed = words.map((_, at) => bits(words.map((word, i) => (i === at ? word ^ 1 : word))).reduce((sum, word, i) => sum + ones(word ^ from[i]), 0))
  const mean = changed.reduce((sum, n) => sum + n, 0) / changed.length
  assert.ok(mean > 28 && mean < 36 && Math.min(...changed) > 16, String(changed))
})

test('a number that does not fit gives no digits, and a team of fewer has them', () => {
  const graph = made(key)
  assert.equal(checkOf({ ...page, damage: 2 ** 31 }, graph), null)
  assert.equal(checkOf({ ...page, seconds10: 60.5 }, graph), null)
  assert.equal(checkOf({ ...page, characters: [] }, graph), null)
  assert.match(checkOf({ ...page, characters: page.characters.slice(0, 1) }, graph), /^\d{4} \d{4} \d{4} \d{4}$/)
})
