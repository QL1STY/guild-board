// The design system producer's own value helpers (tokens.mjs). Run with `node --test tools/design-system/tokens.test.mjs`.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { JSX_SHIM } from './jsx-shim.mjs'
import {
  classesIn,
  cssBlocks,
  cssClasses,
  declarationsOf,
  kindOf,
  mixColours,
  normaliseColour,
  orderThemes,
  perThemeRules,
  resolveTheme,
  resolveValue,
  sameValue,
  streakProblems,
  themedColour,
} from './tokens.mjs'

test('an element ink is resolved through its theme, and is null when it is no plain colour', () => {
  assert.equal(themedColour('#2A7FA3', {}), '#2a7fa3')
  assert.equal(themedColour('var(--fill)', { '--fill': '#A6751F' }), '#a6751f')
  assert.equal(themedColour('currentColor', {}), null)
  assert.equal(themedColour('var(--nowhere)', {}), null)
})

test('a value holding var() is declared again on every theme, so a nested data-theme gets its own', () => {
  const own = {
    parchment: { '--page': 'radial-gradient(var(--page-light), var(--page-dark))' },
    midnight: {},
    slate: { '--page': 'var(--page-dark)' },
  }
  assert.equal(
    perThemeRules(['--page'], own, ['parchment', 'midnight', 'slate']),
    [
      ":root, [data-theme='parchment'] { --page: radial-gradient(var(--page-light), var(--page-dark)); }",
      "[data-theme='midnight'] { --page: radial-gradient(var(--page-light), var(--page-dark)); }",
      "[data-theme='slate'] { --page: var(--page-dark); }",
    ].join('\n'),
  )
})

test('the themes are ordered by the list first, then as they came', () => {
  const themes = ['parchment', 'midnight', 'slate', 'mist', 'anastasya'].map((id) => ({ id }))
  assert.deepEqual(
    orderThemes(themes, ['parchment', 'anastasya', 'mist', 'gone']).map((theme) => theme.id),
    ['parchment', 'anastasya', 'mist', 'midnight', 'slate'],
  )
})

test('the class guard reads the classes of markup and of a stylesheet', () => {
  assert.deepEqual(
    [...classesIn('<div class="gb-plate"><a class="gb-plate-cell  gb-x"></a><svg class="sign"></svg></div>')].sort(),
    ['gb-plate', 'gb-plate-cell', 'gb-x', 'sign'],
  )
  const classes = cssClasses('/* .not-me */ .gb-plate > .gb-plate-cell:hover, a.gb-x { width: 1.5px; } @media (x) { .deep { } }')
  assert.deepEqual([...classes].sort(), ['deep', 'gb-plate', 'gb-plate-cell', 'gb-x'])
})

test('the jsx shim gives static children to createElement one by one, and the key with the props', async () => {
  const calls = []
  globalThis.window = { React: { Fragment: 'F', createElement: (...args) => (calls.push(args), args) } }
  try {
    const shim = await import(`data:text/javascript,${encodeURIComponent(JSX_SHIM)}`)
    shim.jsxs('ul', { className: 'a', children: ['x', 'y'] }, 'k')
    shim.jsx('b', { children: 'z' })
    shim.jsx('i', { title: 't' }, 'j')
    assert.deepEqual(calls, [
      ['ul', { className: 'a', key: 'k' }, 'x', 'y'],
      ['b', { children: 'z' }],
      ['i', { title: 't', key: 'j' }],
    ])
    assert.equal(shim.Fragment, 'F')
  } finally {
    delete globalThis.window
  }
})

test('a hex colour is kept, lowercased', () => {
  assert.equal(normaliseColour('#F3ECDD'), '#f3ecdd')
  assert.equal(normaliseColour('#FFF'), '#fff')
})

test('rgb() in either syntax becomes rgba() with commas', () => {
  assert.equal(normaliseColour('rgb(255 255 255 / .55)'), 'rgba(255, 255, 255, 0.55)')
  assert.equal(normaliseColour('rgba(211, 188, 142, .10)'), 'rgba(211, 188, 142, 0.1)')
  assert.equal(normaliseColour('rgb(10, 20, 30)'), '#0a141e')
})

