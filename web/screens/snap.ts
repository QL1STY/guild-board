import type { Page } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'

/**
 * Keeps a page of the app as it stands: its own elements and its own styles, in a file the teaser puts on its stage
 * (`{ html, css, width, height }`). So what the film shows of the interface is the interface, sharp at any size, and its parts can
 * be moved one by one. Rules of a size are kept as they apply now; `:root`, `html` and `body` become two wrapping elements.
 * `check` names a folder for a picture of the page itself, which the saved one is compared with.
 */
export async function snap(page: Page, folder: string, name: string, check?: string): Promise<void> {
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  await page.mouse.move(0, 0)
  await page.waitForTimeout(600)
  await page.waitForFunction(() => document.getAnimations().every((one) => one.playState !== 'running' || one.effect?.getComputedTiming().iterations === Infinity))
  const files = await page.evaluate(() => [...document.styleSheets].map((sheet) => sheet.href ?? ''))
  const styles = await Promise.all(files.map(async (href) => (href ? (await page.request.get(href)).text() : '')))
  const kept = await page.evaluate(async (styles) => {
    const outer = (selector: string) => selector.replace(/(^|[\s,>+~(]):root\b/g, '$1.sr').replace(/(^|[\s,>+~(])html\b/g, '$1.sr').replace(/(^|[\s,>+~(])body\b/g, '$1.sb')
    const plain = (selector: string) => selector.replace(/::?(before|after|hover|focus-visible|focus-within|focus|active|placeholder|marker|selection|-webkit-[\w-]+)(\([^)]*\))?/g, '') || '*'
    // A list of selectors, cut at its own commas and not at those within brackets.
    const each = (list: string) => { const all = ['']; let deep = 0; for (const c of list) { if (c === '(' || c === '[') deep += 1; if (c === ')' || c === ']') deep -= 1; if (c === ',' && deep === 0) all.push(''); else all[all.length - 1] += c } return all.map((one) => one.trim()) }
    const matters = (selector: string) => {
      if (/:(hover|active|focus)/.test(selector.replace(/:not\([^)]*\)/g, ''))) return false
      if (/:root|\bhtml\b|\bbody\b|^\[data-theme/.test(selector)) return true
      try { return document.querySelector(plain(selector)) !== null } catch { return true }
    }
    // The styles are read from their files: the browser's own list of rules loses a shorthand that holds a variable.
    const walk = (text: string): string => {
      let out = '', at = 0
      const past = (from: number, ends: string) => { let deep = 0, quote = ''; for (let i = from; i < text.length; i += 1) { const c = text[i]; if (quote) { if (c === '\\') i += 1; else if (c === quote) quote = ''; continue } if (c === '"' || c === "'") quote = c; else if (deep === 0 && ends.includes(c)) return i; else if (c === '{' || c === '(') deep += 1; else if (c === '}' || c === ')') deep -= 1 } return text.length }
      while (at < text.length) {
        const stop = past(at, '{;'), head = text.slice(at, stop).trim()
        if (text[stop] !== '{') { at = stop + 1; continue }
        const end = past(stop + 1, '}'), body = text.slice(stop + 1, end); at = end + 1
        if (head.startsWith('@media')) out += matchMedia(head.slice(6)).matches ? walk(body) : ''
        else if (/^@(container|supports|layer)/.test(head)) { const inner = walk(body); if (inner) out += `${head}{${inner}}\n` }
        else if (!head.startsWith('@')) { const kept = each(head).filter(matters); if (kept.length) out += `${outer(kept.join(', '))}{${body}}\n` }
      }
      return out
    }
    const sources = [...document.styleSheets].map((sheet, i) => styles[i] || (sheet.ownerNode?.textContent ?? ''))
    let css = walk(sources.join('\n').replace(/\/\*[\s\S]*?\*\//g, '')).replace(/([\d.]+)[ds]?vh\b/g, (_, n: string) => `${(Number(n) * innerHeight) / 100}px`).replace(/([\d.]+)vw\b/g, (_, n: string) => `${(Number(n) * innerWidth) / 100}px`)
    const inline = async (url: string) => { const blob = await (await fetch(url)).blob(); return new Promise<string>((yes) => { const read = new FileReader(); read.onload = () => yes(read.result as string); read.readAsDataURL(blob) }) }
    const at = (element: Element) => [...element.attributes].filter((a) => a.name !== 'lang').map((a) => `${a.name}="${a.value.replaceAll('"', '&quot;')}"`)
    const wrap = (element: Element, own: string) => { const all = at(element).filter((a) => !a.startsWith('class=')); return `<div class="${own} ${element.className}" ${all.join(' ')}>` }
    const copy = document.body.cloneNode(true) as HTMLElement
    copy.querySelectorAll('script, noscript, link').forEach((e) => e.remove())
    const [was, now] = [document.body, copy].map((root) => [...root.querySelectorAll('input, select, textarea')] as HTMLInputElement[])
    was.forEach((e, i) => { if (e.tagName === 'SELECT') [...(now[i] as unknown as HTMLSelectElement).options].forEach((o) => o.toggleAttribute('selected', o.value === e.value)); else { now[i].setAttribute('value', e.value); now[i].toggleAttribute('checked', e.checked) } })
    // A picture shown many times is written once: its address becomes a short name, and the film puts the picture back.
    const pictures: Record<string, string> = {}
    // What a script painted is kept as it stands.
    const drawn = [...document.body.querySelectorAll('canvas')]
    ;[...copy.querySelectorAll('canvas')].forEach((e, i) => { const image = document.createElement('img'); for (const a of [...e.attributes]) if (!/^(width|height)$/.test(a.name)) image.setAttribute(a.name, a.value); image.setAttribute('src', drawn[i].toDataURL()); image.style.width = `${drawn[i].clientWidth}px`; image.style.height = `${drawn[i].clientHeight}px`; e.replaceWith(image) })
    for (const e of copy.querySelectorAll('img, image')) { const key = e.tagName === 'IMG' ? 'src' : 'href', url = e.getAttribute(key); if (url && !url.startsWith('data:')) { const id = `@${url.replace(/\W+/g, '-')}@`; pictures[id] ??= await inline(url); e.setAttribute(key, id); e.removeAttribute('loading'); e.removeAttribute('srcset') } }
    for (const [, url] of css.matchAll(/url\("?((?!data:|#)[^")]+)"?\)/g)) { const data = await inline(url).catch(() => null); if (data) css = css.replaceAll(url, data) }
    // The film alone moves things.
    css += '\n*, *::before, *::after { animation: none !important; transition: none !important; }'
    return { html: `${wrap(document.documentElement, 'sr')}${wrap(document.body, 'sb')}${copy.innerHTML}</div></div>`, css, pictures, width: innerWidth, height: innerHeight }
  }, styles)
  // Each picture is a file of its own, which every page that shows it shares.
  const { pictures, ...whole } = kept
  mkdirSync(path.join(folder, 'pictures'), { recursive: true })
  for (const [id, data] of Object.entries(pictures)) {
    const [head, body] = data.split(','), file = `${id.slice(1, -1).replace(/^-|^http-localhost-\d+-|^http-127-0-0-1-\d+-/g, '').replace(/^api-icon-/, '')}.${/svg/.test(head) ? 'svg' : /webp/.test(head) ? 'webp' : 'png'}`
    writeFileSync(path.join(folder, 'pictures', file), Buffer.from(body, 'base64'))
    whole.html = whole.html.replaceAll(id, `${path.basename(folder)}/pictures/${file}`)
  }
  writeFileSync(path.join(folder, `${name}.json`), JSON.stringify(whole))
  if (check !== undefined) { mkdirSync(check, { recursive: true }); await page.screenshot({ path: path.join(check, `${name}.png`) }) }
}
