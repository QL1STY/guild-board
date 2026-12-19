/**
 * The Guild Board design system for Claude, built from this repository (the winter design, section 11).
 *
 *   npm run design-system --prefix web              writes build/design-system/
 *   npm run design-system --prefix web -- --check   and checks it, each preview opened in Edge
 *
 * It writes every file of a Claude "Design System" (an artifact type: its own instructions give the format) into
 * build/design-system/project/, and beside that folder uploads.json, the list of the pictures (signs, logos, footage) the
 * system keeps as uploads. It publishes nothing: publishing is a separate step with Claude's artifact tools (README.md here).
 *
 * Everything comes from the code: the colours of every theme from tokens.css and themes.css (read as the contrast tests read
 * them), the signs drawn by the app's own Sign, the marks and the frame's pieces built from the app's own components and
 * stylesheets (entry.tsx, vite.config.ts), the fonts the app ships. foundations.json holds what the code does not say in one
 * place (spacing, radii, type styles, measured from the stylesheets and checked against them here) and the usage notes.
 */
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import vm from 'node:vm'
import {
  classesIn,
  cssBlocks,
  cssClasses,
  declarationsOf,
  kindOf,
  normaliseColour,
  orderThemes,
  perThemeRules,
  resolveTheme,
  resolveValue,
  sameValue,
  streakProblems,
  themedColour,
} from './tokens.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '..', '..')
const WEB = path.join(ROOT, 'web')
const STYLES = path.join(WEB, 'src', 'styles')
const OUT = path.join(ROOT, 'build', 'design-system')
const PROJECT = path.join(OUT, 'project')
const webRequire = createRequire(path.join(WEB, 'package.json'))
/** `--check`: the static checks, then every preview in Edge. `--static`: the static checks alone, never a browser. */
const CHECK = process.argv.includes('--check')
const STATIC = CHECK || process.argv.includes('--static')

const TITLE = 'Guild Board'
const NAMESPACE = 'GuildBoard'
/** The repository the system is built from, as its tokens' `meta` names it. */
const REPOSITORY = 'QL1STY/guild-board'
/** The Design System page shows and compiles eight colour themes (its format's caps); bundle.css declares the others. */
const SHOWN_THEMES = 8
/** The themes in the order the system lists them, these first (the eight the page shows), then the rest in the picker's order. */
const THEME_ORDER = ['parchment', 'anastasya', 'anastasya-night', 'snezhnaya', 'snezhnaya-night', 'midnight', 'mist', 'dusk']
/**
 * React 18 as the Design System's previews load it (its format: react and react-dom 18 from jsDelivr), for the check: each
 * file pinned by its SHA-256, taken from the files jsDelivr served on 17 December 2026, and fetched with no redirect.
 */
const REACT_SCRIPTS = [
  {
    url: 'https://cdn.jsdelivr.net/npm/react@18.3.1/umd/react.production.min.js',
    sha256: 'd949f1c3687aedadcedac85261865f29b17cd273997e7f6b2bfc53b2f9d4c4dd',
  },
  {
    url: 'https://cdn.jsdelivr.net/npm/react-dom@18.3.1/umd/react-dom.production.min.js',
    sha256: '35f4f974f4b2bcd44da73963347f8952e341f83909e4498227d4e26b98f66f0d',
  },
]

/**
 * The components of the bundle, in the order the system lists them: each is exported by entry.tsx and has a preview and a
 * README in previews/ (`<name>.html`, `<name>.md`) and its props in index.d.ts. `source` is the app's file it is, or follows.
 */
const COMPONENTS = [
  { name: 'Sign', source: 'web/src/ui/Sign.tsx' },
  { name: 'Pips', source: 'web/src/ui/marks.tsx' },
  { name: 'Bar', source: 'web/src/ui/marks.tsx' },
  { name: 'Seal', source: 'web/src/ui/marks.tsx' },
  { name: 'SegmentRing', source: 'web/src/ui/marks.tsx' },
  { name: 'Dial', source: 'web/src/ui/marks.tsx' },
  { name: 'WidgetCard', source: 'web/src/pages/Arrangement.tsx (WidgetFrame), a presentational copy' },
  { name: 'PlateCell', source: 'web/src/frame/Plate.tsx and web/src/streak/StreakPanel.tsx (StreakCell), a presentational copy' },
  { name: 'ProfileCard', source: 'web/src/frame/ProfileCard.tsx and web/src/streak/StreakFoot.tsx, a presentational copy' },
  { name: 'StreakBody', source: 'web/src/streak/StreakBody.tsx' },
  { name: 'SnowCap', source: 'web/src/sky/SnowCap.tsx' },
  { name: 'WinterLights', source: 'web/src/sky/WinterLights.tsx (Lights) in the palette of web/src/sky/sky.ts (winterPalette)' },
  { name: 'ThemeSwatch', source: 'web/src/pages/ThemePicker.tsx, a presentational copy' },
]

/**
 * The presentational copies, drawn here on demo values (by entry.tsx's own components) so that the build can hold every
 * class they use to the classes bundle.css styles. `h` is React's createElement, `ds` the bundle's module.
 */
const COPIES = (h, ds) => [
  h(ds.WidgetCard, { sign: 'moon', title: 'Resin', meta: 'read 10:02', snow: 3 }, 'A body'),
  h(
    ds.Plate,
    { snow: true },
    h(ds.PlateCell, { kind: 'resin', value: '148', max: '200', sub: 'full in 6 h 24 min' }),
    h(ds.PlateCell, { kind: 'primogems', value: '12,340', sub: '77 pulls saved' }),
    h(ds.PlateCell, { kind: 'streak', streak: ds.demoStreaks.broken, now: ds.demoNow }),
    h(ds.PlateCell, { kind: 'sync', state: 'Synced', sub: '4 min ago', dot: 'green', ring: 0.6 }),
    h(ds.PlateCell, { kind: 'sync', state: 'Syncing…', sub: 'reading HoYoLAB', dot: 'busy' }),
    h(ds.PlateCell, { kind: 'sync', state: 'Not connected', dot: 'grey' }),
    h(ds.PlateCell, { kind: 'sync', state: 'Log in needed', sub: 'you were signed out', action: 'Log in' }),
  ),
  h(ds.ProfileCard, { streak: ds.demoStreaks.broken, now: ds.demoNow, snow: true }),
  h(ds.ProfileCard, { name: 'Not logged in', line: '', ar: null, rail: false }),
  h(ds.ThemeSwatch, { theme: 'midnight', chosen: true }),
]

/** The promo footage that `npm run promo` (web/screens/promo.spec.ts) films: every MP4 there goes to the Footage group. */
const FOOTAGE = process.env.GB_SCREENS_DIR
  ? path.resolve(process.env.GB_SCREENS_DIR, 'promo')
  : path.join(ROOT, 'screenshots', 'promo')

/** The elements in the game's order, for their inks. */
const ELEMENTS = ['pyro', 'hydro', 'anemo', 'electro', 'dendro', 'cryo', 'geo']

