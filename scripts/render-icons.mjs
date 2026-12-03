// Renders the extension icons from the SVG sources in docs/design/icon/ (ADR 0023, ADR 0026):
// public/icon/ holds the dark icon (light toolbars, every browser) and public/icon-light/ the
// light one (dark toolbars, Firefox theme_icons). The 16 px icons have their own sources, tuned
// for the pixel grid. Run with `pnpm icons` after changing a source, and commit the PNG files.
import { readFileSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'

import { chromium } from '@playwright/test'

const SOURCES = 'docs/design/icon'
const SIZES = [16, 32, 48, 96, 128]
const VARIANTS = [
  { output: 'public/icon', source: 'dubwave' },
  { output: 'public/icon-light', source: 'dubwave-light' }
]
const ICONS = VARIANTS.flatMap(({ output, source }) =>
  SIZES.map((size) => ({
    size,
    output,
    source: size === 16 ? `${source}-16.svg` : `${source}.svg`
  }))
)

const browser = await chromium.launch()
try {
  for (const { size, output, source } of ICONS) {
    await mkdir(output, { recursive: true })
    const svg = readFileSync(`${SOURCES}/${source}`, 'utf8').replace(
      /width="\d+" height="\d+"/,
      `width="${size}" height="${size}"`
    )
    const page = await browser.newPage({
      viewport: { width: size, height: size }
    })
    await page.setContent(
      `<style>html,body{margin:0;background:transparent}svg{display:block}</style>${svg}`
    )
    await page.screenshot({
      path: `${output}/${size}.png`,
      omitBackground: true
    })
    await page.close()
    console.log(`${output}/${size}.png`)
  }
} finally {
  await browser.close()
}
