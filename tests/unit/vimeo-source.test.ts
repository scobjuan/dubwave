import { afterEach, describe, expect, it, vi } from 'vitest'

import { loadDetachedTrack } from '@/adapters/caption-files'
import { NO_CONTEXT, type SubtitleUpdate } from '@/adapters/source'
import { type TrackChoice, trackOrder } from '@/adapters/track-order'
import { FIXTURE_PATH, isVimeoUrl } from '@/adapters/vimeo/pages'
import {
  HIDE_CAPTIONS,
  vimeoAdapter,
  VimeoSource
} from '@/adapters/vimeo/source'
import type { Cue } from '@/shared/cue'

import { FakeTrack, FakeTrackList } from './support/media'

const choice = (
  lang: string,
  isDefault = false,
  chosen = false
): TrackChoice & { name: string } => ({ name: lang, lang, isDefault, chosen })

describe('trackOrder', () => {
  it('puts the track the viewer turned on first', () => {
    const tracks = [choice('de', true), choice('fr', false, true), choice('en')]
    expect(trackOrder(tracks, 'es')[0]?.name).toBe('fr')
  })

  it('prefers a language Dubwave translates that is not the target', () => {
    const tracks = [
      choice('de', true),
      choice('es'),
      choice('en'),
      choice('fr')
    ]
    expect(trackOrder(tracks, 'es').map((track) => track.name)).toEqual([
      'en',
      'de',
      'es',
      'fr'
    ])
    expect(trackOrder(tracks, 'en')[0]?.name).toBe('es')
    expect(
      trackOrder([choice('en-US'), choice('es', true)], null)[0]?.name
    ).toBe('es')
    expect(trackOrder([choice('en-US'), choice('es')], 'es')[0]?.name).toBe(
      'en-US'
    )
  })

  it('falls back to the default track, then to the player order', () => {
    expect(
      trackOrder([choice('de'), choice('fr', true)], 'es').map((t) => t.name)
    ).toEqual(['fr', 'de'])
    expect(
      trackOrder([choice('de'), choice('fr')], 'es').map((t) => t.name)
    ).toEqual(['de', 'fr'])
    expect(trackOrder([], 'es')).toEqual([])
  })
})

describe('isVimeoUrl', () => {
  it('accepts Vimeo pages and embeds, and fixture pages only in the e2e build', () => {
    expect(isVimeoUrl(new URL('https://vimeo.com/76979871'))).toBe(true)
    expect(isVimeoUrl(new URL('https://www.vimeo.com/1'))).toBe(true)
    expect(isVimeoUrl(new URL('https://player.vimeo.com/video/1'))).toBe(true)
    expect(isVimeoUrl(new URL('https://vimeo.example.com/'))).toBe(false)
    expect(isVimeoUrl(new URL('ftp://vimeo.com/'))).toBe(false)
    const fixture = new URL(`http://127.0.0.1:4310${FIXTURE_PATH}player.html`)
    expect(isVimeoUrl(fixture)).toBe(false)
    expect(isVimeoUrl(fixture, true)).toBe(true)
    expect(isVimeoUrl(new URL('http://127.0.0.1:4310/index.html'), true)).toBe(
      false
    )
  })
})

/** A player track element: happy-dom has no media tracks, so `track` is a fake. */
const addTrack = (
  video: HTMLVideoElement,
  lang: string,
  options: { isDefault?: boolean; mode?: TextTrackMode; kind?: string } = {}
): FakeTrack => {
  const element = document.createElement('track')
  element.kind = options.kind ?? 'subtitles'
  element.srclang = lang
  element.src = `https://captions.example/${lang}.vtt`
  element.default = options.isDefault ?? false
  const track = new FakeTrack(element.kind, lang, options.mode)
  Object.defineProperty(element, 'track', { value: track })
  video.append(element)
  return track
}

const line = (text: string, start: number, end = start + 2): Cue => ({
  id: `${text}-${String(start)}`,
  start,
  end,
  text
})

/** A loader that answers when the test says so. */
const controlledLoader = () => {
  const calls: {
    src: string
    lang: string
    done: (c: Cue[] | null) => void
  }[] = []
  const load = vi.fn(
    (
      _doc: Document,
      src: string,
      lang: string,
      done: (c: Cue[] | null) => void
    ) => {
      calls.push({ src, lang, done })
    }
  )
  return { load, calls }
}

