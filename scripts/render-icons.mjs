// Renders the extension icons in public/icon/ from the SVG sources in docs/design/icon/
// (ADR 0023). The 16 px icon has its own source, tuned for the pixel grid.
// Run with `pnpm icons` after changing a source, and commit the PNG files.
import { readFileSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'

import { chromium } from '@playwright/test'

const SOURCES = 'docs/design/icon'
const OUTPUT = 'public/icon'
const ICONS = [
  { size: 16, source: 'dubwave-16.svg' },
  { size: 32, source: 'dubwave.svg' },
  { size: 48, source: 'dubwave.svg' },
  { size: 96, source: 'dubwave.svg' },
  { size: 128, source: 'dubwave.svg' }
]

await mkdir(OUTPUT, { recursive: true })
const browser = await chromium.launch()
try {
  for (const { size, source } of ICONS) {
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
      path: `${OUTPUT}/${size}.png`,
      omitBackground: true
    })
    await page.close()
    console.log(`${OUTPUT}/${size}.png`)
  }
} finally {
  await browser.close()
}
