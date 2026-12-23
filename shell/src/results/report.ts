// Copied from web/src/results/report.ts by shell/scripts/copy-reader.mjs: do not edit here.
/*
 * Reading a result from the map's Report page (the design of 2026-12-22, sections 3 and 4): the places of its numbers, as the map's
 * script lays them out, and what they must agree in. A result is given only when everything agrees: the page says most of it twice.
 */
import { cutLine, lastWord, mostLike, readLine, TYPE, type Box, type Line, type Pixels, type Place, type Shapes } from './lines.js'
import { findReport } from './place.js'

export interface ReportCharacter {
  /** The game's id of the character, as HoYoLAB has it. */
  id: number
  name: string
  damage: number
  dps: number
  biggestHit: number
  crits: number
  hits: number
  critRate: number
  critDmg: number
  atk: number
  maxHp: number
  energyRecharge: number
}

export interface Report {
  /** The day the map wrote on the page, or null where it could not be read. */
  day: string | null
  /** 20, 30 or 60 seconds; 0 is a rotation. */
  window: number
  targets: number
  /** Whether the test ran to its end, and was the player's own. */
  whole: boolean
  own: boolean
  seconds: number
  damage: number
  dps: number
  crits: number
  hits: number
  characters: ReportCharacter[]
  /** The map's check of the numbers, 16 digits, and the UTC minute it was made in, since 1970. Both, or neither: one is no use alone. */
  check: string | null
  minute: number | null
}

/** Why there is no result: no page in the picture, or numbers that could not be read or do not agree. */
export type Reading = { report: Report } | { problem: 'no_report' | 'unreadable'; at?: string }

/** What the map calls each character on its pages, by the last digits of the id. */
export const NAMES: Record<number, string> = {
  2: 'Ayaka', 3: 'Jean', 5: 'Traveler', 6: 'Lisa', 14: 'Barbara', 15: 'Kaeya', 16: 'Diluc', 20: 'Razor', 21: 'Amber', 22: 'Venti',
  23: 'Xiangling', 24: 'Beidou', 25: 'Xingqiu', 26: 'Xiao', 27: 'Ningguang', 29: 'Klee', 30: 'Zhongli', 31: 'Fischl', 32: 'Bennett',
  33: 'Tartaglia', 34: 'Noelle', 35: 'Qiqi', 36: 'Chongyun', 37: 'Ganyu', 38: 'Albedo', 39: 'Diona', 41: 'Mona', 42: 'Keqing',
  43: 'Sucrose', 44: 'Xinyan', 45: 'Rosaria', 46: 'Hu Tao', 47: 'Kazuha', 48: 'Yanfei', 49: 'Yoimiya', 50: 'Thoma', 51: 'Eula',
  52: 'Raiden', 53: 'Sayu', 54: 'Kokomi', 55: 'Gorou', 56: 'Sara', 57: 'Itto', 58: 'Yae Miko', 59: 'Heizou', 60: 'Yelan', 61: 'Kirara',
  62: 'Aloy', 63: 'Shenhe', 64: 'Yun Jin', 65: 'Shinobu', 66: 'Ayato', 67: 'Collei', 68: 'Dori', 69: 'Tighnari', 70: 'Nilou', 71: 'Cyno',
  72: 'Candace', 73: 'Nahida', 74: 'Layla', 75: 'Wanderer', 76: 'Faruzan', 77: 'Yaoyao', 78: 'Alhaitham', 79: 'Dehya', 80: 'Mika',
  81: 'Kaveh', 82: 'Baizhu', 83: 'Lynette', 84: 'Lyney', 85: 'Freminet', 86: 'Wriothesley', 87: 'Neuvillette', 88: 'Charlotte',
  89: 'Furina', 90: 'Chevreuse', 91: 'Navia', 92: 'Gaming', 93: 'Xianyun', 94: 'Chiori', 95: 'Sigewinne', 96: 'Arlecchino', 97: 'Sethos',
  98: 'Clorinde', 99: 'Emilie', 100: 'Kachina', 101: 'Kinich', 102: 'Mualani', 103: 'Xilonen', 104: 'Chasca', 105: 'Ororon', 106: 'Mavuika',
  107: 'Citlali', 108: 'Lan Yan', 109: 'Mizuki', 110: 'Iansan', 111: 'Varesa', 112: 'Escoffier', 113: 'Ifa', 114: 'Skirk', 115: 'Dahlia',
  116: 'Ineffa', 117: 'Manekin', 118: 'Manekina', 119: 'Lauma', 120: 'Flins', 121: 'Aino', 122: 'Nefer', 123: 'Durin', 124: 'Jahoda',
  125: 'Columbina', 126: 'Zibai', 127: 'Illuga', 128: 'Varka', 129: 'Lohen', 130: 'Linnea', 131: 'Nicole', 132: 'Prune', 133: 'Sandrone',
  136: 'Mitya', 137: 'Valeriy', 140: 'Vodyanitsa', 143: 'Vesna', 147: 'Danica', 148: 'Alyosha', 149: 'Anastasya', 150: 'Odette',
}
const IDS = new Map(Object.entries(NAMES).map(([id, name]) => [name, 10_000_000 + Number(id)]))