test('what is not a plain colour is refused', () => {
  assert.equal(normaliseColour('var(--ink)'), null)
  assert.equal(normaliseColour('radial-gradient(1200px 500px at 70% -10%, #fff 0%, #000 70%)'), null)
  assert.equal(normaliseColour('transparent'), null)
  assert.equal(normaliseColour('150px'), null)
})

test('color-mix in srgb with transparent gives the colour at that alpha', () => {
  assert.equal(mixColours('color-mix(in srgb, #3B4255 60%, transparent)'), 'rgba(59, 66, 85, 0.6)')
  assert.equal(
    mixColours('0 8px 18px -14px color-mix(in srgb, #3B4255 60%, transparent)'),
    '0 8px 18px -14px rgba(59, 66, 85, 0.6)',
  )
})

test('color-mix of two opaque colours mixes them', () => {
  assert.equal(mixColours('color-mix(in srgb, #000000 50%, #ffffff)'), '#808080')
  assert.equal(mixColours('color-mix(in srgb, #4A5366 55%, #F7F2E7)'), '#989ba0')
})

test('a theme resolves var() over its own values first, then Parchment', () => {
  const parchment = { '--page-dark': '#E6DDCA', '--ink': '#3B4255', '--focus': 'var(--ink)' }
  const slate = { '--page-dark': '#2A2F3A', '--page': 'var(--page-dark)' }
  const resolved = resolveTheme(parchment, slate)
  assert.equal(resolved['--page'], '#2A2F3A')
  assert.equal(resolved['--focus'], '#3B4255')
  assert.equal(resolved['--ink'], '#3B4255')
})

test('a var() with no value and no fallback, or a loop, is an error', () => {
  assert.throws(() => resolveTheme({ '--a': 'var(--missing)' }, {}), /--missing/)
  assert.throws(() => resolveTheme({ '--a': 'var(--b)', '--b': 'var(--a)' }, {}), /loop/)
  assert.equal(resolveTheme({ '--a': 'var(--missing, #fff)' }, {})['--a'], '#fff')
})

test('resolveValue writes a shadow with a theme\'s colours, color-mix computed', () => {
  const theme = { '--surface': '#F7F2E7', '--hairline': '#E6DBC2', '--shadow-ink': '#000000' }
  assert.equal(
    resolveValue('inset 0 0 0 3px var(--surface), 0 8px 18px -14px color-mix(in srgb, var(--shadow-ink) 60%, transparent)', theme),
    'inset 0 0 0 3px #f7f2e7, 0 8px 18px -14px rgba(0, 0, 0, 0.6)',
  )
})

test('kinds: colour, length, duration, easing, other', () => {
  assert.equal(kindOf('#3B4255'), 'colour')
  assert.equal(kindOf('rgba(43, 49, 66, .45)'), 'colour')
  assert.equal(kindOf('150px'), 'length')
  assert.equal(kindOf('90ms'), 'duration')
  assert.equal(kindOf('cubic-bezier(.22, .8, .24, 1)'), 'easing')
  assert.equal(kindOf('linear(0, 1.14 42%, .97 70%, 1)'), 'easing')
  assert.equal(kindOf('radial-gradient(1200px 500px at 70% -10%, #fff 0%, #000 70%) fixed #000'), 'other')
})

test('cssBlocks finds rules at the top and inside @media, and skips keyframes', () => {
  const css = `/* a { b: c } */
.a, .b { color: red; }
@keyframes spin { from { transform: none; } }
@media (prefers-reduced-motion: reduce) { .c { animation: none; } }
[data-theme='midnight'] .el-pyro { --el-ink: #EE8963; }`
  const blocks = cssBlocks(css)
  assert.deepEqual(
    blocks.map((block) => [block.selectors, block.at]),
    [
      [['.a', '.b'], null],
      [['.c'], '@media (prefers-reduced-motion: reduce)'],
      [["[data-theme='midnight'] .el-pyro"], null],
    ],
  )
})

test('declarationsOf reads every property, a value over several lines as one', () => {
  const body = `
  box-shadow:
    inset 0 0 0 3px var(--ledger-light),
    0 8px 18px -14px color-mix(in srgb, var(--shadow-ink) 60%, transparent);
  color: var(--ink);
  --sync-w: 176px;`
  assert.deepEqual(declarationsOf(body), {
    'box-shadow': 'inset 0 0 0 3px var(--ledger-light), 0 8px 18px -14px color-mix(in srgb, var(--shadow-ink) 60%, transparent)',
    color: 'var(--ink)',
    '--sync-w': '176px',
  })
})

