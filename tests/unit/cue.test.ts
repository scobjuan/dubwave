import { describe, expect, it } from 'vitest'

import {
  cleanCueText,
  type Cue,
  joinActiveCues,
  sampleLines
} from '@/shared/cue'

describe('cleanCueText', () => {
  it('removes WebVTT tags and decodes basic entities', () => {
    expect(cleanCueText('<v Ana><i>Hello</i> &amp; welcome</v>')).toBe(
      'Hello & welcome'
    )
    expect(
      cleanCueText('&lt;b&gt; is &quot;bold&quot;&#39;s&nbsp;tag&lrm;')
    ).toBe('<b> is "bold"\'s tag')
  })

  it('keeps line breaks and drops empty lines and extra spaces', () => {
    expect(cleanCueText('  first   line \r\n\n<c.yellow>second</c>  ')).toBe(
      'first line\nsecond'
    )
  })

  it('never returns markup that could be parsed as HTML', () => {
    expect(cleanCueText('<img src=x onerror=alert(1)>text')).toBe('text')
  })
})

describe('joinActiveCues', () => {
  it('orders overlapping cues by start time and skips empty ones', () => {
    const cues: Cue[] = [
      { id: 'b', start: 2, end: 4, text: 'second' },
      { id: 'c', start: 3, end: 4, text: '' },
      { id: 'a', start: 1, end: 4, text: 'first' }
    ]
    expect(joinActiveCues(cues)).toBe('first\nsecond')
    expect(joinActiveCues([])).toBe('')
  })
})

describe('sampleLines', () => {
  it('splits cues into distinct, non-empty lines in order', () => {
    expect(sampleLines(['one\ntwo', ' one ', '', 'three'], 10)).toEqual([
      'one',
      'two',
      'three'
    ])
  })

  it('stops at the limit', () => {
    expect(sampleLines(['a\nb', 'c', 'd'], 3)).toEqual(['a', 'b', 'c'])
    expect(sampleLines([], 3)).toEqual([])
  })
})
