/**
 * The design system's component bundle (tools/design-system/build.mjs runs it with Vite's library mode): entry.tsx built as
 * one classic script, an IIFE that assigns `window.GuildBoard`, and the stylesheets it imports as one bundle.css.
 *
 * React is not in it. The Design System's previews load React 18 from jsDelivr as `window.React` and `window.ReactDOM`, so
 * `react` and `react-dom` are read from those globals, and the JSX runtime the app's components compile to is a small shim
 * over `React.createElement` (jsx-shim.mjs; React 18 has no `react/jsx-runtime` global). The components use nothing React 18
 * lacks.
 *
 * This file imports nothing at run time but Node's own `node:url` and its neighbour jsx-shim.mjs (the rest are types), so Vite
 * can load it from outside the web folder, where no node_modules lies. build.mjs passes the folder to write into.
 */
import { fileURLToPath } from 'node:url'
import type { Plugin, UserConfig } from 'vite'
import { JSX_SHIM } from './jsx-shim.mjs'

/** The module id the shim answers to. */
const SHIM = '\0guildboard-jsx-runtime'

/** `react/jsx-runtime`, as the automatic JSX transform imports it, written over `window.React.createElement`. */
function jsxRuntimeShim(): Plugin {
  return {
    name: 'guildboard-jsx-runtime-shim',
    enforce: 'pre',
    resolveId(id) {
      return id === 'react/jsx-runtime' || id === 'react/jsx-dev-runtime' ? SHIM : null
    },
    load(id) {
      return id === SHIM ? JSX_SHIM : null
    },
  }
}

const config: UserConfig = {
  plugins: [jsxRuntimeShim()],
  publicDir: false,
  logLevel: 'warn',
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  oxc: { jsx: { runtime: 'automatic', importSource: 'react' } },
  build: {
    lib: {
      entry: fileURLToPath(new URL('./entry.tsx', import.meta.url)),
      formats: ['iife'],
      name: 'GuildBoard',
      fileName: () => 'bundle.js',
      cssFileName: 'bundle',
    },
    emptyOutDir: false,
    copyPublicDir: false,
    minify: true,
    // The stylesheets stay as the app writes them, comments and all: agents read bundle.css to learn the classes.
    cssMinify: false,
    sourcemap: false,
    rolldownOptions: {
      external: ['react', 'react-dom', 'react-dom/client'],
      output: {
        globals: { react: 'React', 'react-dom': 'ReactDOM', 'react-dom/client': 'ReactDOM' },
      },
    },
  },
}

export default config
