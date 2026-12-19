/**
 * `react/jsx-runtime` for the design system's bundle (vite.config.ts serves it as a virtual module): the automatic JSX
 * transform's calls written over `window.React.createElement`, as React 18, which the Design System's previews load, has no
 * jsx-runtime global. `jsxs` is the call for static children: it hands them to createElement one by one, as JSX itself would,
 * so that React does not take them for a list that wants keys. Tested by tokens.test.mjs.
 */
export const JSX_SHIM = `const React = window.React
export const Fragment = React.Fragment
export function jsx(type, props, key) {
  return React.createElement(type, key === undefined ? props : Object.assign({}, props, { key: key }))
}
export function jsxs(type, props, key) {
  const rest = Object.assign({}, props)
  const children = rest.children
  delete rest.children
  if (key !== undefined) rest.key = key
  return Array.isArray(children) ? React.createElement(type, rest, ...children) : React.createElement(type, rest, children)
}
export function jsxDEV(type, props, key, isStatic) {
  return isStatic ? jsxs(type, props, key) : jsx(type, props, key)
}
`
