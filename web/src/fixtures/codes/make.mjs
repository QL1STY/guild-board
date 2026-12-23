/**
 * Draws the pictures that src/scan/decode.test.ts reads, in the installed Microsoft Edge with no window:
 *
 *     node src/fixtures/codes/make.mjs      (from web/)
 *
 * A made-up full screen of 2,560 x 1,440 with a code of 200 px in it, as a PNG and as a JPEG of quality 80, the same tilted by
 * 10 degrees, and one with no code. The unit tests run with no browser and no JPEG reader, so the JPEG is also kept as the
 * pixels it decodes to, in screen-q80.png.
 */
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { chromium } from '@playwright/test'
import qrcode from 'qrcode-generator'

const RESULT = 'GB1:R:MAP1.DPS.TEAM-A/1234567+0:59.3.ABCD'
const PAIR = 'GB1:P:AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh___v38-_r5-Pf29fTz8vHw7-7t7Ovq6ejn5uXk4-Lh4A'

function squares(text, mode) {
  const code = qrcode(0, 'M')
  code.addData(text, mode)
  code.make()
  const size = code.getModuleCount()
  return Array.from({ length: size }, (_, row) => Array.from({ length: size }, (_, column) => code.isDark(row, column)))
}

function draw({ code, degrees }) {
  const canvas = document.createElement('canvas')
  canvas.width = 2560
  canvas.height = 1440
  const g = canvas.getContext('2d')
  // Flat bands, not a gradient: Edge dithers a gradient, which would make each PNG four times as large.
  ;['#28406e', '#3f5b86', '#5a7a9c', '#7496b2', '#8fb3c9', '#6b8a70', '#547048', '#3d5a32'].forEach((colour, band) => {
    g.fillStyle = colour
    g.fillRect(0, band * 180, 2560, 180)
  })
  // Hills, lamps and the bars of an interface, placed by a fixed rule, so that the picture is the same every time.
  for (let i = 0; i < 60; i += 1) {
    g.fillStyle = `hsl(${(i * 47) % 360} 45% ${25 + ((i * 13) % 50)}%)`
    g.beginPath()
    g.arc((i * 431) % 2560, 500 + ((i * 277) % 940), 14 + ((i * 29) % 90), 0, Math.PI * 2)
    g.fill()
  }
  g.fillStyle = 'rgba(10, 14, 24, 0.75)'
  g.fillRect(60, 60, 520, 90)
  g.fillRect(2000, 1280, 500, 100)
  g.fillStyle = '#f4ead2'
  g.font = '42px sans-serif'
  g.fillText('Team result  00:59.3', 90, 120)
  g.fillText('HP 24,310 / 31,002', 2040, 1345)
  if (code !== null) {
    const cell = Math.round(200 / code.length)
    const side = cell * code.length
    g.translate(1900, 420)
    g.rotate((degrees * Math.PI) / 180)
    g.fillStyle = '#ffffff'
    g.fillRect(-side / 2 - 4 * cell, -side / 2 - 4 * cell, side + 8 * cell, side + 8 * cell)
    g.fillStyle = '#000000'
    code.forEach((line, row) => line.forEach((dark, column) => {
      if (dark) g.fillRect(column * cell - side / 2, row * cell - side / 2, cell, cell)
    }))
  }
  return canvas
}

const here = fileURLToPath(new URL('.', import.meta.url))
const browser = await chromium.launch({ channel: 'msedge', headless: true })
const page = await browser.newPage()
await page.addScriptTag({ content: `window.draw = ${draw.toString()}` })

const save = (name, url) => writeFileSync(here + name, Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'))
const picture = (code, degrees, type) =>
  page.evaluate((a) => window.draw(a).toDataURL(a.type, 0.8), { code, degrees, type })

const result = squares(RESULT, 'Alphanumeric')
save('screen.png', await picture(result, 0, 'image/png'))
const jpeg = await picture(result, 0, 'image/jpeg')
save('screen-q80.jpg', jpeg)
save('screen-q80.png', await page.evaluate(async (url) => {
  const image = new Image()
  image.src = url
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = image.width
  canvas.height = image.height
  canvas.getContext('2d').drawImage(image, 0, 0)
  return canvas.toDataURL('image/png')
}, jpeg))
save('tilted.png', await picture(squares(PAIR, 'Byte'), 10, 'image/png'))
save('none.png', await picture(null, 0, 'image/png'))
await browser.close()