// ------------------------------------------------------------------ the page's places (perygeum_menu.lua, pages.Report)

const CARDS_X = 500
const CARDS_WIDTH = 1040
const GAP = 16

/** Where the cards of `count` characters stand: the left edge of each, and their width. */
export function cards(count: number): { xs: number[]; width: number } {
  const width = Math.min(340, (CARDS_WIDTH - GAP * (count - 1)) / count)
  const from = CARDS_X + (CARDS_WIDTH - width * count - GAP * (count - 1)) / 2
  return { xs: Array.from({ length: count }, (_, i) => from + i * (width + GAP)), width }
}

export const HEAD: Box = { x: 60, y: 88, w: 400, h: 30, size: 20 }
export const DAY: Box = { x: 270, y: 48, w: 194, h: 44, size: 19 }
export const TOTAL: Box = { x: 60, y: 446, w: 400, h: 42, size: 30 }
/** The team's DPS, in the ring. The map makes the type smaller where the number would not fit. */
export const RING: Box = { x: 149, y: 238, w: 222, h: 70, size: 56 }
const RING_SMALLEST = 40
export const UNDER: Box = { x: 60, y: 484, w: 400, h: 28, size: 19 }
/** Under the target, in a map that makes one: "Check 4825 2603 6322 9385" on the left, "18:42 UTC" on the right. The day above is then UTC's too. */
export const CHECK: Box = { x: 60, y: 852, w: 290, h: 24, size: 18 }
export const CLOCK: Box = { x: 350, y: 852, w: 114, h: 24, size: 18 }
export const nameBox = (x: number, width: number): Box => ({ x: x + 54, y: 245, w: width - 60, h: 42, size: 27 })
export const damageBox = (x: number, width: number): Box => ({ x: x + 18, y: 284, w: width - 26, h: 44, size: 34 })
/** The lines under a character's bar: DPS, Biggest hit, Crits, then CRIT Rate, CRIT DMG, ATK, Max HP and Recharge. */
export const lineBox = (x: number, width: number, line: number): Box =>
  ({ x: x + 18, y: 356 + line * 25 + (line >= 3 ? 11 : 0), w: width - 30, h: 25, size: 19 })

/** How many cards there are: the ground between two cards is darker than a card. */
function cardCount(picture: Pixels, place: Place): number {
  const light = (x: number) => {
    let sum = 0
    let n = 0
    for (let y = 575; y < 600; y += 3) {
      for (let dx = -2; dx <= 2; dx += 1) {
        const px = Math.round(place.x + (x + dx) * place.scale)
        const py = Math.round(place.y + y * place.scale)
        if (px < 0 || py < 0 || px >= picture.width || py >= picture.height) continue
        const at = (py * picture.width + px) * 4
        sum += picture.data[at] + picture.data[at + 1] + picture.data[at + 2]
        n += 1
      }
    }
    return sum / Math.max(1, n)
  }
  for (let count = 4; count >= 1; count -= 1) {
    const { xs, width } = cards(count)
    if (xs.every((x) => {
      const inside = Math.min(light(x + 10), light(x + width - 10))
      return inside - light(x - 8) > 8 && inside - light(x + width + 8) > 8
    })) return count
  }
  return 0
}