/** The four weights of Alegreya Sans the app loads (web/src/main.tsx). */
const FONT_WEIGHTS = ['400', '500', '700', '800']

const MEDIA_TYPES = { '.svg': 'image/svg+xml', '.png': 'image/png', '.mp4': 'video/mp4', '.webm': 'video/webm' }

const read = (file) => fs.readFileSync(file, 'utf8')
const rel = (file) => path.relative(ROOT, file).split(path.sep).join('/')
const written = []

/** Writes a file of the system, at its path under project/. */
function write(file, content) {
  const target = path.join(PROJECT, file)
  fs.mkdirSync(path.dirname(target), { recursive: true })
  fs.writeFileSync(target, content)
  written.push(file)
}

/** Copies a file into the system, at its path under project/. */
function copy(from, file) {
  write(file, fs.readFileSync(from))
}

/** The one rule of `file` at the top level whose selector list holds `selector` exactly; the last one if several do. */
function ruleOf(file, selector) {
  const matches = cssBlocks(read(path.join(ROOT, file))).filter((block) => block.at === null && block.selectors.includes(selector))
  if (matches.length === 0) throw new Error(`${file} has no rule for ${selector}`)
  return Object.assign({}, ...matches.map((block) => declarationsOf(block.body)))
}

function git(...args) {
  try {
    return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim()
  } catch {
    return ''
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// The app's own modules, loaded through Vite (they are TypeScript and TSX): the signs, the themes, the CSS reader.

async function loadApp(vite) {
  const server = await vite.createServer({
    configFile: false,
    root: WEB,
    cacheDir: path.join(OUT, '.vite-app'),
    logLevel: 'error',
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] },
    oxc: { jsx: { runtime: 'automatic', importSource: 'react' } },
  })
  try {
    const load = (file) => server.environments.ssr.runner.import(path.join(WEB, 'src', file))
    const sign = await load('ui/Sign.tsx')
    const theme = await load('theme.ts')
    const picker = await load('pages/themepickerview.ts')
    const contrast = await load('styles/contrast.ts')
    const React = webRequire('react')
    const { renderToStaticMarkup } = webRequire('react-dom/server')
    return {
      signNames: [...sign.SIGN_NAMES],
      drawSign: (name) => renderToStaticMarkup(React.createElement(sign.Sign, { name })),
      themeNames: [...theme.THEME_NAMES],
      darkThemes: [...theme.DARK_THEME_NAMES],
      options: picker.THEME_OPTIONS,
      themeDeclarations: contrast.themeDeclarations,
    }
  } finally {
    await server.close()
  }
}

/**
 * Every theme of the window, THEME_ORDER's first, then the rest in the picker's order (Match Windows left out), then any the
 * picker does not list.
 */
function themesOf(app) {
  const listed = app.options
    .filter((option) => app.themeNames.includes(option.value))
    .map((option) => ({ id: option.value, name: option.name, words: option.words }))
  const rest = app.themeNames.filter((id) => !listed.some((theme) => theme.id === id)).map((id) => ({ id, name: id, words: '' }))
  const themes = orderThemes([...listed, ...rest], THEME_ORDER).map((theme) => ({ ...theme, dark: app.darkThemes.includes(theme.id) }))
  if (themes[0]?.id !== 'parchment') throw new Error('Parchment must be the first theme')
  return themes
}

// ---------------------------------------------------------------------------------------------------------------------
// tokens.json

/**
 * Each element's ink on a theme's cards: elements.css's on Parchment, themes.css's where a theme lightens it, written with the
 * theme's own values (`resolved`). An ink that is then no plain colour is a problem, never a value.
 */
