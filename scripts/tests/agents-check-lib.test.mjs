import { describe, expect, it } from 'vitest'

import {
  checkCappedFile,
  checkFrontmatter,
  findAttribution,
  findEmojis,
  findLocaleMismatches,
  FORBIDDEN_TOKEN_HASHES,
  sha256,
  stripCommitComments
} from '../lib/agents-check-lib.mjs'

describe('findEmojis', () => {
  it('accepts plain text and legal symbols', () => {
    expect(findEmojis('Copyright © 2026 Dubwave™')).toEqual([])
  })

  it('reports emojis with line numbers and code points', () => {
    expect(findEmojis('ok\nship it \u{1F680}')).toEqual([
      'line 2: emoji U+1F680'
    ])
  })
})

describe('findAttribution', () => {
  const custom = new Set([sha256('acmebot')])

  it('reports forbidden tool names by hash, case insensitive', () => {
    expect(findAttribution('Built by AcmeBot.md', custom)).toEqual([
      'line 1: tool or vendor name'
    ])
  })

  it('does not report names that only contain a forbidden token as a substring', () => {
    expect(findAttribution('acmebotanical garden', custom)).toEqual([])
  })

  it('reports attribution trailers and footers', () => {
    const trailer = ['Co', 'Authored', 'By: Someone'].join('-')
    const footer = ['Generated', 'with', 'something'].join(' ')
    expect(findAttribution(`${trailer}\n${footer}`, custom)).toHaveLength(2)
  })

  it('ships a non-empty list of sha256 digests', () => {
    expect(FORBIDDEN_TOKEN_HASHES.size).toBeGreaterThan(0)
    for (const hash of FORBIDDEN_TOKEN_HASHES)
      expect(hash).toMatch(/^[0-9a-f]{64}$/)
  })
})

describe('checkCappedFile', () => {
  const file = [
    '# Memory',
    '## State (max 2)',
    '- a',
    '- b',
    '',
    '## Log',
    '- x'
  ].join('\n')

  it('accepts a file within caps', () => {
    expect(
      checkCappedFile(file, { maxLines: 10, required: ['State', 'Log'] })
    ).toEqual([])
  })

  it('reports section caps, total caps and missing sections', () => {
    const over = file.replace('- b', '- b\n- c')
    expect(
      checkCappedFile(over, { maxLines: 3, required: ['Missing'] })
    ).toEqual([
      '8 lines (max 3)',
      'missing section "## Missing"',
      'section "State" has 3 lines (max 2)'
    ])
  })
})

describe('findLocaleMismatches', () => {
  const en = { a: { message: 'A' }, b: { message: 'B' } }

  it('accepts catalogs with the same keys', () => {
    expect(
      findLocaleMismatches(en, { a: { message: 'x' }, b: { message: 'y' } })
    ).toEqual([])
  })

  it('reports missing, empty and unknown keys', () => {
    expect(
      findLocaleMismatches(en, { a: { message: ' ' }, c: { message: 'z' } })
    ).toEqual([
      'empty message for key "a"',
      'missing key "b"',
      'unknown key "c" (not in English)'
    ])
  })
})

describe('checkFrontmatter', () => {
  it('accepts a complete frontmatter', () => {
    expect(
      checkFrontmatter('---\ntitle: A\nwhen: B\n---\nbody', ['title', 'when'])
    ).toEqual([])
  })

  it('reports missing blocks and keys', () => {
    expect(checkFrontmatter('body', ['title'])).toEqual([
      'missing frontmatter block'
    ])
    expect(checkFrontmatter('---\ntitle: A\n---\n', ['title', 'when'])).toEqual(
      ['missing frontmatter key "when"']
    )
  })
})

describe('stripCommitComments', () => {
  it('drops comment lines and the verbose diff below the scissors line', () => {
    const message = [
      'feat: add x',
      '# Please enter the commit message',
      '# ------------------------ >8 ------------------------',
      'diff --git a/x b/x'
    ].join('\n')
    expect(stripCommitComments(message)).toBe('feat: add x')
  })
})