// ------------------------------------------------------------------ the numbers

const whole = (text: string): number | null => (/^\d{1,3}(,\d{3})*$/.test(text) ? Number(text.replaceAll(',', '')) : null)
const percent = (text: string): number | null => (/^\d{1,4}\.\d%$/.test(text) ? Number(text.slice(0, -1)) : null)
const pair = (text: string): [number, number] | null => {
  const found = /^(\d{1,5})of(\d{1,5})$/.exec(text)
  return found === null ? null : [Number(found[1]), Number(found[2])]
}
const DIGITS = '0123456789'
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/**
 * When a name is believed: what it costs, a letter, and by how much it is better than the next. On the first real screenshots the
 * right name cost 2 to 6 and the next one 15 and more. A wrong name would put a result under another team, so a doubt is no answer.
 */
export const NAME_COST = 11
export const NAME_LEAD = 5
export const believed = (name: { cost: number; lead: number }) => name.cost <= NAME_COST && name.lead >= NAME_LEAD
const LABEL_GAP = 12 // less than the map leaves between a line's name and its value, and more than the space before a % sign

/** The head of the page for each kind of test. A test of another player begins "Test of player". */
const HEADS = ['DPS test', 'Test of player 1', 'Test of player 2', 'Test of player 3', 'Test of player 4'].flatMap((who) =>
  ['60 s', '30 s', '20 s', 'Rotation'].flatMap((window) =>
    ['1 target', '3 targets'].flatMap((targets) => ['', ', stopped early'].map((end) => `${who}, ${window}, ${targets}${end}`))))

function dayOf(text: string): string | null {
  const found = /^(\d{1,2})([A-Z][a-z]{2})(\d{4})$/.exec(text)
  const month = found === null ? -1 : MONTHS.indexOf(found[2])
  if (found === null || month < 0 || Number(found[1]) < 1 || Number(found[1]) > 31) return null
  return `${found[3]}-${String(month + 1).padStart(2, '0')}-${found[1].padStart(2, '0')}`
}

/** What a digit of the check may cost. Nothing on the page says the digits again, and a wrong one is a refusal by the server, so a doubt is no check. */
const CHECK_COST = 20

/** The page's check and its minute, of the two lines under the target and the page's day. */
function checkOf(digits: Line | null, clock: Line | null, day: string | null, shapes: Shapes): Pick<Report, 'check' | 'minute'> {
  const none = { check: null, minute: null }
  if (digits === null || clock === null || day === null) return none
  const said = readLine(digits, shapes, `${DIGITS}Check`)
  const at = readLine(clock, shapes, `${DIGITS}:UTC`)
  const check = /^Check(\d{16})$/.exec(said.text)
  const time = /^([01]\d|2[0-3]):([0-5]\d)U[T1]C$/.exec(at.text) // so small, a T is like a 1
  if (check === null || time === null || said.cost > CHECK_COST || at.cost > CHECK_COST) return none
  return { check: check[1], minute: Date.parse(`${day}T${time[1]}:${time[2]}:00Z`) / 60_000 }
}

