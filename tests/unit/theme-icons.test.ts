import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

import { FIREFOX_THEME_ICONS } from '../../wxt.config'

const PUBLIC = resolve(import.meta.dirname, '../../public')

/** Width and height from the IHDR chunk of a PNG file. */
const pngSize = (path: string): [number, number] => {
  const data = readFileSync(resolve(PUBLIC, path))
  return [data.readUInt32BE(16), data.readUInt32BE(20)]
}

describe('Firefox theme icons', () => {
  it('declares a light and a dark icon of the right size for every icon size', () => {
    expect(FIREFOX_THEME_ICONS.map((icon) => icon.size)).toEqual([
      16, 32, 48, 96, 128
    ])
    for (const { size, light, dark } of FIREFOX_THEME_ICONS) {
      expect(pngSize(light)).toEqual([size, size])
      expect(pngSize(dark)).toEqual([size, size])
      expect(readFileSync(resolve(PUBLIC, light))).not.toEqual(
        readFileSync(resolve(PUBLIC, dark))
      )
    }
  })

  it('uses the dark icon, the default one, for light toolbars', () => {
    for (const { size, dark } of FIREFOX_THEME_ICONS)
      expect(dark).toBe(`icon/${String(size)}.png`)
  })
})
