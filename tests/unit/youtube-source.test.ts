import { afterEach, describe, expect, it, vi } from 'vitest'

import { NO_CONTEXT, type SubtitleUpdate } from '@/adapters/source'
import { PAGE_TAG } from '@/adapters/youtube/protocol'
import {
  HIDE_CAPTIONS,
  youtubeAdapter,
  YoutubeSource
} from '@/adapters/youtube/source'

const body = JSON.stringify({
  events: [
    { tStartMs: 1000, dDurationMs: 2000, segs: [{ utf8: 'Hello' }] },
    { tStartMs: 4000, dDurationMs: 2000, segs: [{ utf8: 'Again' }] },
    { tStartMs: 7000, dDurationMs: 2000, segs: [{ utf8: 'Hello' }] }
  ]
})

function setup() {
  document.body.innerHTML =
    '<div id="movie_player"><video></video></div><video id="other"></video>'
  const video = document.querySelector('video')
  if (!video) throw new Error('fixture without a video')
  let time = 0
  Object.defineProperty(video, 'currentTime', { get: () => time })
  const updates: SubtitleUpdate[] = []
  const source = new YoutubeSource(video, (update) => updates.push(update))
  const posted: unknown[] = []
  vi.spyOn(window, 'postMessage').mockImplementation((data: unknown) => {
    posted.push(data)
  })
  const send = (
    data: unknown,
    options: { source?: unknown; origin?: string } = {}
  ): void => {
    const event = new Event('message')
    Object.defineProperties(event, {
      data: { value: data },
      source: { value: 'source' in options ? options.source : window },
      origin: { value: options.origin ?? window.location.origin }
    })
    window.dispatchEvent(event)
  }
  const at = (seconds: number, type = 'timeupdate') => {
    time = seconds
    video.dispatchEvent(new Event(type))
  }
  const captions = (
    videoId = 'abc',
    lang = 'en',
    payload = body,
    spoken: string | null = null
  ) => {
    send({
      tag: PAGE_TAG,
      kind: 'captions',
      videoId,
      lang,
      spoken,
      body: payload
    })
  }
  const videoChange = (videoId: string | null) => {
    send({ tag: PAGE_TAG, kind: 'video', videoId })
  }
  return { video, source, updates, posted, send, at, captions, videoChange }
}

const hidden = () =>
  [...document.querySelectorAll('style')].some(
    (style) => style.textContent === HIDE_CAPTIONS
  )

describe('youtubeAdapter', () => {
  it('serves videos inside the YouTube player on YouTube pages', () => {
    document.body.innerHTML =
      '<div id="movie_player"><video></video></div><video id="other"></video>'
    const [inside, outside] = [...document.querySelectorAll('video')]
    const youtube = new URL('https://www.youtube.com/watch?v=abc')
    expect(inside && youtubeAdapter.matches(inside, youtube)).toBe(true)
    expect(outside && youtubeAdapter.matches(outside, youtube)).toBe(false)
    expect(
      inside && youtubeAdapter.matches(inside, new URL('https://example.com/'))
    ).toBe(false)
    expect(
      inside && youtubeAdapter.create(inside, vi.fn(), NO_CONTEXT)
    ).toBeInstanceOf(YoutubeSource)
  })
})