/** The result on the map's Report page in `picture`. */
export function readReport(picture: Pixels, shapes: Shapes): Reading {
  const place = findReport(picture)
  if (place === null) return { problem: 'no_report' }
  const count = cardCount(picture, place)
  if (count === 0) return { problem: 'no_report' }
  const line = (box: Box): Line | null => cutLine(picture, place, box)
  const value = <T>(box: Box, alphabet: string, take: (text: string) => T | null): T | null => {
    const found = line(box)
    return found === null ? null : take(readLine(lastWord(found, (LABEL_GAP * TYPE) / box.size), shapes, alphabet).text)
  }
  const unreadable = (at: string): Reading => ({ problem: 'unreadable', at })

  const headLine = line(HEAD)
  if (headLine === null) return unreadable('head')
  const head = mostLike(headLine, shapes, HEADS).text
  const totalLine = line(TOTAL)
  const total = totalLine === null ? null : whole(readLine(totalLine, shapes, `${DIGITS},damge`).text.replace(/damage$/, ''))
  if (total === null) return unreadable('total')
  const underLine = line(UNDER)
  const under = underLine === null ? null : /^in(\d{1,3}\.\d)s,(\d{1,5})of(\d{1,5})crits$/.exec(readLine(underLine, shapes, `${DIGITS}.,insofcrt`).text)
  if (under === null) return unreadable('time')
  const seconds = Number(under[1])

  // The ring's type has the size at which it is read best.
  let ring = { dps: null as number | null, cost: Infinity }
  for (let size = RING.size; size >= RING_SMALLEST; size -= 1) {
    const found = line({ ...RING, size })
    if (found === null) break
    const { text, cost } = readLine(found, shapes, `${DIGITS},`)
    if (cost < ring.cost) ring = { dps: whole(text), cost }
  }
  const { dps } = ring
  if (dps === null || Math.abs((dps * seconds) / Math.max(1, total) - 1) > 0.06 / seconds + 1 / Math.max(1, dps)) return unreadable('dps')

  const { xs, width } = cards(count)
  const characters: ReportCharacter[] = []
  for (const [i, x] of xs.entries()) {
    const nameLine = line(nameBox(x, width))
    const name = nameLine === null ? null : mostLike(nameLine, shapes, [...IDS.keys()])
    if (name === null || !believed(name)) return unreadable(`name ${i + 1}`)
    const damageLine = line(damageBox(x, width))
    const damage = damageLine === null ? null : whole(readLine(damageLine, shapes, `${DIGITS},`).text)
    const numbers = [0, 1, 5, 6].map((n) => value(lineBox(x, width, n), `${DIGITS},`, whole))
    const shares = [3, 4, 7].map((n) => value(lineBox(x, width, n), `${DIGITS}.%`, percent))
    const crits = value(lineBox(x, width, 2), `${DIGITS}of`, pair)
    if (damage === null || crits === null || numbers.includes(null) || shares.includes(null)) return unreadable(`card ${i + 1}`)
    const [own, biggestHit, atk, maxHp] = numbers as number[]
    const [critRate, critDmg, energyRecharge] = shares as number[]
    characters.push({ id: IDS.get(name.text)!, name: name.text, damage, dps: own, biggestHit, crits: crits[0], hits: crits[1], critRate, critDmg, atk, maxHp, energyRecharge })
  }

  // What the page says twice. Hits of no one of the four count in the team's numbers alone, so the four never make more than the team.
  const sum = (of: (c: ReportCharacter) => number) => characters.reduce((a, c) => a + of(c), 0)
  const near = total * 2e-6 + 4 // each number is rounded by itself, and the game's own sums are a little off
  const others = total - sum((c) => c.damage)
  if (others < -near || others > total * 0.2) return unreadable('damage')
  if (sum((c) => c.crits) > Number(under[2]) || sum((c) => c.hits) > Number(under[3])) return unreadable('crits')
  if (Math.abs(others) <= near && (sum((c) => c.crits) !== Number(under[2]) || sum((c) => c.hits) !== Number(under[3]))) return unreadable('crits')
  for (const c of characters) {
    const spare = 0.06 / seconds + 0.6 / Math.max(1, c.dps)
    if (Math.abs(c.damage / Math.max(1, c.dps) / seconds - 1) > spare && c.damage > 0) return unreadable(`${c.name}'s damage`)
    if (c.crits > c.hits || c.biggestHit > c.damage + 1) return unreadable(`${c.name}'s hits`)
  }
  if (new Set(characters.map((c) => c.id)).size !== characters.length) return unreadable('names')

  const dayLine = line(DAY)
  const day = dayLine === null ? null : dayOf(readLine(lastWord(dayLine, 14), shapes, `${DIGITS}JanFebMrApyulgSOctNovD`).text)
  const [who, windowText, targets, end] = head.split(', ')
  return {
    report: {
      day,
      window: windowText === 'Rotation' ? 0 : Number.parseInt(windowText, 10), targets: Number.parseInt(targets, 10), whole: end === undefined, own: who === 'DPS test',
      seconds, damage: total, dps, crits: Number(under[2]), hits: Number(under[3]), characters,
      ...checkOf(line(CHECK), line(CLOCK), day, shapes),
    },
  }
}