function elementInks(themes, resolved, problems) {
  const base = {}
  for (const block of cssBlocks(read(path.join(WEB, 'src', 'pages', 'characters', 'elements.css')))) {
    for (const selector of block.selectors) {
      const found = /^\.el-([a-z]+)$/.exec(selector)
      const ink = declarationsOf(block.body)['--el-ink']
      if (found !== null && block.at === null && ink !== undefined) base[found[1]] = ink
    }
  }
  const own = {}
  for (const block of cssBlocks(read(path.join(STYLES, 'themes.css')))) {
    for (const selector of block.selectors) {
      const found = /^\[data-theme=['"]([\w-]+)['"]\]\s+\.el-([a-z]+)$/.exec(selector)
      const ink = declarationsOf(block.body)['--el-ink']
      if (found !== null && block.at === null && ink !== undefined) own[`${found[1]} ${found[2]}`] = ink
    }
  }
  return ELEMENTS.map((element) => {
    if (base[element] === undefined) throw new Error(`elements.css has no --el-ink for .el-${element}`)
    const value = {}
    for (const theme of themes) {
      const declared = own[`${theme.id} ${element}`] ?? base[element]
      const ink = themedColour(declared, resolved[theme.id])
      if (ink === null) problems.push(`${theme.id}'s --el-ink of .el-${element} is not a plain colour: ${declared}`)
      else value[theme.id] = ink
    }
    return { name: `el-${element}`, value }
  })
}

/** Checks a measured value against the stylesheet it was measured from; returns what does not match. */
function verifySource(source, expected) {
  if (source.pattern !== undefined) {
    return read(path.join(ROOT, source.file)).includes(source.pattern) ? [] : [`${source.file} no longer says "${source.pattern}"`]
  }
  const declared = ruleOf(source.file, source.selector)[source.property]
  if (declared === undefined) return [`${source.file} ${source.selector} has no ${source.property}`]
  return declared.split(' ').some((part) => sameValue(expected, part)) || sameValue(expected, declared)
    ? []
    : [`${source.file} ${source.selector} ${source.property} is "${declared}", not ${expected}`]
}

const TYPE_PROPERTIES = { fontSize: 'font-size', lineHeight: 'line-height', fontWeight: 'font-weight', letterSpacing: 'letter-spacing' }

/** Checks a type style against its rules: each of its values is declared by one of them, unless the style says it inherits it. */
function verifyStyle(style) {
  const rules = style.source.map((source) => ({ source, values: ruleOf(source.file, source.selector) }))
  const problems = []
  for (const [field, property] of Object.entries(TYPE_PROPERTIES)) {
    if (style[field] === undefined || (style.inherits ?? []).includes(field)) continue
    const declared = rules.map((rule) => rule.values[property]).filter((value) => value !== undefined)
    if (!declared.some((value) => sameValue(String(style[field]), value))) {
      problems.push(`type style ${style.name}: ${property} ${style[field]} is not what ${style.source.map((s) => s.selector).join(', ')} say (${declared.join(', ') || 'nothing'})`)
    }
  }
  return problems
}

function buildTokens(app, themes, foundations, ref) {
  const problems = []
  const parchment = app.themeDeclarations(read(path.join(STYLES, 'tokens.css')), 'parchment')
  const themesCss = read(path.join(STYLES, 'themes.css'))
  const own = {}
  const resolved = {}
  for (const theme of themes) {
    own[theme.id] = theme.id === 'parchment' ? parchment : app.themeDeclarations(themesCss, theme.id)
    if (Object.keys(own[theme.id]).length === 0) problems.push(`themes.css has no block for ${theme.id}`)
    resolved[theme.id] = resolveTheme(parchment, theme.id === 'parchment' ? {} : own[theme.id])
  }

  const colour = []
  const lengths = []
  const motion = []
  const rest = []
  for (const name of Object.keys(parchment)) {
    const kind = kindOf(resolved.parchment[name])
    const key = name.slice(2)
    if (kind === 'colour') {
      const value = {}
      for (const theme of themes) {
        const plain = normaliseColour(resolved[theme.id][name])
        if (plain === null) problems.push(`${theme.id}'s ${name} is not a plain colour: ${resolved[theme.id][name]}`)
        else value[theme.id] = plain
      }
      const usage = foundations.color[key]
      if (usage === undefined) problems.push(`no usage note for ${name} (foundations.json, color)`)
      colour.push({ name: key, value, usage })
    } else if (kind === 'length') {
      const usage = foundations.spacingFromTokens[key]
      if (usage === undefined) problems.push(`no usage note for ${name} (foundations.json, spacingFromTokens)`)
      for (const theme of themes) {
        if (resolved[theme.id][name] !== resolved.parchment[name]) problems.push(`${theme.id} changes the length ${name}`)
      }
      lengths.push({ name: key, value: resolved.parchment[name], usage })
    } else if (kind === 'duration' || kind === 'easing') {
      const usage = foundations.motion[name]
      if (usage === undefined) problems.push(`no usage note for ${name} (foundations.json, motion)`)
      motion.push({ name, value: parchment[name], usage })
    } else {
      rest.push(name)
    }
  }
  for (const ink of elementInks(themes, resolved, problems)) {
    const usage = foundations.color[ink.name]
    if (usage === undefined) problems.push(`no usage note for ${ink.name} (foundations.json, color)`)
    colour.push({ ...ink, usage })
  }

  const shadow = foundations.shadow.map((entry) => {
    const declared = ruleOf(entry.source.file, entry.source.selector)[entry.source.property]
    if (declared === undefined) {
      problems.push(`${entry.source.file} ${entry.source.selector} has no ${entry.source.property}`)
      return { name: entry.name, value: 'none', usage: entry.usage }
    }
    const value = Object.fromEntries(themes.map((theme) => [theme.id, resolveValue(declared, resolved[theme.id])]))
    return { name: entry.name, value, usage: entry.usage }
  })

  const spacing = [...foundations.spacing, ...lengths]
  const radius = foundations.radius
  for (const entry of [...foundations.spacing, ...foundations.radius]) problems.push(...verifySource(entry.source, entry.value))
  const groups = foundations.type.map((group) => ({
    name: group.name,
    family: 'sans',
    styles: group.styles.map((style) => {
      problems.push(...verifyStyle(style))
      const { source: _source, inherits: _inherits, ...plain } = style
      return plain
    }),
  }))

  const names = [...colour, ...spacing, ...radius, ...shadow].map((token) => token.name)
  const twice = names.filter((name, index) => names.indexOf(name) !== index)
  if (twice.length > 0) problems.push(`token names used twice: ${[...new Set(twice)].join(', ')}`)
  const bad = names.filter((name) => !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/.test(name))
  if (bad.length > 0) problems.push(`token names the format refuses: ${bad.join(', ')}`)

  const bodyRule = ruleOf('web/src/styles/base.css', 'body')
  const family = bodyRule['font-family'].replace(/'/g, '"')
  // The latin face's range, as the app's own @font-face (the package's 400.css, which main.tsx imports) gives it.
  const latin = /@font-face\s*\{[^}]*alegreya-sans-latin-400-normal\.woff2[^}]*\}/.exec(read(webRequire.resolve('@fontsource/alegreya-sans/400.css')))
  const range = latin === null ? null : /unicode-range:\s*([^;]+);/.exec(latin[0])?.[1]
  if (range === null || range === undefined) throw new Error('@fontsource/alegreya-sans/400.css has no latin face with a unicode-range')
  const fonts = FONT_WEIGHTS.map((weight) => ({
    family: 'Alegreya Sans',
    file: `fonts/alegreya-sans-latin-${weight}-normal.woff2`,
    weight,
    style: 'normal',
    unicodeRange: range.split(',').map((part) => part.trim()).join(', '),
  }))

  if (problems.length > 0) throw new Error(`The tokens cannot be written:\n  - ${problems.join('\n  - ')}`)
  // A custom property a theme declares and Parchment does not has no token: it is named in the README's "Not synced".
  const themeOnly = themes.flatMap((theme) => Object.keys(own[theme.id]).filter((name) => !(name in parchment)).map((name) => `${theme.id} ${name}`))

  const tokens = {
    name: TITLE,
    version: 1,
    // The provenance the page keeps and a re-sync shows: never an input.
    meta: { source: 'github', repo: REPOSITORY, ref, synced: new Date().toISOString().slice(0, 10) },
    color: { themes: themes.map((theme) => ({ id: theme.id, name: theme.name })), tokens: colour },
    type: { fonts, families: { sans: family }, groups },
    spacing: { tokens: spacing.map(({ name, value, usage }) => ({ name, value, usage })) },
    radius: { tokens: radius.map(({ name, value, usage }) => ({ name, value, usage })) },
    shadow: { tokens: shadow },
  }
  return { tokens, own, resolved, motion, rest, themeOnly }
}

// ---------------------------------------------------------------------------------------------------------------------
// tokens.css (laid out as the page compiles it) and the part of bundle.css the tokens do not hold

/** A theme's declarations of the colour and shadow tokens: all of them for the first theme, else those that differ. */
function themeBlock(tokens, theme, all) {
  const first = tokens.color.themes[0].id
  const lines = []
  for (const token of [...tokens.color.tokens, ...tokens.shadow.tokens]) {
    const value = token.value[theme]
    if (all || value !== token.value[first]) lines.push(`  --${token.name}: ${value};`)
  }
  return lines
}

function tokensCss(tokens) {
  const themes = tokens.color.themes.slice(0, SHOWN_THEMES)
  const parts = [`/* ${TITLE} — generated from tokens.json */`]
  parts.push(`:root, [data-theme="${themes[0].id}"] {\n${themeBlock(tokens, themes[0].id, true).join('\n')}\n}`)
  for (const theme of themes.slice(1)) parts.push(`[data-theme="${theme.id}"] {\n${themeBlock(tokens, theme.id, false).join('\n')}\n}`)
  const plain = [...tokens.spacing.tokens, ...tokens.radius.tokens].map((token) => `  --${token.name}: ${token.value};`)
  for (const [key, stack] of Object.entries(tokens.type.families)) plain.push(`  --font-${key}: ${stack};`)
  parts.push(`:root {\n${plain.join('\n')}\n}`)
  for (const group of tokens.type.groups) {
    for (const style of group.styles) {
      const rules = [`font-family: var(--font-${style.family ?? group.family})`, `font-size: ${style.fontSize}`]
      if (style.lineHeight !== undefined) rules.push(`line-height: ${style.lineHeight}`)
      if (style.fontWeight !== undefined) rules.push(`font-weight: ${style.fontWeight}`)
      if (style.letterSpacing !== undefined) rules.push(`letter-spacing: ${style.letterSpacing}`)
      parts.push(`.${style.name} { ${rules.join('; ')}; }`)
    }
  }
  for (const font of tokens.type.fonts) {
    parts.push(
      `@font-face { font-family: "${font.family}"; src: url("${font.file}") format("woff2"); font-weight: ${font.weight}; ` +
        `font-style: ${font.style}; font-display: swap; unicode-range: ${font.unicodeRange}; }`,
    )
  }
  return `${parts.join('\n\n')}\n`
}

/** What bundle.css adds before the app's stylesheets: the motion tokens, the page's ground, the dark themes' scheme, the themes past the eighth. */
function bundleCssHead(built, themes) {
  const { tokens, own, motion, rest } = built
  const lines = [
    '/*',
    ` * ${TITLE}'s component styles for the Design System (tools/design-system/build.mjs). The colours, spacing, radii, shadows and`,
    ' * fonts are the tokens\' (tokens.css, from tokens.json). This file adds what the tokens cannot hold, then the app\'s own',
    ' * stylesheets as the app writes them: base, signs, frame, marks, widgets, streak, widget-streak, themepicker, sky, anastasya',
    ' * and motion.',
    ' */',
    '',
    '/* The motion tokens (the format has no motion family); motion.css below drops every duration to 0 under reduced motion. */',
    `:root {\n${motion.map((token) => `  ${token.name}: ${token.value};`).join('\n')}\n}`,
  ]
  if (rest.length > 0) {
    lines.push(
      '',
      `/* ${rest.join(', ')}, no plain colour: declared again on every theme, as each value is worked out where it is declared`,
      '   (an element with its own data-theme inside the page gets its own theme\'s). */',
      perThemeRules(rest, own, themes.map((theme) => theme.id)),
    )
  }
  const dark = themes.filter((theme) => theme.dark).map((theme) => `[data-theme='${theme.id}']`)
  if (dark.length > 0) lines.push('', '/* The dark themes. */', `${dark.join(', ')} { color-scheme: dark; }`)
  const later = tokens.color.themes.slice(SHOWN_THEMES)
  if (later.length > 0) {
    lines.push(
      '',
      `/* The themes past the eighth, which the Design System page keeps in tokens.json but neither shows nor compiles: every`,
      '   colour and shadow of theirs, from tokens.json, so that data-theme works for every theme wherever this file is loaded,',
      '   on the root or on an element inside a page of another theme. */',
    )
    for (const theme of later) lines.push(`[data-theme="${theme.id}"] {\n${themeBlock(tokens, theme.id, true).join('\n')}\n}`)
  }
  lines.push(
    '',
    '/* A piece of the rail, for the profile card to stand on outside the window (the design system\'s own class). */',
    '.gbds-rail { display: inline-block; width: var(--rail-w); padding: 14px 0 4px; border-radius: var(--radius-12); background: var(--rail); color: var(--rail-text); }',
    '',
  )
  return lines.join('\n')
}

// ---------------------------------------------------------------------------------------------------------------------
// Assets: the logos, the signs, the footage

function buildAssets(app, ink) {
  const assets = []
  const add = (group, name, from) => {
    const file = `assets/${group}/${name}`
    if (from !== undefined) copy(from, file)
    assets.push({ group, name, file })
  }

  const icon = read(path.join(ROOT, 'shell', 'assets', 'icon.svg'))
  const svg = icon.slice(icon.indexOf('<svg'))
  write('assets/Logos/guild-board-icon.svg', svg)
  add('Logos', 'guild-board-icon.svg')
  const star = /<path d="([^"]+)" fill="(#[0-9A-Fa-f]{6})"\/>/.exec(svg)
  if (star === null) throw new Error('shell/assets/icon.svg has no star path')
  write('assets/Logos/guild-board-star.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="4 4 24 24"><path d="${star[1]}" fill="${star[2]}"/></svg>\n`)
  add('Logos', 'guild-board-star.svg')
  write(
    'assets/Logos/README.md',
    [
      '# Logos',
      '',
      `- \`guild-board-icon.svg\`: the app's icon, the four-point star in the rail's pale gold (${star[2]}) on the rail's navy, in a square with rounded corners. Use it as it is, never recoloured or redrawn.`,
      `- \`guild-board-star.svg\`: the icon's star alone, in the same pale gold (${star[2]}, the \`gold\` token), made for the rail's navy and other dark grounds. On parchment the star is set as the character ✦ in the \`brand\` gold instead.`,
      '',
      'The name is set in type: "Guild Board" in Alegreya Sans 800 after the ✦, as the rail and the README do. There is no wordmark file.',
      '',
    ].join('\n'),
  )

  for (const name of app.signNames) {
    let sign = app.drawSign(name)
    sign = sign
      .replace(' class="sign"', '')
      .replace(' aria-hidden="true"', '')
      .replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ')
      .replaceAll('class="f"', `fill="${ink}" fill-opacity="0.2"`)
      .replaceAll('class="fs"', `fill="${ink}" stroke="none"`)
      .replaceAll('currentColor', ink)
    if (/class=|currentColor/.test(sign)) throw new Error(`The sign ${name} still has a class or currentColor: ${sign}`)
    write(`assets/Signs/${name}.svg`, `${sign}\n`)
    add('Signs', `${name}.svg`)
  }
  write(
    'assets/Signs/README.md',
    [
      '# Signs',
      '',
      `Guild Board's own line drawings (web/src/ui/Sign.tsx), one per file: a 20 × 20 square, lines 1.5 thick with round ends and joins, a few solid dots and faint fills. Each file is drawn in Parchment's ink, ${ink}: change that colour (it is the stroke, and the fill of the solid and faint parts) to recolour a sign. In the app a sign takes the colour of the text around it: the \`w-icon\` gold on a widget's heading, \`rail-muted\` on the rail and \`gold\` for the current page, \`resin\` and \`fill\` in the plate.`,
      '',
      'In a page that loads the bundle, draw them with `GuildBoard.Sign` instead (it follows `color`).',
      '',
      `The ${app.signNames.length} signs: ${app.signNames.map((name) => `\`${name}\``).join(', ')}.`,
      '',
    ].join('\n'),
  )

  const footage = fs.existsSync(FOOTAGE)
    ? fs.readdirSync(FOOTAGE).filter((name) => name.toLowerCase().endsWith('.mp4')).sort()
    : []
  for (const name of footage) add('Footage', name, path.join(FOOTAGE, name))
  if (footage.length > 0) {
    write(
      'assets/Footage/README.md',
      [
        '# Footage',
        '',
        'Scenes of Guild Board on its demo data, filmed headless at 60 frames a second (`npm run promo`): landscape at 1920 × 1080 and portrait at 1080 × 1350 (the `-portrait` files). Made-up account, no player data. Place them in a canvas as video; trim, never re-colour.',
        '',
        footageList(footage, ''),
        '',
      ].join('\n'),
    )
  }
  return { assets, footage }
}

/**
 * What each scene of `npm run promo` shows (web/screens/promo.spec.ts), on the demo's Sunday 20 December 2026; its
 * `-portrait` film is the same scene at 1080 × 1350. A film of a scene not named here fails the check.
 */
const SCENES = {
  'board-anastasya-night': 'the Board in Anastasya night, with the lights, the snow caps, the falling snow and her sky',
  'theme-switch': 'the Board on Parchment switched to Anastasya and back, as a change in Settings switches it',
  'streak-restore': "the streak's panel opened from the top bar, and Restore pressed: Saturday, missed, is restored and the run joins up to 9 days",
  'achievements-version': 'the Achievements page filtered to the newest version, back to All, and scrolled under its bar',
  'pulls-7-3': "the Pulls page with the demo's 7.3 banners, scrolled",
}

/** The scene a film is of: its name without `.mp4` and `-portrait`. */
const sceneOf = (name) => name.replace(/\.mp4$/i, '').replace(/-portrait$/, '')

/** One line for each film, its path under `folder` (`assets/Footage/` in the README), its size and what it shows. */
function footageList(footage, folder) {
  return footage
    .map((name) => `- \`${folder}${name}\`, ${/-portrait\.mp4$/i.test(name) ? '1080 × 1350' : '1920 × 1080'}: ${SCENES[sceneOf(name)] ?? 'a scene of the demo'}.`)
    .join('\n')
}

