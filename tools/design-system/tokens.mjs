/**
 * The design system producer's value helpers: reading the app's stylesheets as the browser would for one theme, and writing
 * each value in a form the Design System's tokens.json takes (a colour as hex or rgba(), never var() or color-mix()).
 * Pure functions, tested by tokens.test.mjs.
 */

const NUMBER = String.raw`[+-]?(?:\d+\.?\d*|\.\d+)`

/** A number as the tokens write it: no zeros after three decimals, a leading zero before the point. */
const trimmed = (value) => String(Number(Number(value).toFixed(3)))

/** A colour's red, green, blue (0 to 255) and alpha (0 to 1), or null for anything that is not a plain colour. */
export function parseColour(value) {
  const text = value.trim()
  const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(text)
  if (hex !== null) {
    const digits = hex[1].length <= 4 ? [...hex[1]].map((digit) => digit + digit).join('') : hex[1]
    const [r, g, b] = [0, 2, 4].map((at) => parseInt(digits.slice(at, at + 2), 16))
    const a = digits.length === 8 ? parseInt(digits.slice(6, 8), 16) / 255 : 1
    return { r, g, b, a }
  }
  const fn = new RegExp(String.raw`^rgba?\(\s*(${NUMBER})[\s,]+(${NUMBER})[\s,]+(${NUMBER})\s*(?:[,/]\s*(${NUMBER})(%?)\s*)?\)$`, 'i').exec(text)
  if (fn !== null) {
    const alpha = fn[4] === undefined ? 1 : Number(fn[4]) / (fn[5] === '%' ? 100 : 1)
    return { r: Number(fn[1]), g: Number(fn[2]), b: Number(fn[3]), a: alpha }
  }
  if (/^transparent$/i.test(text)) return { r: 0, g: 0, b: 0, a: 0 }
  return null
}

/** A colour as the tokens write it: `#rrggbb` when it is opaque, else `rgba(r, g, b, a)`. */
export function formatColour({ r, g, b, a }) {
  const channels = [r, g, b].map((channel) => Math.round(Math.min(255, Math.max(0, channel))))
  if (a >= 1) return `#${channels.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`
  return `rgba(${channels.join(', ')}, ${trimmed(Math.max(0, a))})`
}

/**
 * A plain colour value as tokens.json takes it, or null when it is not one: a hex colour lowercased (as written, three or six
 * digits), an rgb() or rgba() in either syntax as `rgba(r, g, b, a)` (or hex when opaque). A named colour, var(), a gradient
 * or a length is not a plain colour.
 */
