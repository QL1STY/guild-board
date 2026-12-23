/** The squares of a QR code, true where one is dark, with no quiet zone around them: whoever draws them leaves it. */

import qrcode from 'qrcode-generator'

/** What a QR code writes densest among what Guild Board's codes hold: a map's result fits 29 by 29 squares only this way. */
const ALPHANUMERIC = /^[0-9A-Z $%*+\-./:]*$/

export function makeCode(text: string): boolean[][] {
  const code = qrcode(0, 'M')
  code.addData(text, ALPHANUMERIC.test(text) ? 'Alphanumeric' : 'Byte')
  code.make()
  const size = code.getModuleCount()
  return Array.from({ length: size }, (_, row) => Array.from({ length: size }, (_, column) => code.isDark(row, column)))
}