// ---------------------------------------------------------------------------------------------------------------------
// The README (brand.md with its generated parts)

function themesTable(themes) {
  const rows = themes.map(
    (theme, index) =>
      `| ${theme.name} | \`${theme.id}\` | ${theme.words || '—'} | ${theme.dark ? 'dark' : 'light'} | ${index < SHOWN_THEMES ? 'tokens.css' : 'bundle.css'} |`,
  )
  return ['| Theme | `data-theme` | In the picker | Kind | Declared by |', '| --- | --- | --- | --- | --- |', ...rows].join('\n')
}

function motionTable(motion) {
  return [
    '| Token | Value | For |',
    '| --- | --- | --- |',
    ...motion.map((token) => `| \`${token.name}\` | \`${token.value}\` | ${token.usage} |`),
  ].join('\n')
}

function componentList(summaries) {
  return COMPONENTS.map((component) => `- \`${component.name}\`: ${summaries[component.name]}`).join('\n')
}

function notSynced(built, footage) {
  const lines = [
    `- Variables kept out of tokens.json: ${built.rest.map((name) => `\`${name}\``).join(', ')} (no plain colour: bundle.css declares it) and the motion tokens (the format has no motion family: they are in the table above and in bundle.css). The overlay's dark panel (\`.on-dark\`, which sets the \`w-\` roles again over the game) and the dark card of a character's own pages (elements.css: \`--card-bg\`, \`--el\`, \`--el2\` and their glows) are not here.`,
    ...(built.themeOnly.length === 0
      ? []
      : [`- Declared by a theme alone, with no Parchment value, so not tokens: ${built.themeOnly.map((entry) => `\`${entry}\``).join(', ')}.`]),
    `- The page shows and compiles the first ${SHOWN_THEMES} themes; the other ${Math.max(0, built.tokens.color.themes.length - SHOWN_THEMES)} are kept in tokens.json and declared by bundle.css.`,
    '- Fonts: Alegreya Sans in its latin subset, the four weights the app loads (400, 500, 700, 800). Its other subsets (latin-ext, cyrillic, greek, vietnamese) are not here.',
    "- Element marks: the app draws an element as a dot in its ink beside the element's name; the `el-*` colour tokens carry those inks. There are no element pictures here.",
    `- Components, built from the app's source (Vite's library mode, React read from the page): ${COMPONENTS.map((component) => component.name).join(', ')}. The frame's pieces and ThemeSwatch are presentational copies of the app's markup on demo values; the real ones read the app's core.`,
    footage.length > 0
      ? `- Footage: ${footage.length} films from \`npm run promo\` (named under Footage above); the window's live motion is in them, not in the components.`
      : '- Footage: none yet. `npm run promo` films it; the next build of this system takes it.',
    "- Every page, every widget's view and the planner need the core: they are not components here. Their classes are in bundle.css (frame.css, widgets.css) for a canvas that recreates one by hand.",
  ]
  return lines.join('\n')
}

