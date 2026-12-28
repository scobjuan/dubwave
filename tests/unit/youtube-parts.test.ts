import { describe, expect, it } from 'vitest'

import {
  coveredPatterns,
  PAGE_SCRIPTS,
  pageScriptsFor
} from '@/adapters/page-scripts'
import { MAX_EVENTS, parseJson3 } from '@/adapters/youtube/json3'
import { isYoutubeUrl, youtubePatterns } from '@/adapters/youtube/pages'
import {
  EXTENSION_TAG,
  MAX_BODY,
  PAGE_TAG,
  parseExtensionMessage,
  parsePageMessage
} from '@/adapters/youtube/protocol'

const payload = (events: unknown[]): string => JSON.stringify({ events })

describe('YouTube pages', () => {
  it('lists the YouTube patterns, plus the fixture pages in e2e builds', () => {
    expect(youtubePatterns(false)).toEqual([
      '*://www.youtube.com/*',
      '*://m.youtube.com/*',
      '*://www.youtube-nocookie.com/*'
    ])
    expect(youtubePatterns(true)).toContain('http://127.0.0.1/youtube/*')
  })

  it('recognizes YouTube pages and, in e2e builds, the fixture pages', () => {
    const url = (href: string) => new URL(href)
    expect(isYoutubeUrl(url('https://www.youtube.com/watch?v=a'), false)).toBe(
      true
    )
    expect(
      isYoutubeUrl(url('https://www.youtube-nocookie.com/embed/a'), false)
    ).toBe(true)
    expect(isYoutubeUrl(url('https://youtube.example.com/'), false)).toBe(false)
    expect(isYoutubeUrl(url('file:///www.youtube.com/'), false)).toBe(false)
    const fixture = url('http://127.0.0.1:4310/youtube/watch.html')
    expect(isYoutubeUrl(fixture, false)).toBe(false)
    expect(isYoutubeUrl(fixture, true)).toBe(true)
    expect(isYoutubeUrl(url('http://127.0.0.1:4310/index.html'), true)).toBe(
      false
    )
    expect(isYoutubeUrl(url('https://www.youtube.com/'))).toBe(true)
  })
})

describe('parseJson3', () => {
  it('reads the lines of a json3 payload in order', () => {
    const body = payload([
      { tStartMs: 0, dDurationMs: 9000, id: 1, wpWinPosId: 1 },
      {
        tStartMs: 3500,
        dDurationMs: 2000,
        segs: [{ utf8: 'Second' }]
      },
      {
        tStartMs: 500,
        dDurationMs: 2500,
        segs: [{ utf8: 'First ' }, { utf8: '<b>line</b>', tOffsetMs: 300 }]
      }
    ])
    expect(parseJson3(body, 'en')).toEqual([
      { id: 'yt-500-1', start: 0.5, end: 3, text: 'First line', lang: 'en' },
      { id: 'yt-3500-0', start: 3.5, end: 5.5, text: 'Second', lang: 'en' }
    ])
  })

  it('skips appended breaks, empty and malformed events', () => {
    const body = payload([
      null,
      'text',
      { tStartMs: 0, dDurationMs: 1000, aAppend: 1, segs: [{ utf8: 'x' }] },
      { tStartMs: 0, dDurationMs: 1000, segs: [{ utf8: ' \n ' }] },
      { tStartMs: -1, dDurationMs: 1000, segs: [{ utf8: 'negative' }] },
      { tStartMs: 0, dDurationMs: Infinity, segs: [{ utf8: 'endless' }] },
      { tStartMs: 0, dDurationMs: 1000, segs: 'not a list' },
      {
        tStartMs: 0,
        dDurationMs: 1000,
        segs: [null, { utf8: 5 }, { utf8: 'ok' }]
      }
    ])
    expect(parseJson3(body, 'en')?.map((cue) => cue.text)).toEqual(['ok'])
  })

  it('ends a line where the next one starts (automatic captions overlap)', () => {
    const body = payload([
      { tStartMs: 0, dDurationMs: 4000, segs: [{ utf8: 'one' }] },
      { tStartMs: 2000, dDurationMs: 4000, segs: [{ utf8: 'two' }] },
      { tStartMs: 2000, dDurationMs: 1000, segs: [{ utf8: 'same start' }] }
    ])
    const cues = parseJson3(body, 'en') ?? []
    expect(cues.map((cue) => [cue.text, cue.end])).toEqual([
      ['one', 2],
      ['two', 6],
      ['same start', 3]
    ])
  })

  it('rejects bodies that are not json3 and caps the events read', () => {
    expect(parseJson3('<html>', 'en')).toBeNull()
    expect(parseJson3('[]', 'en')).toBeNull()
    expect(parseJson3('{"events": {}}', 'en')).toBeNull()
    expect(parseJson3('{"events": []}', 'en')).toEqual([])
    const many = Array.from({ length: MAX_EVENTS + 5 }, (_, index) => ({
      tStartMs: index,
      dDurationMs: 1,
      segs: [{ utf8: 'x' }]
    }))
    expect(parseJson3(payload(many), 'en')).toHaveLength(MAX_EVENTS)
  })
})