test('sameValue compares a token with the CSS as written', () => {
  assert.equal(sameValue('0.02em', '.02em'), true)
  assert.equal(sameValue('-0.01em', '-.01em'), true)
  assert.equal(sameValue('12px', '12px'), true)
  assert.equal(sameValue('12px', '12.5px'), false)
})

/** A streak answer on Sunday 20 December 2026 (Europe, the game day from 03:00 UTC): Saturday missed and offered. */
function sundayStreak(changes = {}) {
  const week = (start, states) => ({
    start,
    days: states.map((state, index) => ({ day: `2026-12-${String(Number(start.slice(8)) + index).padStart(2, '0')}`, state })),
  })
  return {
    known: true,
    now: 1,
    longest: 20,
    today: { state: 'done', done: 4, of: 4 },
    resets_at: '2026-12-21T03:00:00+00:00',
    weeks: [week('2026-12-07', Array(7).fill('done')), week('2026-12-14', ['done', 'done', 'done', 'done', 'done', 'missed', 'done'])],
    offer: { day: '2026-12-19' },
    restores_left: 1,
    next_restore: null,
    ...changes,
  }
}

test('streakProblems finds nothing in an answer the core could give', () => {
  const now = '2026-12-20T10:00:00Z'
  assert.deepEqual(streakProblems(sundayStreak(), now), [])
  // Before 03:00 UTC it is still Saturday's game day: the same answer does not fit then.
  assert.ok(streakProblems(sundayStreak(), '2026-12-20T02:00:00Z').length > 0)
  // The run reaches past the weeks: now counts the days before them too, so it may be longer than the run they show.
  const all = sundayStreak({ now: 16, offer: null })
  all.weeks[1].days[5].state = 'done'
  assert.deepEqual(streakProblems(all, now), [])
  // Today still due neither adds nor breaks.
  const due = sundayStreak({ now: 15, offer: null, today: { state: 'due', done: 1, of: 4 } })
  due.weeks[1].days[5].state = 'done'
  due.weeks[1].days[6].state = 'due'
  assert.deepEqual(streakProblems(due, now), [])
})

test('streakProblems names what does not fit the day', () => {
  const now = '2026-12-20T10:00:00Z'
  const found = (changes, edit = () => {}) => {
    const streak = sundayStreak(changes)
    edit(streak)
    return streakProblems(streak, now).join(' | ')
  }
  assert.match(found({ now: 3 }), /now is 3/)
  assert.match(found({ longest: 0 }), /longest/)
  assert.match(found({ resets_at: '2026-12-18T03:00:00+00:00' }), /resets_at/)
  assert.match(found({ offer: { day: '2026-12-18' } }), /offer/)
  assert.match(found({ offer: null }), /offer/) // a missed day of the six before today between two runs, with a restore left
  // A day missed exactly seven days back is no longer offered (streak.py, OFFER_DAYS): only the six game days before today.
  const weekAgo = (streak) => {
    streak.weeks[1].days[5].state = 'done'
    streak.weeks[1].days[6].state = 'done'
    streak.weeks[0].days[6].state = 'missed' // Sunday 13 December, a week before today
  }
  assert.deepEqual(streakProblems((() => { const streak = sundayStreak({ offer: null, now: 7 }); weekAgo(streak); return streak })(), now), [])
  assert.match(found({ offer: { day: '2026-12-13' }, now: 7 }, weekAgo), /offer/)
  assert.match(found({ restores_left: 0, next_restore: null }), /restore/)
  assert.match(found({}, (streak) => { streak.weeks[1].days[6].state = 'later' }), /today/)
  assert.match(found({}, (streak) => { streak.weeks[1].days[3].state = 'later' }), /2026-12-17/)
  assert.match(found({ today: { state: 'due', done: 1, of: 4 } }), /today/)
  assert.match(
    streakProblems(sundayStreak(), '2026-12-17T10:00:00Z').join(' | '),
    /2026-12-18.*after today|after today.*2026-12-18/,
  )
})