function readme(built, themes, summaries, footage, signNames) {
  const fill = {
    THEMES: themesTable(themes),
    MOTION: motionTable(built.motion),
    SIGN_COUNT: String(signNames.length),
    COMPONENTS: componentList(summaries),
    FOOTAGE:
      footage.length > 0
        ? `Films of the demo in the window, with its motion running, in \`assets/Footage\` (60 frames a second, H.264, each under 20 MB):\n\n${footageList(footage, 'assets/Footage/')}`
        : 'None yet: `npm run promo` films the demo, and the next build of this system takes the films into `assets/Footage`.',
    NOT_SYNCED: notSynced(built, footage),
  }
  const text = read(path.join(HERE, 'brand.md')).replace(/\{\{([A-Z_]+)\}\}/g, (whole, key) => {
    if (fill[key] === undefined) throw new Error(`brand.md asks for {{${key}}}, which the build does not fill`)
    return fill[key]
  })
  // No "Consuming this system" section: the page writes its own when the system is saved.
  return `${text.trimEnd()}\n`
}

// ---------------------------------------------------------------------------------------------------------------------
// The components

function buildComponents(signNames) {
  const types = read(path.join(HERE, 'index.d.ts'))
  const union = /export type SignName =([\s\S]*?)\n\n/.exec(types)
  const typed = union === null ? [] : [...union[1].matchAll(/'([a-z-]+)'/g)].map((found) => found[1])
  if (typed.join() !== signNames.join()) {
    throw new Error(`index.d.ts's SignName is not the app's signs, in order:\n  app: ${signNames.join(' ')}\n  d.ts: ${typed.join(' ')}`)
  }
  const summaries = {}
  for (const component of [...COMPONENTS, { name: 'Cover' }]) {
    const html = read(path.join(HERE, 'previews', `${component.name}.html`))
    const marker = component.name === 'Cover' ? /^<!-- @dsCard height=\d+ -->\r?\n/ : /^<!-- @dsCard group="[^"]+" height=\d+ -->\r?\n/
    if (!marker.test(html)) throw new Error(`previews/${component.name}.html must start with its @dsCard line`)
    write(`components/${component.name}/preview.html`, html)
    if (component.name === 'Cover') continue
    const guide = read(path.join(HERE, 'previews', `${component.name}.md`))
    const first = guide.replace(/^# .*\n+/, '').split('\n')[0]
    summaries[component.name] = first.slice(0, first.search(/\.(\s|$)/) + 1) || first
    write(`components/${component.name}/README.md`, guide)
  }
  copy(path.join(HERE, 'index.d.ts'), 'components/index.d.ts')
  return summaries
}