describe('YouTube messages', () => {
  const captions = {
    tag: PAGE_TAG,
    kind: 'captions',
    spoken: 'en',
    videoId: 'dQw4w9WgXcQ',
    lang: 'es-419',
    body: '{}'
  }

  it('accepts valid page messages', () => {
    expect(parsePageMessage(captions)).toEqual(captions)
    const unsure = { ...captions, spoken: null }
    expect(parsePageMessage(unsure)).toEqual(unsure)
    const video = { tag: PAGE_TAG, kind: 'video', videoId: 'abc' }
    expect(parsePageMessage(video)).toEqual(video)
    expect(parsePageMessage({ ...video, videoId: null })).toEqual({
      ...video,
      videoId: null
    })
  })

  it('rejects anything else from the page', () => {
    const bad = [
      null,
      [],
      'text',
      { ...captions, tag: 'other' },
      { ...captions, kind: 'other' },
      { ...captions, extra: 1 },
      { tag: PAGE_TAG, kind: 'captions', videoId: 'abc', lang: 'en' },
      { ...captions, videoId: 'bad id!' },
      { ...captions, lang: 'english language' },
      { ...captions, spoken: 'the spoken one' },
      { ...captions, spoken: 5 },
      { ...captions, body: 5 },
      { ...captions, body: 'x'.repeat(MAX_BODY + 1) },
      { tag: PAGE_TAG, kind: 'video', videoId: 5 },
      { tag: PAGE_TAG, kind: 'video', videoId: 'abc', extra: 1 }
    ]
    for (const data of bad) expect(parsePageMessage(data)).toBeNull()
  })

  it('accepts only enable and disable from the extension', () => {
    expect(
      parseExtensionMessage({ tag: EXTENSION_TAG, kind: 'enable' })
    ).toEqual({
      tag: EXTENSION_TAG,
      kind: 'enable'
    })
    expect(
      parseExtensionMessage({ tag: EXTENSION_TAG, kind: 'disable' })?.kind
    ).toBe('disable')
    expect(
      parseExtensionMessage({ tag: EXTENSION_TAG, kind: 'other' })
    ).toBeNull()
    expect(
      parseExtensionMessage({ tag: EXTENSION_TAG, kind: 'enable', x: 1 })
    ).toBeNull()
    expect(parseExtensionMessage({ tag: PAGE_TAG, kind: 'enable' })).toBeNull()
    expect(parseExtensionMessage(null)).toBeNull()
  })
})

describe('page scripts', () => {
  const patterns = ['*://www.youtube.com/*', '*://m.youtube.com/*']

  it('registers everywhere the user granted all sites', () => {
    expect(coveredPatterns(patterns, ['<all_urls>'])).toEqual(patterns)
  })

  it('keeps the patterns of granted hosts, narrowed to the granted scheme', () => {
    expect(coveredPatterns(patterns, ['*://www.youtube.com/*'])).toEqual([
      '*://www.youtube.com/*'
    ])
    expect(coveredPatterns(patterns, ['https://www.youtube.com/*'])).toEqual([
      'https://www.youtube.com/*'
    ])
    expect(coveredPatterns(patterns, ['*://*.youtube.com/*'])).toEqual(patterns)
    expect(coveredPatterns(patterns, ['*://*/*'])).toEqual(patterns)
    expect(
      coveredPatterns(['http://127.0.0.1/youtube/*'], ['http://127.0.0.1/*'])
    ).toEqual(['http://127.0.0.1/youtube/*'])
  })

  it('leaves out hosts and schemes that are not granted', () => {
    expect(coveredPatterns(patterns, ['*://videos.example.com/*'])).toEqual([])
    expect(
      coveredPatterns(
        ['https://www.youtube.com/*'],
        ['http://www.youtube.com/*']
      )
    ).toEqual([])
    expect(coveredPatterns(['bad'], ['*://*/*'])).toEqual([])
    expect(coveredPatterns(patterns, ['bad'])).toEqual([])
  })

  it('names the page scripts that serve an address', () => {
    expect(pageScriptsFor('https://www.youtube.com/watch?v=a')).toEqual([
      PAGE_SCRIPTS[0]?.file
    ])
    expect(pageScriptsFor('https://example.com/')).toEqual([])
    expect(pageScriptsFor('not a url')).toEqual([])
    expect(pageScriptsFor(undefined)).toEqual([])
  })
})
