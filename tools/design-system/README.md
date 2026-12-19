# The design system producer

Writes Guild Board's design system for Claude (a "Design System" artifact in claude.ai) from this repository, so that a
design or an animation made in Claude looks like the app: the colours of every theme, the type and its font files, the
spacing and radii, the signs, the marks, the frame's pieces, the commission streak and the winter decorations as live React
components, and the brand book.

A developer tool outside the app: nothing here ships with Guild Board, and the app never runs it.

## Run it

```
npm run design-system --prefix web               # writes build/design-system/
npm run design-system --prefix web -- --static   # and runs the checks that need no browser
npm run design-system --prefix web -- --check    # and those, then each preview opened in Edge
node --test tools/design-system/tokens.test.mjs  # the value helpers' and the JSX shim's tests
```

It writes `build/design-system/` (git-ignored) and nothing else:

- `project/`: every file of the system, at its path in the artifact (`design-system.json`, `tokens.json`, `tokens.css`,
  `README.md`, `fonts/`, `licenses/`, `assets/`, `components/`).
- `uploads.json`: the pictures and videos under `project/assets/` that the system keeps as uploads, each with the record
  its index needs once uploaded.
- With `--check`: `check/`, a picture of every preview as the system's page frames it, and the cover in every theme.

The checks without a browser fail when a theme has fewer colour values than Parchment (a value counts only as a string),
when `tokens.json` holds a `var()` or `color-mix()`, when `bundle.js` is 6 MB or more or holds `</script` or `<!--`, when
`bundle.css` reads a custom property nothing declares, when a preview styles one of the app's classes, when a class the
presentational copies draw is not one `bundle.css` styles (the built bundle is run in a Node context and each copy drawn on
demo values), when one of the demo's streak answers breaks the core's rules on the demo's day (`streakProblems` in
`tokens.mjs`: its weeks, its run, its offer and its restores), when a film is of a scene `SCENES` does not name, or when a
file is over the format's cap. `--check` then opens each preview in Edge and fails on an error, a failed request, an empty
preview or a widget drawn at another size than its cells give it. It fetches React 18.3.1 once from jsDelivr (the previews load it from there in the
artifact too), pinned by SHA-256 and with no redirect, and keeps it in `build/design-system/.cache/`. While the game runs it
opens no browser.

## Where things come from

| What | From |
| --- | --- |
| Colours, every theme | `web/src/styles/tokens.css` and `themes.css`, read by `contrast.ts`'s `themeDeclarations` as the tests read them, each `var()` and `color-mix()` resolved for the theme (`tokens.mjs`); the element inks from `elements.css`, resolved the same way |
| Usage notes, spacing, radii, type styles, shadows | `foundations.json`; every measured value names the rule it was measured from, and the build fails when the CSS says otherwise |
| Fonts | `@fontsource/alegreya-sans`, latin 400, 500, 700, 800, as the app loads them |
| Signs | `web/src/ui/Sign.tsx`, each drawn with `renderToStaticMarkup` |
| Logos | `shell/assets/icon.svg` |
| Footage | `screenshots/promo/*.mp4` (or `$GB_SCREENS_DIR/promo`), from `npm run promo`, copied as `assets/Footage/*.mp4`: the ten films of its five scenes (`board-anastasya-night`, `theme-switch`, `streak-restore`, `achievements-version`, `pulls-7-3`), each also `-portrait`; `SCENES` in `build.mjs` says what each shows, for the README's Footage section and `assets/Footage/README.md`, and the check fails on a film of a scene it does not name |
| Components | `entry.tsx`, built by Vite's library mode (`vite.config.ts`, with the JSX shim of `jsx-shim.mjs`) into one IIFE that assigns `window.GuildBoard` and reads React 18 from the page; the app's stylesheets for the frame, the marks, the widgets, the streak and the sky go into `bundle.css` |
| Previews, component guides, the cover | `previews/<Name>.html` and `previews/<Name>.md` |
| The README | `brand.md`, with the themes, the motion tokens, the footage, the components and the "Not synced" note filled in |

The component list is `COMPONENTS` in `build.mjs`, the presentational copies the class check draws are `COPIES`, and the
eight themes the page shows first are `THEME_ORDER`. To add a component, export it from `entry.tsx`, write its preview and
guide in `previews/`, its props in `index.d.ts`, and add it to `COMPONENTS` (and to `COPIES` if it copies the app's markup).

## Publish it

Publishing is a separate step, in a Claude session with the artifact tools: make the artifact once from the Design System
type (title "Guild Board"), upload each file of `uploads.json` as an asset and put its record (with the blob id) into
`assetGroups` of `project/design-system.json`, send the other files of `project/` with `publish_files`, and send
`project/design-system.json` last. To keep it current, run the producer again and republish the files that changed,
keeping the live index's marker and asset records.

The Design System page shows and compiles eight colour themes, the first eight of `THEME_ORDER`. The others stay in
`tokens.json`, and `bundle.css` declares them whole, so `data-theme` works for every theme wherever the bundle's stylesheet
is loaded.