/** The built bundle itself: bundle.js run in a context of its own with the web folder's React as `window.React`. */
function bundleModule() {
  const React = webRequire('react')
  const sandbox = { React, ReactDOM: {}, console }
  sandbox.window = sandbox
  vm.createContext(sandbox)
  vm.runInContext(read(path.join(PROJECT, 'components', 'bundle.js')), sandbox, { filename: 'bundle.js' })
  return sandbox[NAMESPACE]
}

/** Every class the presentational copies draw, each drawn from the built bundle on demo values (COPIES) to static markup. */
function copyClassesOf(ds) {
  const React = webRequire('react')
  const { renderToStaticMarkup } = webRequire('react-dom/server')
  const elements = COPIES(React.createElement, ds)
  return new Set(elements.flatMap((element) => [...classesIn(renderToStaticMarkup(element))]))
}

/** The demo's streak answers, each held to the core's rules on the demo's day (streakProblems). */
function demoProblems(ds) {
  return Object.entries(ds.demoStreaks).flatMap(([name, streak]) =>
    streakProblems(streak, ds.demoNow).map((problem) => `demoStreaks.${name}: ${problem}`),
  )
}

async function buildBundle(vite, head) {
  await vite.build({
    configFile: path.join(HERE, 'vite.config.ts'),
    configLoader: 'runner',
    root: HERE,
    cacheDir: path.join(OUT, '.vite'),
    logLevel: 'warn',
    build: { outDir: path.join(PROJECT, 'components') },
  })
  const js = path.join(PROJECT, 'components', 'bundle.js')
  const header = { format: 4, namespace: NAMESPACE, components: COMPONENTS.map((component) => ({ name: component.name })) }
  fs.writeFileSync(js, `/* @ds-bundle: ${JSON.stringify(header)} */\n${read(js)}`)
  const css = path.join(PROJECT, 'components', 'bundle.css')
  fs.writeFileSync(css, `${head}\n${read(css)}`)
  written.push('components/bundle.js', 'components/bundle.css')
}

// ---------------------------------------------------------------------------------------------------------------------
// The index and the uploads

function keyOf(name) {
  return [...Buffer.from(name)].map((byte) => (/[A-Za-z0-9_./-]/.test(String.fromCharCode(byte)) ? String.fromCharCode(byte) : `~${byte.toString(16).padStart(2, '0')}`)).join('')
}

function buildIndex(assets, ref) {
  const tiles = { Logos: 'm', Signs: 's', Footage: 'l' }
  const groups = [...new Set(assets.map((asset) => asset.group))]
  const now = new Date().toISOString()
  const index = {
    v: 3,
    layout: 'files',
    createdOnFiles: { v: 1, at: now },
    title: TITLE,
    namespace: NAMESPACE,
    libraries: [
      { name: 'react', version: '18' },
      { name: 'react-dom', version: '18' },
    ],
    sections: {},
    groups,
    assetGroups: Object.fromEntries(
      groups.map((group) => [
        group,
        { name: group, tile: tiles[group] ?? 'm', order: assets.filter((asset) => asset.group === group).map((asset) => asset.name), files: {} },
      ]),
    ),
    blobs: {},
    docs: { readme: 'project/README.md', sections: [] },
    lastChange: {
      by: git('config', 'user.name') || 'Claude',
      at: now,
      via: `GitHub · ${REPOSITORY}@${ref.split('@')[1]}`,
      note: `Built by tools/design-system from ${ref}`,
    },
  }
  write('design-system.json', `${JSON.stringify(index, null, 2)}\n`)
  const uploads = {
    about:
      'The files under project/assets/ that are not text: upload each to the system as an asset, then put its record, with the blob id the upload returns, at assetGroups.<group>.files.<key> in project/design-system.json, which goes last.',
    assets: assets.map((asset) => {
      const file = path.join(PROJECT, asset.file)
      return {
        group: asset.group,
        key: keyOf(asset.name),
        path: file,
        record: { name: asset.name, size: fs.statSync(file).size, type: MEDIA_TYPES[path.extname(asset.name).toLowerCase()] },
      }
    }),
  }
  fs.writeFileSync(path.join(OUT, 'uploads.json'), `${JSON.stringify(uploads, null, 2)}\n`)
}

// ---------------------------------------------------------------------------------------------------------------------
// --check

function sizeOf(file) {
  return fs.statSync(path.join(PROJECT, file)).size
}

/** App classes a preview may style on purpose: the text inside a ring, which the app sizes per widget. */
const ALLOWED_APP_CLASSES = new Set(['ring-in', 'fig', 'of', 'sign'])

/**
 * Classes the app's own markup carries with no rule of their own, which the copies keep as the app has them: `gb-ava-pic`, the
 * name ProfileCard.tsx gives the avatar's Picture (frame.css styles it as `.gb-ava .pic`), and `green`, the synced dot's
 * (Plate.tsx writes `gb-dot ${dot}`; frame.css's `.gb-dot` is green by itself, `.busy` and `.grey` change it).
 */
const HOOK_CLASSES = new Set(['gb-ava-pic', 'green'])

