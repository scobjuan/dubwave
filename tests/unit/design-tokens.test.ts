import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

import { blend, contrastRatio, parseColor } from './support/contrast'

const css = readFileSync(
  resolve(__dirname, '../../src/shared/design/tokens.css'),
  'utf8'
)

type Scheme = 'light' | 'dark'
type Tokens = Record<string, string>

/**
 * Reads the `--dw-*` declarations of one block of tokens.css.
 * @param block - css text
 * @returns raw values by name
 */
function declarations(block: string): Tokens {
  const tokens: Tokens = {}
  for (const [, name, value] of block.matchAll(/(--dw-[\w-]+):\s*([^;]+);/g)) {
    if (name && value) tokens[name] = value.replace(/\s+/g, ' ').trim()
  }
  return tokens
}

const [baseBlock = '', rest = ''] = css.split('@media (prefers-contrast: more)')
const contrastBlock = rest.split('@media (prefers-reduced-motion')[0] ?? ''
const base = declarations(baseBlock)
const highContrast = { ...base, ...declarations(contrastBlock) }

/**
 * Resolves a token for a color scheme, following `var()` and `light-dark()`.
 * @param tokens - raw values
 * @param name - token name
 * @param scheme - light or dark
 * @returns a plain color
 */
function resolveToken(tokens: Tokens, name: string, scheme: Scheme): string {
  const value = tokens[name]
  if (value === undefined) throw new Error(`Missing token ${name}`)
  const reference = /^var\((--dw-[\w-]+)\)$/.exec(value)
  if (reference?.[1]) return resolveToken(tokens, reference[1], scheme)
  const pair = /^light-dark\((.+), ((?:#|rgb).+)\)$/.exec(value)
  if (pair?.[1] && pair[2]) return scheme === 'light' ? pair[1] : pair[2]
  return value
}

const themes: [string, Tokens, Scheme][] = [
  ['dark', base, 'dark'],
  ['light', base, 'light'],
  ['dark high contrast', highContrast, 'dark'],
  ['light high contrast', highContrast, 'light']
]

const textPairs: [string, string][] = [
  ['--dw-color-text', '--dw-color-bg'],
  ['--dw-color-text', '--dw-color-surface'],
  ['--dw-color-text', '--dw-color-surface-raised'],
  ['--dw-color-text-muted', '--dw-color-bg'],
  ['--dw-color-text-muted', '--dw-color-surface'],
  ['--dw-color-text-muted', '--dw-color-surface-raised'],
  ['--dw-color-accent-text', '--dw-color-bg'],
  ['--dw-color-accent-text', '--dw-color-surface'],
  ['--dw-color-on-accent', '--dw-color-accent'],
  ['--dw-color-warning', '--dw-color-surface'],
  ['--dw-color-danger', '--dw-color-surface']
]

const componentPairs: [string, string][] = [
  ['--dw-color-control-border', '--dw-color-bg'],
  ['--dw-color-control-border', '--dw-color-surface'],
  ['--dw-color-focus', '--dw-color-bg'],
  ['--dw-color-focus', '--dw-color-surface'],
  ['--dw-color-accent', '--dw-color-surface'],
  ['--dw-color-mark-dub', '--dw-color-mark-tile'],
  ['--dw-color-mark-original', '--dw-color-mark-tile']
]

describe('design tokens', () => {
  it.each(themes)(
    'meet AA text contrast in the %s theme',
    (_, tokens, scheme) => {
      for (const [fg, bg] of textPairs) {
        const ratio = contrastRatio(
          parseColor(resolveToken(tokens, fg, scheme)),
          parseColor(resolveToken(tokens, bg, scheme))
        )
        expect(ratio, `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5)
      }
    }
  )

  it.each(themes)(
    'meet the 3:1 component contrast in the %s theme',
    (_, tokens, scheme) => {
      for (const [fg, bg] of componentPairs) {
        const ratio = contrastRatio(
          parseColor(resolveToken(tokens, fg, scheme)),
          parseColor(resolveToken(tokens, bg, scheme))
        )
        expect(ratio, `${fg} on ${bg}`).toBeGreaterThanOrEqual(3)
      }
    }
  )

  it.each(themes)(
    'keep accent text readable on the soft accent in the %s theme',
    (_, tokens, scheme) => {
      const surface = parseColor(
        resolveToken(tokens, '--dw-color-surface', scheme)
      )
      const soft = blend(
        parseColor(resolveToken(tokens, '--dw-color-accent-soft', scheme)),
        surface
      )
      const ratio = contrastRatio(
        parseColor(resolveToken(tokens, '--dw-color-accent-text', scheme)),
        soft
      )
      expect(ratio).toBeGreaterThanOrEqual(4.5)
    }
  )

  it.each([
    ['default', base],
    ['high contrast', highContrast]
  ])('keep %s subtitles readable over a white video frame', (_, tokens) => {
    const box = blend(
      parseColor(resolveToken(tokens, '--dw-overlay-bg', 'dark')),
      parseColor('#fff')
    )
    for (const text of ['--dw-overlay-text', '--dw-overlay-text-original']) {
      const ratio = contrastRatio(
        parseColor(resolveToken(tokens, text, 'dark')),
        box
      )
      expect(ratio, text).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('defines every high-contrast override in the base theme', () => {
    for (const name of Object.keys(declarations(contrastBlock))) {
      expect(base, name).toHaveProperty(name)
    }
  })
})