describe('YoutubeSource', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    document.head.innerHTML = ''
    document.documentElement.querySelectorAll('style').forEach((style) => {
      style.remove()
    })
  })

  it('asks for the captions, hides the player rendering and gives it back on stop', () => {
    const { source, posted, updates } = setup()
    source.start()
    expect(posted).toEqual([
      { tag: 'dubwave-youtube-extension', kind: 'enable' }
    ])
    expect(hidden()).toBe(true)
    expect(updates.at(-1)).toEqual({
      text: '',
      cues: [],
      lang: null,
      track: null
    })
    source.stop()
    expect(posted.at(-1)).toEqual({
      tag: 'dubwave-youtube-extension',
      kind: 'disable'
    })
    expect(hidden()).toBe(false)
  })

  it('turns the player timed text into lines that follow the video time', () => {
    const { source, updates, captions, at, videoChange } = setup()
    source.start()
    expect(source.available).toBe(false)
    videoChange('abc')
    captions()
    expect(source.available).toBe(true)
    const track = updates.at(-1)?.track
    expect(track).not.toBeNull()
    expect(updates.at(-1)?.lang).toBe('en')

    at(1.5)
    expect(updates.at(-1)?.text).toBe('Hello')
    const count = updates.length
    at(2, 'seeked')
    expect(updates).toHaveLength(count)
    at(3.5)
    expect(updates.at(-1)?.text).toBe('')
    expect(updates.at(-1)?.track).toBe(track)

    expect(source.upcoming(2, 7.5).map((cue) => cue.text)).toEqual([
      'Hello',
      'Again',
      'Hello'
    ])
    expect(source.upcoming(3.5, 4).map((cue) => cue.text)).toEqual([])
    expect(source.sample(5)).toEqual(['Hello', 'Again'])
  })

  it('starts over when the player moves to another video', () => {
    const { source, updates, captions, videoChange } = setup()
    source.start()
    captions('abc')
    videoChange('abc')
    const count = updates.length
    videoChange('abc')
    expect(updates).toHaveLength(count)
    // Late captions of the previous video are dropped.
    videoChange('next')
    expect(updates.at(-1)?.track).toBeNull()
    captions('abc')
    expect(source.available).toBe(false)
    captions('next', 'es')
    expect(updates.at(-1)?.lang).toBe('es')
    videoChange(null)
    expect(source.available).toBe(false)
    expect(source.sample(3)).toEqual([])
    expect(source.upcoming(0, 10)).toEqual([])
  })

  it('drops the lines as soon as the player empties the video, and takes them back', () => {
    const { source, updates, captions, at, video } = setup()
    source.start()
    captions()
    at(1.5)
    const track = updates.at(-1)?.track
    const count = updates.length
    // The page script resends what it keeps: the same payload is the same track.
    captions()
    expect(updates).toHaveLength(count)
    video.dispatchEvent(new Event('emptied'))
    expect(updates.at(-1)).toEqual(
      expect.objectContaining({ text: '', track: null })
    )
    video.dispatchEvent(new Event('emptied'))
    expect(updates).toHaveLength(count + 1)
    captions()
    expect(updates.at(-1)?.track).not.toBe(track)
    expect(updates.at(-1)?.text).toBe('Hello')
  })

  it('a video message without a track change emits nothing', () => {
    const { source, updates, videoChange } = setup()
    source.start()
    const count = updates.length
    videoChange('abc')
    expect(updates).toHaveLength(count)
  })

  it('knows captions picked over the spoken language, once the player says it', () => {
    const { source, updates, captions } = setup()
    source.start()
    expect(source.picked).toBe(false)
    captions('abc', 'es-419')
    expect(source.picked).toBe(false)
    const count = updates.length
    captions('abc', 'es-419', body, 'en')
    expect(source.picked).toBe(true)
    expect(updates).toHaveLength(count + 1)
    // Sent again without the language: what is known stays.
    captions('abc', 'es-419')
    expect(source.picked).toBe(true)
    captions('abc', 'es-419', body, 'es')
    expect(source.picked).toBe(false)
    source.stop()
  })

  it('ignores forged, foreign and broken messages', () => {
    const { source, updates, send, captions } = setup()
    source.start()
    const count = updates.length
    const good = {
      tag: PAGE_TAG,
      kind: 'captions',
      videoId: 'abc',
      lang: 'en',
      spoken: 'en',
      body
    }
    send(good, { source: null })
    send(good, { origin: 'https://evil.example' })
    send({ ...good, extra: 1 })
    captions('abc', 'en', 'not json')
    expect(updates).toHaveLength(count)
    const broken = new Event('message')
    Object.defineProperty(broken, 'source', {
      get: () => {
        throw new Error('broken')
      }
    })
    expect(() => window.dispatchEvent(broken)).not.toThrow()
  })

  it('stops listening once stopped', () => {
    const { source, updates, captions, at } = setup()
    source.start()
    source.stop()
    const count = updates.length
    captions()
    at(1.5)
    expect(updates).toHaveLength(count)
  })
})