function staticChecks(tokens, copyClasses) {
  const problems = []
  const first = tokens.color.themes[0].id
  // A value counts only when it is a string: a null or a missing one is a hole in that theme.
  const count = (theme) => tokens.color.tokens.filter((token) => typeof token.value[theme] === 'string').length
  for (const theme of tokens.color.themes) {
    if (count(theme.id) !== count(first)) problems.push(`${theme.id} has ${count(theme.id)} colour tokens, Parchment ${count(first)}`)
  }
  const text = read(path.join(PROJECT, 'tokens.json'))
  if (/var\(|color-mix\(/i.test(text)) problems.push('tokens.json holds a var() or color-mix() value')
  if (tokens.color.tokens.some((token) => typeof token.usage !== 'string' || token.usage === '')) problems.push('a colour token has no usage note')
  const js = read(path.join(PROJECT, 'components', 'bundle.js'))
  if (sizeOf('components/bundle.js') >= 6 * 1024 * 1024) problems.push('bundle.js is 6 MB or more')
  if (/<\/script/i.test(js)) problems.push('bundle.js holds "</script"')
  if (js.includes('<!--')) problems.push('bundle.js holds "<!--"')
  if (!js.startsWith('/* @ds-bundle: ')) problems.push('bundle.js does not start with its @ds-bundle line')
  const css = read(path.join(PROJECT, 'components', 'bundle.css'))
  if (/<\/style/i.test(css)) problems.push('bundle.css holds "</style"')
  // Every custom property bundle.css reads without a fallback is declared by tokens.css or bundle.css, or set inline by a component.
  const declared = new Set([...`${css}\n${read(path.join(PROJECT, 'tokens.css'))}`.matchAll(/(--[\w-]+)\s*:/g)].map((found) => found[1]))
  const inline = new Set([...js.matchAll(/[`'"](--[\w-]+)[`'"]/g)].map((found) => found[1]))
  const unset = [...new Set([...css.matchAll(/var\((--[\w-]+)\s*\)/g)].map((found) => found[1]))].filter((name) => !declared.has(name) && !inline.has(name))
  if (unset.length > 0) problems.push(`bundle.css reads custom properties nothing declares: ${unset.join(', ')}`)
  // A preview's own classes (in its <style>) must not be classes of the app's, which bundle.css already styles.
  const appClasses = cssClasses(css)
  for (const file of written.filter((name) => name.endsWith('preview.html'))) {
    const own = cssClasses(/<style>([\s\S]*?)<\/style>/.exec(read(path.join(PROJECT, file)))?.[1] ?? '')
    const shared = [...own].filter((name) => appClasses.has(name) && !ALLOWED_APP_CLASSES.has(name))
    if (shared.length > 0) problems.push(`${file} styles classes of the app's own: ${shared.join(', ')}`)
  }
  // Every class the presentational copies draw is one bundle.css styles: a copy drifting from the app's markup shows here.
  const unstyled = [...copyClasses].filter((name) => !appClasses.has(name) && !HOOK_CLASSES.has(name)).sort()
  if (unstyled.length > 0) problems.push(`the presentational copies use classes bundle.css does not style: ${unstyled.join(', ')}`)
  // tokens.css gives each type style a class of its name: none may be a class the app's stylesheets already use.
  for (const style of tokens.type.groups.flatMap((group) => group.styles)) {
    if (new RegExp(`\\.${style.name}(?![\\w-])`).test(css)) problems.push(`the type style ${style.name} is also a class in bundle.css`)
  }
  const caps = [
    ['README.md', 200 * 1024],
    ['tokens.json', 512 * 1024],
    ['components/bundle.css', 2 * 1024 * 1024],
    ['components/index.d.ts', 1.5 * 1024 * 1024],
  ]
  for (const [file, cap] of caps) if (sizeOf(file) > cap) problems.push(`${file} is over its cap`)
  for (const file of written) {
    if (file.endsWith('preview.html') && sizeOf(file) > 256 * 1024) problems.push(`${file} is over 256 KB`)
    if (file.startsWith('fonts/') && sizeOf(file) > 1024 * 1024) problems.push(`${file} is over 1 MB`)
    if (file.endsWith('.svg') && sizeOf(file) > 2 * 1024 * 1024) problems.push(`${file} is over 2 MB`)
    if (file.endsWith('.mp4') && sizeOf(file) > 20 * 1000 * 1000) problems.push(`${file} is over 20 MB`)
    if (file.endsWith('preview.html') && /<(iframe|frame|object|embed|portal|noscript)\b/i.test(read(path.join(PROJECT, file)))) {
      problems.push(`${file} holds an element the format refuses`)
    }
  }
  if (tokens.color.themes.length > SHOWN_THEMES) {
    console.log(`  note: ${tokens.color.themes.length} themes; the page shows the first ${SHOWN_THEMES}, bundle.css declares the rest`)
  }
  return problems
}

function gameRunning() {
  try {
    return execFileSync('tasklist', ['/FI', 'IMAGENAME eq GenshinImpact.exe', '/NH'], { encoding: 'utf8' }).includes('GenshinImpact.exe')
  } catch {
    return false
  }
}

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')

/**
 * React 18 as the previews load it, kept in build/design-system/.cache after the first fetch. A file is used only when its
 * SHA-256 is the pinned one, fetched or kept: a kept file that is not is fetched again, a fetched one that is not is refused.
 */
async function reactScripts() {
  const cache = path.join(OUT, '.cache')
  fs.mkdirSync(cache, { recursive: true })
  const scripts = []
  for (const { url, sha256: pinned } of REACT_SCRIPTS) {
    const file = path.join(cache, url.split('/npm/')[1].replace(/[/@]/g, '_'))
    if (!fs.existsSync(file) || sha256(fs.readFileSync(file)) !== pinned) {
      const answer = await fetch(url, { redirect: 'error' })
      if (!answer.ok) throw new Error(`${url} answered ${answer.status}`)
      const bytes = Buffer.from(await answer.arrayBuffer())
      if (sha256(bytes) !== pinned) throw new Error(`${url} is not the file pinned by its SHA-256 (${pinned}); nothing is run from it`)
      fs.writeFileSync(file, bytes)
    }
    scripts.push({ url, body: read(file) })
  }
  return scripts
}

const MIME = { '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.html': 'text/html', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.mp4': 'video/mp4', '.md': 'text/markdown' }

/**
 * Opens each preview as the Design System's frame shows it: on the system's origin, with tokens.css, bundle.css, React 18,
 * ReactDOM 18 and bundle.js loaded first and `data-theme` set to the first theme. A console error, a page error, a request
 * that fails or an empty root fails the check. Each preview is pictured in build/design-system/check/, the cover in every theme.
 */
async function previewChecks(tokens) {
  if (gameRunning()) {
    console.log('  The game is running: the previews are not opened (no browser while it runs). Run --check again later.')
    return []
  }
  const scripts = await reactScripts()
  const { chromium } = webRequire('@playwright/test')
  const shots = path.join(OUT, 'check')
  fs.rmSync(shots, { recursive: true, force: true })
  fs.mkdirSync(shots, { recursive: true })
  const origin = 'https://guild-board.design-system.test'
  const head = [
    `<link rel="stylesheet" href="${origin}/project/tokens.css">`,
    `<link rel="stylesheet" href="${origin}/project/components/bundle.css">`,
    ...scripts.map((script) => `<script src="${script.url}"></script>`),
    `<script src="${origin}/project/components/bundle.js"></script>`,
  ].join('\n')
  const browser = await chromium.launch({ channel: 'msedge' })
  const problems = []
  try {
    const context = await browser.newContext({ viewport: { width: 960, height: 720 }, deviceScaleFactor: 1 })
    await context.route('**/*', async (route) => {
      const url = new URL(route.request().url())
      const script = scripts.find((each) => each.url === url.href)
      if (script !== undefined) return route.fulfill({ status: 200, contentType: 'text/javascript', body: script.body })
      if (url.origin !== origin) return route.abort()
      const file = path.join(OUT, decodeURIComponent(url.pathname))
      if (!file.startsWith(PROJECT) || !fs.existsSync(file)) return route.fulfill({ status: 404, body: 'not found' })
      let body = fs.readFileSync(file)
      if (url.searchParams.has('frame')) {
        const theme = url.searchParams.get('theme') ?? tokens.color.themes[0].id
        body = body
          .toString('utf8')
          .replace(/<html([^>]*)>/i, `<html$1 data-theme="${theme}">`)
          .replace(/<head>/i, `<head>\n${head}`)
      }
      return route.fulfill({ status: 200, contentType: MIME[path.extname(file)] ?? 'application/octet-stream', body })
    })
    const names = [...COMPONENTS.map((component) => component.name), 'Cover']
    for (const name of names) {
      const themes = name === 'Cover' ? tokens.color.themes.map((theme) => theme.id) : [tokens.color.themes[0].id]
      for (const theme of themes) {
        const page = await context.newPage()
        const errors = []
        page.on('console', (message) => {
          if (message.type() === 'error') errors.push(message.text())
        })
        page.on('pageerror', (error) => errors.push(error.message))
        page.on('requestfailed', (request) => errors.push(`failed: ${request.url()}`))
        page.on('response', (response) => {
          if (response.status() >= 400) errors.push(`${response.status()}: ${response.url()}`)
        })
        const html = read(path.join(PROJECT, 'components', name, 'preview.html'))
        const height = Number(/height=(\d+)/.exec(html)[1])
        await page.setViewportSize({ width: 960, height: Math.max(height, 120) })
        await page.goto(`${origin}/project/components/${name}/preview.html?frame&theme=${theme}`)
        await page.evaluate(() => document.fonts.ready)
        await page.waitForTimeout(1200) // the marks' entrance motion plays once
        const state = await page.evaluate((namespace) => {
          const root = document.body
          return {
            namespace: Object.keys(window[namespace] ?? {}),
            empty: root === null || root.innerText.trim() === '' && root.querySelector('svg, i, span') === null,
            // A face of tokens.css's that the page has loaded (fonts.check alone says yes when no face is declared at all).
            font: [...document.fonts].some((face) => face.family.replace(/["']/g, '') === 'Alegreya Sans' && face.status === 'loaded'),
            // A widget drawn at another size than its cells give it (WidgetCard's own width and height): a row too wide for
            // the frame squeezes it, as a widget's frame may shrink (min-width 0).
            squeezed: [...document.querySelectorAll('.w[style]')].flatMap((card) => {
              const box = card.getBoundingClientRect()
              const [width, height] = [parseFloat(card.style.width), parseFloat(card.style.height)]
              return Math.abs(box.width - width) > 1 || Math.abs(box.height - height) > 1
                ? [`${card.getAttribute('aria-label')} is drawn ${Math.round(box.width)} × ${Math.round(box.height)}, not ${width} × ${height}`]
                : []
            }),
          }
        }, NAMESPACE)
        if (state.empty) errors.push('the preview drew nothing')
        errors.push(...state.squeezed)
        // The page frames a preview at its card's height: what is drawn below it is cut off.
        const tall = await page.evaluate(() => Math.ceil(document.body.getBoundingClientRect().height))
        if (tall > height) errors.push(`the preview is ${tall} px tall, and its card ${height} (height= on its first line)`)
        if (!state.font) errors.push('Alegreya Sans did not load')
        for (const component of COMPONENTS) {
          if (!state.namespace.includes(component.name)) errors.push(`window.${NAMESPACE}.${component.name} is missing`)
        }
        await page.screenshot({ path: path.join(shots, theme === tokens.color.themes[0].id ? `${name}.png` : `${name}-${theme}.png`), fullPage: true })
        for (const error of errors) problems.push(`${name} (${theme}): ${error}`)
        await page.close()
      }
    }
  } finally {
    await browser.close()
  }
  return problems
}

// ---------------------------------------------------------------------------------------------------------------------

function summary() {
  const folders = {}
  for (const file of written) {
    const top = file.includes('/') ? file.split('/').slice(0, file.startsWith('components/') || file.startsWith('assets/') ? 2 : 1).join('/') : '.'
    const size = sizeOf(file)
    folders[top] ??= { files: 0, bytes: 0 }
    folders[top].files += 1
    folders[top].bytes += size
  }
  const total = written.reduce((sum, file) => sum + sizeOf(file), 0)
  console.log(`\n${written.length} files, ${(total / 1024).toFixed(0)} KB, in ${rel(PROJECT)}/`)
  for (const [folder, { files, bytes }] of Object.entries(folders).sort()) {
    console.log(`  ${folder.padEnd(28)} ${String(files).padStart(3)} files ${(bytes / 1024).toFixed(1).padStart(8)} KB`)
  }
}

async function main() {
  const started = Date.now()
  fs.rmSync(PROJECT, { recursive: true, force: true })
  fs.mkdirSync(PROJECT, { recursive: true })
  const vite = await import(pathToFileURL(webRequire.resolve('vite')).href)
  const foundations = JSON.parse(read(path.join(HERE, 'foundations.json')))
  const branch = git('rev-parse', '--abbrev-ref', 'HEAD')
  const sha = git('rev-parse', '--short', 'HEAD')
  const ref = `${branch}@${sha}`
  if (git('status', '--porcelain') !== '') console.log(`Note: the tree has changes that are not in ${ref}.`)

  const app = await loadApp(vite)
  const themes = themesOf(app)
  const built = buildTokens(app, themes, foundations, ref)
  write('tokens.json', `${JSON.stringify(built.tokens, null, 2)}\n`)
  write('tokens.css', tokensCss(built.tokens))
  for (const font of built.tokens.type.fonts) copy(webRequire.resolve(`@fontsource/alegreya-sans/files/${path.basename(font.file)}`), font.file)
  copy(webRequire.resolve('@fontsource/alegreya-sans/LICENSE'), 'licenses/Alegreya-Sans-OFL.txt')

  const { assets, footage } = buildAssets(app, built.tokens.color.tokens.find((token) => token.name === 'ink').value.parchment)
  await buildBundle(vite, bundleCssHead(built, themes))
  const summaries = buildComponents(app.signNames)
  write('README.md', readme(built, themes, summaries, footage, app.signNames))
  buildIndex(assets, ref)
  summary()
  console.log(`Built in ${((Date.now() - started) / 1000).toFixed(1)} s. Uploads to make: ${assets.length} (${rel(path.join(OUT, 'uploads.json'))}).`)
  if (footage.length === 0) console.log(`No footage yet in ${rel(FOOTAGE)} (npm run promo films it).`)
  if (built.themeOnly.length > 0) console.log(`Declared by a theme alone, left out of the tokens: ${built.themeOnly.join(', ')}.`)

  if (STATIC) {
    console.log(CHECK ? '\nChecking…' : '\nChecking, with no browser (--static)…')
    const ds = bundleModule()
    const copyClasses = copyClassesOf(ds)
    const problems = [
      ...staticChecks(built.tokens, copyClasses),
      ...demoProblems(ds),
      ...footage.filter((name) => SCENES[sceneOf(name)] === undefined).map((name) => `the film ${name} is of a scene SCENES does not name`),
      ...(CHECK ? await previewChecks(built.tokens) : []),
    ]
    if (problems.length > 0) {
      console.error(`\nThe check failed:\n  - ${problems.join('\n  - ')}`)
      process.exitCode = 1
      return
    }
    const themesCount = built.tokens.color.themes.length
    const previews = CHECK
      ? `${COMPONENTS.length + 1} previews opened in Edge with no error (pictures in ${rel(path.join(OUT, 'check'))})`
      : 'the previews not opened (--check opens them in Edge)'
    console.log(
      `The check passed: ${themesCount} themes × ${built.tokens.color.tokens.length} colours each, no var() or color-mix(), ` +
        `bundle.js ${(sizeOf('components/bundle.js') / 1024).toFixed(0)} KB, the copies' ${copyClasses.size} classes all styled, ${previews}.`,
    )
  }
}

await main()