const setup = (target: string | null = 'es') => {
  document.body.innerHTML =
    '<div class="vp-video-wrapper"><div class="vp-video"><video></video></div></div><div class="vp-captions">x</div>'
  const video = document.querySelector('video')!
  const list = new FakeTrackList()
  Object.defineProperty(video, 'textTracks', { value: list })
  let now = 0
  Object.defineProperty(video, 'currentTime', { get: () => now })
  const updates: SubtitleUpdate[] = []
  const loader = controlledLoader()
  const source = new VimeoSource(
    video,
    (update) => updates.push(update),
    { target: () => target },
    loader.load
  )
  return {
    video,
    list,
    source,
    updates,
    loader,
    at: (time: number) => {
      now = time
      video.dispatchEvent(new Event('timeupdate'))
    }
  }
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('VimeoSource', () => {
  afterEach(() => {
    document.body.innerHTML = ''
    document.head.innerHTML = ''
    for (const style of document.querySelectorAll('style')) style.remove()
  })

  it('reads the best track through the loader and follows the video time', () => {
    const { video, source, updates, loader, at } = setup('es')
    expect(source.available).toBe(false)
    addTrack(video, 'de', { isDefault: true })
    addTrack(video, 'es')
    addTrack(video, 'en')
    addTrack(video, 'xx', { kind: 'chapters' })
    expect(source.available).toBe(true)
    source.start()
    expect(loader.calls.map((call) => [call.src, call.lang])).toEqual([
      ['https://captions.example/en.vtt', 'en']
    ])
    const style = [...document.querySelectorAll('style')].find(
      (item) => item.textContent === HIDE_CAPTIONS
    )
    expect(style).toBeDefined()
    loader.calls[0]?.done([line('Hello', 1), line('World', 4)])
    expect(updates.at(-1)).toMatchObject({ text: '', lang: 'en' })
    const track = updates.at(-1)?.track
    at(1.5)
    expect(updates.at(-1)).toMatchObject({ text: 'Hello', track })
    const count = updates.length
    at(1.6)
    expect(updates).toHaveLength(count)
    expect(source.sample(5)).toEqual(['Hello', 'World'])
    expect(source.upcoming(2, 10).map((cue) => cue.text)).toEqual([
      'Hello',
      'World'
    ])
    // A choice that keeps the same file does not load it again.
    video.textTracks.dispatchEvent(new Event('change'))
    expect(loader.calls).toHaveLength(1)
    source.stop()
    expect(document.querySelector('style')).toBeNull()
    at(4.5)
    expect(updates).toHaveLength(count)
  })

  it('follows the track the viewer turns on in the player', () => {
    const { video, list, source, loader } = setup('es')
    addTrack(video, 'en')
    const french = addTrack(video, 'fr')
    source.start()
    loader.calls[0]?.done([line('Hi', 0)])
    french.mode = 'hidden'
    list.dispatchEvent(new Event('change'))
    expect(loader.calls.at(-1)?.lang).toBe('fr')
    french.mode = 'showing'
    list.dispatchEvent(new Event('addtrack'))
    expect(loader.calls).toHaveLength(2)
    source.stop()
  })

  it('knows when the viewer turned the loaded track on', () => {
    const { video, list, source, updates, loader } = setup('es')
    const spanish = addTrack(video, 'es')
    source.start()
    loader.calls[0]?.done([line('Hola', 0)])
    expect(source.picked).toBe(false)
    const count = updates.length
    spanish.mode = 'hidden'
    list.dispatchEvent(new Event('change'))
    expect(source.picked).toBe(true)
    expect(updates).toHaveLength(count + 1)
    spanish.mode = 'disabled'
    list.dispatchEvent(new Event('change'))
    expect(source.picked).toBe(false)
    expect(loader.calls).toHaveLength(1)
    source.stop()
  })

  it('tries the next track when a file does not load, and ignores late answers', () => {
    const { video, source, updates, loader } = setup('es')
    addTrack(video, 'en', { isDefault: true })
    addTrack(video, 'de')
    source.start()
    loader.calls[0]?.done(null)
    expect(loader.calls.at(-1)?.lang).toBe('de')
    // The first file answers again after the source moved on: ignored.
    loader.calls[0]?.done([line('Late', 0)])
    loader.calls[1]?.done(null)
    expect(updates.filter((update) => update.track !== null)).toEqual([])
    expect(source.sample(3)).toEqual([])
    source.stop()
  })

  it('ignores a file that arrives after the source stopped', () => {
    const { video, source, updates, loader } = setup('es')
    addTrack(video, 'en')
    source.start()
    const before = updates.length
    source.stop()
    loader.calls[0]?.done([line('Late', 0)])
    expect(updates).toHaveLength(before)
    expect(source.sample(3)).toEqual([])
  })

  it('drops the old lines when the player loads another video', async () => {
    const { video, source, updates, loader, at } = setup('es')
    addTrack(video, 'en')
    source.start()
    loader.calls[0]?.done([line('Old', 0)])
    at(0.5)
    expect(updates.at(-1)?.text).toBe('Old')
    for (const element of video.querySelectorAll('track')) element.remove()
    await flush()
    expect(updates.at(-1)).toMatchObject({ text: '', track: null })
    expect(loader.calls).toHaveLength(1)
    addTrack(video, 'en')
    const element = video.querySelector('track')!
    element.src = 'https://captions.example/next.vtt'
    await flush()
    expect(loader.calls.at(-1)?.src).toBe('https://captions.example/next.vtt')
    source.stop()
  })

  it('works without a target language', () => {
    const { video, source, loader } = setup(null)
    addTrack(video, 'de')
    addTrack(video, 'es', { isDefault: true })
    source.start()
    expect(loader.calls[0]?.lang).toBe('es')
    source.stop()
  })
})

describe('vimeoAdapter', () => {
  it('serves videos inside the Vimeo player on Vimeo hosts', () => {
    document.body.innerHTML =
      '<div class="vp-video-wrapper"><video></video></div><video id="other"></video>'
    const [inside, outside] = [...document.querySelectorAll('video')]
    const vimeo = new URL('https://player.vimeo.com/video/1')
    expect(inside && vimeoAdapter.matches(inside, vimeo)).toBe(true)
    expect(outside && vimeoAdapter.matches(outside, vimeo)).toBe(false)
    expect(
      inside && vimeoAdapter.matches(inside, new URL('https://example.com/'))
    ).toBe(false)
    expect(
      inside && vimeoAdapter.create(inside, vi.fn(), NO_CONTEXT)
    ).toBeInstanceOf(VimeoSource)
  })
})

/** Elements of a fake document for {@link loadDetachedTrack}. */
const fakeDocument = () => {
  const track = new FakeTrack('subtitles', '')
  const element = Object.assign(new EventTarget(), {
    kind: '',
    srclang: '',
    src: '',
    track
  })
  const holder = {
    crossOrigin: null as string | null,
    muted: false,
    children: [] as unknown[],
    append(child: unknown) {
      this.children.push(child)
    }
  }
  const doc = {
    createElement: (tag: string) => (tag === 'video' ? holder : element)
  } as unknown as Document
  return { doc, element, holder, track }
}

describe('loadDetachedTrack', () => {
  it('loads the file in a detached video and converts its cues', () => {
    const { doc, element, holder, track } = fakeDocument()
    const done = vi.fn()
    loadDetachedTrack(doc, 'https://captions.example/en.vtt', 'en', done)
    expect(holder).toMatchObject({ crossOrigin: 'anonymous', muted: true })
    expect(holder.children).toEqual([element])
    expect(element).toMatchObject({
      kind: 'subtitles',
      srclang: 'en',
      src: 'https://captions.example/en.vtt'
    })
    expect(track.mode).toBe('hidden')
    track.cues = [{ id: '1', startTime: 1, endTime: 2, text: '<i>Hi</i>' }]
    element.dispatchEvent(new Event('load'))
    expect(done).toHaveBeenCalledWith([
      { id: '1', start: 1, end: 2, text: 'Hi' }
    ])
  })

  it('reports a file that fails, and an empty list', () => {
    const failing = fakeDocument()
    const done = vi.fn()
    loadDetachedTrack(failing.doc, 'x', 'en', done)
    failing.element.dispatchEvent(new Event('error'))
    expect(done).toHaveBeenCalledWith(null)
    const empty = fakeDocument()
    empty.track.cues = null
    const emptyDone = vi.fn()
    loadDetachedTrack(empty.doc, 'x', 'en', emptyDone)
    empty.element.dispatchEvent(new Event('load'))
    expect(emptyDone).toHaveBeenCalledWith([])
  })
})