export function normaliseColour(value) {
  const text = value.trim()
  if (/^#[0-9a-f]{3,8}$/i.test(text)) return parseColour(text) === null ? null : text.toLowerCase()
  if (/^transparent$/i.test(text)) return null
  const colour = parseColour(text)
  return colour === null ? null : formatColour(colour)
}

/** The index just after the `)` that closes the `(` at `open`. */
function closing(text, open) {
  let depth = 0
  for (let at = open; at < text.length; at++) {
    if (text[at] === '(') depth++
    else if (text[at] === ')' && --depth === 0) return at + 1
  }
  throw new Error(`Unbalanced parentheses in: ${text}`)
}

/** The parts of a function's arguments, split on the commas outside any parentheses. */
function argumentsOf(inside) {
  const parts = []
  let depth = 0
  let start = 0
  for (let at = 0; at < inside.length; at++) {
    if (inside[at] === '(') depth++
    else if (inside[at] === ')') depth--
    else if (inside[at] === ',' && depth === 0) {
      parts.push(inside.slice(start, at).trim())
      start = at + 1
    }
  }
  parts.push(inside.slice(start).trim())
  return parts
}

/**
 * Every `color-mix(in srgb, A [p%], B [q%])` in a value, computed as the browser does (premultiplied alpha), where A and B are
 * plain colours or `transparent`. Any other colour space is refused by name.
 */
export function mixColours(value) {
  let text = value
  for (let open = text.search(/color-mix\(/i); open >= 0; open = text.search(/color-mix\(/i)) {
    const paren = text.indexOf('(', open)
    const end = closing(text, paren)
    const [space, first, second] = argumentsOf(text.slice(paren + 1, end - 1))
    if (!/^in\s+srgb$/i.test(space ?? '')) throw new Error(`Only color-mix in srgb is computed: ${text.slice(open, end)}`)
    const part = (argument) => {
      const found = new RegExp(String.raw`^(.*?)(?:\s+(${NUMBER})%)?$`).exec(argument)
      const colour = parseColour(found[1])
      if (colour === null) throw new Error(`Not a plain colour in color-mix: ${argument}`)
      return { colour, share: found[2] === undefined ? null : Number(found[2]) / 100 }
    }
    const a = part(first)
    const b = part(second)
    let p1 = a.share ?? (b.share === null ? 0.5 : 1 - b.share)
    let p2 = b.share ?? 1 - p1
    const sum = p1 + p2
    const scale = sum < 1 ? sum : 1
    p1 /= sum
    p2 /= sum
    const alpha = a.colour.a * p1 + b.colour.a * p2
    const channel = (key) => (alpha === 0 ? 0 : (a.colour[key] * a.colour.a * p1 + b.colour[key] * b.colour.a * p2) / alpha)
    const mixed = formatColour({ r: channel('r'), g: channel('g'), b: channel('b'), a: alpha * scale })
    text = text.slice(0, open) + mixed + text.slice(end)
  }
  return text
}

/** `value` with every `var(--x)` (and `var(--x, fallback)`) replaced from `lookup`, to any depth. */
function resolveVars(value, lookup, trail) {
  let text = value
  for (let open = text.indexOf('var('); open >= 0; open = text.indexOf('var(')) {
    const end = closing(text, open + 3)
    const [name, ...rest] = argumentsOf(text.slice(open + 4, end - 1))
    const fallback = rest.length === 0 ? undefined : rest.join(', ')
    let replacement
    if (Object.hasOwn(lookup, name)) {
      if (trail.includes(name)) throw new Error(`A var() loop: ${[...trail, name].join(' → ')}`)
      replacement = resolveVars(lookup[name], lookup, [...trail, name])
    } else if (fallback !== undefined) {
      replacement = resolveVars(fallback, lookup, trail)
    } else {
      throw new Error(`${name} has no value${trail.length === 0 ? '' : ` (from ${trail.join(' → ')})`}`)
    }
    text = text.slice(0, open) + replacement + text.slice(end)
  }
  return text
}

/**
 * One theme's custom properties as the browser computes them on the element that carries `data-theme`: the theme's own
 * declarations over Parchment's `:root` ones, each var() replaced by the value it names there and each color-mix() computed.
 */
export function resolveTheme(parchment, own) {
  const merged = { ...parchment, ...own }
  return Object.fromEntries(
    Object.entries(merged).map(([name, value]) => {
      const plain = resolveVars(value, merged, [name])
      return [name, /color-mix\(/i.test(plain) ? mixColours(plain) : plain]
    }),
  )
}

/**
 * A CSS value (a shadow, say) written with one theme's custom properties (`lookup`, as resolveTheme gives them): each var()
 * replaced, each color-mix() computed, and each hex colour lowercased.
 */
export function resolveValue(value, lookup) {
  const plain = resolveVars(value, lookup, [])
  const mixed = /color-mix\(/i.test(plain) ? mixColours(plain) : plain
  return mixed.replace(/#[0-9a-f]{3,8}\b/gi, (hex) => hex.toLowerCase())
}

/** A colour value written with one theme's custom properties, as tokens.json takes it, or null when it is no plain colour then. */
export function themedColour(value, lookup) {
  try {
    return normaliseColour(resolveValue(value, lookup))
  } catch {
    return null
  }
}

/**
 * Rules that declare `names` again on every theme, each theme's own value or else the first theme's (Parchment, under `:root`
 * too). For a value that holds var(): a custom property is worked out where it is declared, so an element with another
 * `data-theme` inside the page must declare it itself to get its own theme's.
 */
export function perThemeRules(names, own, ids) {
  return ids
    .map((id, index) => {
      const values = names
        .map((name) => [name, own[id]?.[name] ?? own[ids[0]]?.[name]])
        .filter(([, value]) => value !== undefined)
        .map(([name, value]) => `${name}: ${value};`)
      const selector = index === 0 ? `:root, [data-theme='${id}']` : `[data-theme='${id}']`
      return `${selector} { ${values.join(' ')} }`
    })
    .join('\n')
}

/** The themes with those of `first` at the front, in its order (an id it names that is not a theme is skipped), then the rest as they came. */
export function orderThemes(themes, first) {
  const front = first.map((id) => themes.find((theme) => theme.id === id)).filter((theme) => theme !== undefined)
  return [...front, ...themes.filter((theme) => !first.includes(theme.id))]
}

/** The class names of some markup, from its `class` attributes. */
export function classesIn(html) {
  return new Set([...html.matchAll(/\bclass="([^"]*)"/g)].flatMap((found) => found[1].split(/\s+/).filter((name) => name !== '')))
}

/** The class names a stylesheet's selectors name (not its comments, not its values). */
export function cssClasses(css) {
  const selectors = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{[^{}]*\}/g, '{}')
  return new Set([...selectors.matchAll(/\.([A-Za-z_][\w-]*)/g)].map((found) => found[1]))
}

/** What a custom property's value is: a colour, a length, a duration, an easing, or something else (a gradient). */
export function kindOf(value) {
  const text = value.trim()
  if (parseColour(text) !== null && !/^transparent$/i.test(text)) return 'colour'
  if (new RegExp(String.raw`^${NUMBER}(px|rem|em|%)$`).test(text)) return 'length'
  if (new RegExp(String.raw`^${NUMBER}m?s$`).test(text)) return 'duration'
  if (/^(cubic-bezier|linear|steps)\(.*\)$/.test(text) || /^(ease|ease-in|ease-out|ease-in-out|linear)$/.test(text)) return 'easing'
  return 'other'
}

/**
 * The rules of a stylesheet: each one's selectors (split on its commas), its body and the at-rule it sits in (`@media …`,
 * `@container …`), or null at the top. Comments are dropped; @keyframes, @font-face and the like are skipped.
 */
export function cssBlocks(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '')
  const blocks = []
  const walk = (source, at) => {
    let from = 0
    for (let open = source.indexOf('{', from); open >= 0; open = source.indexOf('{', from)) {
      let depth = 1
      let end = open + 1
      while (end < source.length && depth > 0) {
        if (source[end] === '{') depth++
        else if (source[end] === '}') depth--
        end++
      }
      const prelude = source.slice(from, open)
      const head = prelude.slice(prelude.lastIndexOf(';') + 1).replace(/\s+/g, ' ').trim()
      const body = source.slice(open + 1, end - 1)
      if (head.startsWith('@')) {
        if (/^@(media|container|supports|layer)\b/.test(head)) walk(body, at === null ? head : `${at} ${head}`)
      } else {
        blocks.push({ selectors: argumentsOf(head).filter((selector) => selector !== ''), body, at })
      }
      from = end
    }
  }
  walk(text, null)
  return blocks
}

/** The declarations of a rule's body, the last of each property winning, each value on one line. */
export function declarationsOf(body) {
  const values = {}
  const plain = body.replace(/\/\*[\s\S]*?\*\//g, '')
  for (const found of plain.matchAll(/(--[\w-]+|[a-z-]+)\s*:\s*([^;]+?)\s*(?:;|$)/g)) {
    values[found[1]] = found[2].replace(/\s+/g, ' ').trim()
  }
  return values
}

/** Whether a token's value is the same as the CSS as written (`0.02em` and `.02em` are). */
export function sameValue(token, css) {
  const plain = (value) => value.trim().replace(/(^|[\s(,+-])0\./g, '$1.').replace(/\s+/g, ' ')
  return plain(token) === plain(css)
}

/** The streak's days that add one to a run, and those that neither add nor break it (streak.py, COUNTS and WAITS). */
const COUNTS = new Set(['done', 'restored'])
const WAITS = new Set(['pending', 'due'])

/**
 * What does not fit in a demo streak answer (the shape streak.py's build_streak gives) at the time `now`, on a server whose game
 * day starts at `resetHour` UTC (Europe's 3): an empty list when it all fits, as the core would answer. Today is the game day
 * `now` falls in, in the weeks, which start on a Monday and follow each other; the days before it are read and the days after
 * it are 'later'; its state in the weeks is today's own; `resets_at` is when it ends; `now` is the run that ends today, as the
 * core counts it (done and restored days add one, pending and due ones neither add nor break), and the days before the weeks
 * may add to it; `longest` is at least `now`; the offer is the one the core would make from the weeks; a used restore names
 * the 1st of next month.
 */
export function streakProblems(streak, now, resetHour = 3) {
  const DAY = 86_400_000
  const dayOf = (time) => new Date(time).toISOString().slice(0, 10)
  const today = dayOf(Date.parse(now) - resetHour * 3_600_000)
  const days = streak.weeks.flatMap((week) => week.days)
  const index = days.findIndex((one) => one.day === today)
  if (index < 0) return [`today, ${today}, is not in the weeks`]
  const problems = []
  const first = Date.parse(`${days[0].day}T00:00:00Z`)
  if (new Date(first).getUTCDay() !== 1) problems.push(`the weeks start on ${days[0].day}, not a Monday`)
  days.forEach((one, at) => {
    if (one.day !== dayOf(first + at * DAY)) problems.push(`${one.day} does not follow the day before it`)
    if (at < index && (one.state === 'later' || one.state === 'due')) problems.push(`${one.day}, before today, is ${one.state}`)
    if (at > index && one.state !== 'later') problems.push(`${one.day}, after today, is ${one.state}, not later`)
  })
  if (days[index].state !== streak.today.state) {
    problems.push(`today is ${days[index].state} in the weeks and ${streak.today.state} in today`)
  }
  if (Date.parse(streak.resets_at) !== Date.parse(`${today}T00:00:00Z`) + DAY + resetHour * 3_600_000) {
    problems.push(`resets_at is ${streak.resets_at}, not when today ends`)
  }
  let run = 0
  let at = index
  for (; at >= 0 && (COUNTS.has(days[at].state) || WAITS.has(days[at].state)); at -= 1) if (COUNTS.has(days[at].state)) run += 1
  // A run that reaches the first day shown may go on before the weeks.
  if (at >= 0 ? streak.now !== run : streak.now < run) problems.push(`now is ${streak.now}, and the weeks show a run of ${run}`)
  if (streak.longest < streak.now) problems.push(`longest, ${streak.longest}, is shorter than now, ${streak.now}`)
  // The six game days before today, as streak.py's OFFER_DAYS: with today, the seven the profile card draws.
  const missed = days.slice(Math.max(0, index - 6), index).filter((one) => one.state === 'missed')
  const lone = missed.length === 1 ? days.indexOf(missed[0]) : -1
  const offered =
    streak.restores_left === 1 && lone > 0 && COUNTS.has(days[lone - 1].state) && (lone + 1 === index || COUNTS.has(days[lone + 1].state))
      ? days[lone].day
      : null
  if ((streak.offer?.day ?? null) !== offered) problems.push(`the offer is ${streak.offer?.day ?? 'none'}, and the core would offer ${offered ?? 'none'}`)
  const month = new Date(`${today}T00:00:00Z`)
  const nextMonth = dayOf(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 1))
  if ((streak.restores_left === 0 ? nextMonth : null) !== streak.next_restore) {
    problems.push(`next_restore is ${streak.next_restore}, with ${streak.restores_left} restore left`)
  }
  return problems
}
