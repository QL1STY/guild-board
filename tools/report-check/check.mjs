/**
 * The check of a result on the map's Report page: 16 digits that only the map's server graph and Guild Board's server can make, for
 * both hold a key that no player's PC has. This is the reference both are held to. It has no key of its own.
 *
 * It is a CBC-MAC with SIMON 64/128 (https://eprint.iacr.org/2013/404), which needs AND, XOR and rotations alone: the map's graphs
 * have 32-bit whole numbers, and what they do with a sum too large for one is not known. A block goes through 12 rounds and the
 * last through all 44: a page takes a minute of play to get and a guess a call to the server, which counts them.
 */
const ROUNDS = 44
const BLOCK_ROUNDS = 12
const LAYOUT = 1 // of the words below
const Z3 = '11011011101011000110010111100000010010001010011100110100001111'

const left = (x, n) => (x << n) | (x >>> (32 - n))
const right = (x, n) => (x >>> n) | (x << (32 - n))

/** The 44 round keys of a key of four 32-bit words, the lowest first. */
export function roundKeys(key) {
  const k = [...key].map((word) => word | 0)
  for (let i = 4; i < ROUNDS; i += 1) {
    let t = right(k[i - 1], 3) ^ k[i - 3]
    t ^= right(t, 1)
    k.push(~k[i - 4] ^ t ^ Number(Z3[(i - 4) % 62]) ^ 3)
  }
  return k
}

/** `count` rounds on the block x, y. Every number is a signed 32-bit one, as in a graph. */
export function rounds(x, y, keys, count) {
  for (let i = 0; i < count; i += 1) [x, y] = [y ^ (left(x, 1) & left(x, 8)) ^ left(x, 2) ^ keys[i], x]
  return [x, y]
}

/** What a graph is given of the key: the round keys, and the state it begins with. */
export function made(key) {
  const keys = roundKeys(key)
  return { keys, start: rounds(0x47756964, 0x426f6172, keys, ROUNDS) }
}

/** A page's numbers, each a whole one as the page shows it (percentages and seconds in tenths), as 28 words. null when one is too large. */
export function wordsOf(page) {
  const fits = (value, bits) => Number.isInteger(value) && value >= 0 && value < 2 ** bits
  const { minute, damage, dps, seconds10, window, targets, whole, mode } = page
  const team = [...page.characters].sort((a, b) => a.id - b.id)
  const good =
    fits(minute, 27) && fits(damage, 31) && fits(dps, 31) && fits(seconds10, 12) && fits(window, 7) && fits(targets, 2) && fits(mode, 6) &&
    team.length >= 1 && team.length <= 4 &&
    team.every((c) => fits(c.id, 11) && c.id > 0 && fits(c.damage, 31) && fits(c.biggestHit, 31) && fits(c.hits, 20) && fits(c.crits, 13) &&
      fits(c.maxHp, 18) && fits(c.atk, 16) && fits(c.recharge10, 15) && fits(c.critRate10, 14) && fits(c.critDmg10, 16))
  if (!good) return null
  const words = [
    (LAYOUT << 27) | minute, damage, dps,
    (seconds10 << 16) | (window << 9) | (targets << 7) | (Number(whole) << 6) | mode,
  ]
  for (let i = 0; i < 4; i += 1) {
    const c = team[i]
    if (c === undefined) words.push(0, 0, 0, 0, 0, 0)
    else words.push(c.damage, c.biggestHit, (c.id << 20) | c.hits, (c.crits << 18) | c.maxHp, (c.atk << 15) | c.recharge10, (c.critRate10 << 16) | c.critDmg10)
  }
  return words
}

/** The 16 digits, in fours. */
export function checkOf(page, { keys, start }) {
  const words = wordsOf(page)
  if (words === null) return null
  let [x, y] = start
  for (let i = 0; i < words.length; i += 2) [x, y] = rounds(x ^ words[i], y ^ words[i + 1], keys, i + 2 < words.length ? BLOCK_ROUNDS : ROUNDS)
  const digits = [x, y].map((word) => String((word & 0x7fffffff) % 100_000_000).padStart(8, '0')).join('')
  return digits.match(/.{4}/g).join(' ')
}
