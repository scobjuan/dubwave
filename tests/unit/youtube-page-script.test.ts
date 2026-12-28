import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  ATTEMPT_MS,
  CAPTION_ATTEMPTS,
  defaultLanguage,
  installPageScript,
  KEPT_PAYLOADS,
  playerTracks,
  preferredTrack,
  spokenLanguage,
  timedtextOf
} from '@/adapters/youtube/page-script'
import { EXTENSION_TAG, PAGE_TAG } from '@/adapters/youtube/protocol'

const PAGE = 'https://www.youtube.com/watch?v=abc'
const timedtext = (id = 'abc', lang = 'en') =>
  `/api/timedtext?v=${id}&lang=${lang}&fmt=json3&pot=token`

/** A YouTube player double with the methods the page script calls. */
class FakePlayer {
  track: object = {}
  loaded = false
  videoId = 'abc'
  readonly tracks = [
    { languageCode: 'en', kind: 'asr' },
    { languageCode: 'es', vssId: '.es' }
  ]
  readonly getOption = (module: string, option: string): unknown => {
    if (module !== 'captions') return undefined
    if (option === 'tracklist') return this.loaded ? this.tracks : []
    return option === 'track' ? this.track : undefined
  }
  readonly setOption = vi.fn(
    (_module: string, _option: string, value: unknown) => {
      this.track = value as object
    }
  )
  readonly loadModule = vi.fn(() => {
    this.loaded = true
  })
  readonly unloadModule = vi.fn(() => {
    this.loaded = false
  })
  getVideoData = (): unknown => ({ video_id: this.videoId })
}

/** `XMLHttpRequest` double: `open` records nothing, tests fire `load` themselves. */
class FakeXhr extends EventTarget {
  responseType = ''
  responseText = ''
  response: unknown = null
  opened: unknown[] = []
  open(...args: unknown[]): void {
    this.opened = args
  }
}

/** A page window double: just what the page script touches. */
function fakePage(href = PAGE) {
  const win = new EventTarget() as EventTarget & Record<string, unknown>
  const doc = new EventTarget() as EventTarget & Record<string, unknown>
  let player: FakePlayer | null = new FakePlayer()
  doc.getElementById = (id: string) => (id === 'movie_player' ? player : null)
  const posted: unknown[] = []
  const fetch = vi.fn(
    async (input: RequestInfo | URL) =>
      new Response(String(input instanceof Request ? input.url : input))
  )
  Object.assign(win, {
    location: new URL(href),
    document: doc,
    fetch,
    XMLHttpRequest: class extends FakeXhr {},
    postMessage: (data: unknown) => {
      posted.push(data)
    },
    setTimeout: (callback: () => void, ms: number) => setTimeout(callback, ms),
    clearTimeout: (id: number) => {
      clearTimeout(id)
    }
  })
  const page = win as unknown as Window & typeof globalThis
  const send = (data: unknown, source: unknown = page): void => {
    const event = new Event('message')
    Object.defineProperties(event, {
      data: { value: data },
      source: { value: source }
    })
    win.dispatchEvent(event)
  }
  return {
    page,
    doc,
    fetch,
    posted,
    player: () => player,
    setPlayer: (next: FakePlayer | null) => {
      player = next
    },
    enable: () => {
      send({ tag: EXTENSION_TAG, kind: 'enable' })
    },
    disable: () => {
      send({ tag: EXTENSION_TAG, kind: 'disable' })
    },
    send
  }
}

// Lets cloned response bodies finish reading (`setTimeout` is faked in these tests).
const flush = async () => {
  for (let index = 0; index < 5; index++)
    await new Promise((resolve) => setImmediate(resolve))
}

describe('timedtextOf', () => {
  it('reads the video and language of json3 timed text requests', () => {
    expect(timedtextOf(timedtext(), PAGE)).toEqual({
      videoId: 'abc',
      lang: 'en'
    })
    expect(timedtextOf(`${timedtext()}&tlang=es`, PAGE)).toEqual({
      videoId: 'abc',
      lang: 'es'
    })
  })

  it('ignores every other request', () => {
    expect(
      timedtextOf('/api/timedtext?v=abc&lang=en&fmt=srv3', PAGE)
    ).toBeNull()
    expect(timedtextOf('/api/other?v=abc&lang=en&fmt=json3', PAGE)).toBeNull()
    expect(timedtextOf('/api/timedtext?lang=en&fmt=json3', PAGE)).toBeNull()
    expect(timedtextOf('/api/timedtext?v=abc&fmt=json3', PAGE)).toBeNull()
    expect(timedtextOf('http://[bad', PAGE)).toBeNull()
  })
})

describe('player tracks', () => {
  it('reads the captions module list, else the player response', () => {
    const player = new FakePlayer()
    player.loaded = true
    expect(playerTracks(player)).toHaveLength(2)
    const response = {
      getPlayerResponse: () => ({
        captions: {
          playerCaptionsTracklistRenderer: {
            captionTracks: [{ languageCode: 'fr' }, { name: 'no code' }]
          }
        }
      })
    }
    expect(playerTracks(response)).toEqual([{ languageCode: 'fr' }])
    expect(playerTracks({ getPlayerResponse: () => null })).toEqual([])
    expect(
      playerTracks({ getPlayerResponse: () => ({ captions: 1 }) })
    ).toEqual([])
    expect(
      playerTracks({ getPlayerResponse: () => ({ captions: { x: 1 } }) })
    ).toEqual([])
    expect(playerTracks({})).toEqual([])
  })

  it('knows the spoken language from the automatic captions, or not at all', () => {
    const player = new FakePlayer()
    expect(spokenLanguage(player)).toBeNull()
    player.loaded = true
    expect(spokenLanguage(player)).toBe('en')
    expect(
      spokenLanguage({
        getOption: () => [{ languageCode: 'not a tag', kind: 'asr' }]
      })
    ).toBeNull()
  })

  it('sends no spoken language while there is no player', async () => {
    const setup = fakePage()
    installPageScript(setup.page)
    setup.enable()
    const count = setup.posted.length
    setup.setPlayer(null)
    await setup.page.fetch(timedtext())
    await flush()
    expect(setup.posted.slice(count)).toEqual([
      expect.objectContaining({ kind: 'captions', spoken: null })
    ])
    setup.disable()
  })

  it('prefers a track a person wrote in the spoken language', () => {
    const ted = [
      { languageCode: 'ar' },
      { languageCode: 'en-GB' },
      { languageCode: 'en' },
      { languageCode: 'en', kind: 'asr' },
      { languageCode: 'es' }
    ]
    expect(preferredTrack(ted)).toEqual({ languageCode: 'en' })
    expect(
      preferredTrack(ted.filter((t) => t.languageCode !== 'en' || t.kind))
    ).toEqual({ languageCode: 'en-GB' })
    expect(
      preferredTrack([
        { languageCode: 'ar' },
        { languageCode: 'en', kind: 'asr' }
      ])
    ).toEqual({ languageCode: 'en', kind: 'asr' })
  })

  it('uses the default caption language when there are no automatic captions', () => {
    const tracks = [{ languageCode: 'ar' }, { languageCode: 'es' }]
    expect(preferredTrack(tracks, 'es')).toEqual({ languageCode: 'es' })
    expect(preferredTrack(tracks, 'fr')).toEqual({ languageCode: 'ar' })
    expect(preferredTrack(tracks)).toEqual({ languageCode: 'ar' })
    expect(preferredTrack([])).toBeNull()
  })

  it('reads the default caption language from the player response', () => {
    const player = (renderer: unknown) => ({
      getPlayerResponse: () => ({
        captions: { playerCaptionsTracklistRenderer: renderer }
      })
    })
    const captionTracks = [{ languageCode: 'ar' }, { languageCode: 'es' }]
    expect(
      defaultLanguage(
        player({
          captionTracks,
          audioTracks: [{ defaultCaptionTrackIndex: 1 }]
        })
      )
    ).toBe('es')
    expect(
      defaultLanguage(
        player({
          captionTracks,
          defaultAudioTrackIndex: 1,
          audioTracks: [
            { defaultCaptionTrackIndex: 1 },
            { defaultCaptionTrackIndex: 0 }
          ]
        })
      )
    ).toBe('ar')
    expect(
      defaultLanguage(player({ captionTracks, audioTracks: [{}] }))
    ).toBeNull()
    expect(defaultLanguage(player({ captionTracks }))).toBeNull()
    expect(
      defaultLanguage(
        player({ audioTracks: [{ defaultCaptionTrackIndex: 3 }] })
      )
    ).toBeNull()
    expect(defaultLanguage({})).toBeNull()
  })
})

describe('installPageScript', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('installs once, on YouTube pages only', () => {
    expect(installPageScript(fakePage('https://example.com/').page)).toBe(false)
    const { page } = fakePage()
    expect(installPageScript(page)).toBe(true)
    expect(installPageScript(page)).toBe(false)
    const broken = { location: { href: 'not a url' } }
    expect(installPageScript(broken as never)).toBe(false)
  })

  it('keeps the timed text the player fetches and forwards it once enabled', async () => {
    const setup = fakePage()
    installPageScript(setup.page)
    const response = await setup.page.fetch(timedtext())
    expect(await response.text()).toBe(timedtext())
    await setup.page.fetch(new URL(timedtext('other'), PAGE))
    await setup.page.fetch(new Request(new URL('/other', PAGE)))
    await flush()
    expect(setup.posted).toEqual([])

    setup.enable()
    expect(setup.posted).toEqual([
      { tag: PAGE_TAG, kind: 'video', videoId: 'abc' },
      {
        tag: PAGE_TAG,
        kind: 'captions',
        videoId: 'abc',
        lang: 'en',
        // The player has not loaded its track list yet.
        spoken: null,
        body: timedtext()
      }
    ])

    await setup.page.fetch(timedtext('abc', 'es'))
    await flush()
    expect(setup.posted.at(-1)).toEqual(
      expect.objectContaining({ kind: 'captions', lang: 'es', spoken: 'en' })
    )
  })

  it('keeps only the latest payloads and survives failed requests', async () => {
    const setup = fakePage()
    installPageScript(setup.page)
    for (let index = 0; index <= KEPT_PAYLOADS; index++)
      await setup.page.fetch(timedtext(`v${String(index)}`))
    await setup.page.fetch(timedtext('v1'))
    setup.fetch.mockRejectedValueOnce(new Error('offline'))
    await expect(setup.page.fetch(timedtext('v9'))).rejects.toThrow('offline')
    await flush()
    const player = setup.player()
    if (player) player.videoId = 'v0'
    setup.enable()
    expect(setup.posted).toHaveLength(1)
    if (player) player.videoId = 'v1'
    setup.disable()
    setup.enable()
    expect(setup.posted.at(-1)).toEqual(
      expect.objectContaining({ kind: 'captions', videoId: 'v1' })
    )
  })

  it('reads timed text loaded with XMLHttpRequest', () => {
    const setup = fakePage()
    installPageScript(setup.page)
    setup.enable()
    setup.posted.length = 0
    const load = (
      responseType: string,
      response: unknown,
      url = timedtext()
    ) => {
      const xhr = new setup.page.XMLHttpRequest() as unknown as FakeXhr
      xhr.open('GET', url)
      expect(xhr.opened).toEqual(['GET', url])
      xhr.responseType = responseType
      if (typeof response === 'string') xhr.responseText = response
      xhr.response = response
      xhr.dispatchEvent(new Event('load'))
    }
    load('', '{"events":[]}')
    load('json', { events: [] })
    load('arraybuffer', new ArrayBuffer(2))
    load('', 'ignored', '/api/other')
    expect(setup.posted.map((item) => (item as { body: string }).body)).toEqual(
      ['{"events":[]}', '{"events":[]}']
    )
  })

  it('turns the captions on when enabled and off again when disabled', () => {
    const setup = fakePage()
    installPageScript(setup.page)
    setup.enable()
    const player = setup.player()
    expect(player?.loadModule).toHaveBeenCalledWith('captions')
    // Automatic captions say the video is in English, and no person wrote English ones.
    expect(player?.setOption).toHaveBeenCalledWith('captions', 'track', {
      languageCode: 'en',
      kind: 'asr'
    })
    setup.disable()
    expect(player?.setOption).toHaveBeenLastCalledWith('captions', 'track', {})
    expect(player?.unloadModule).toHaveBeenCalledWith('captions')
  })

  it('leaves captions the viewer turned on alone', () => {
    const setup = fakePage()
    const player = setup.player()
    if (player) player.track = { languageCode: 'en' }
    installPageScript(setup.page)
    setup.enable()
    setup.disable()
    expect(player?.setOption).not.toHaveBeenCalled()
    expect(player?.unloadModule).not.toHaveBeenCalled()
  })

  it('retries while the player loads and gives up after a while', () => {
    const setup = fakePage()
    const player = setup.player()
    setup.setPlayer(null)
    installPageScript(setup.page)
    setup.enable()
    vi.advanceTimersByTime(ATTEMPT_MS)
    setup.setPlayer(player)
    vi.advanceTimersByTime(ATTEMPT_MS)
    expect(player?.setOption).toHaveBeenCalledTimes(1)

    const empty = fakePage()
    const silent = empty.player()
    silent?.tracks.splice(0)
    installPageScript(empty.page)
    empty.enable()
    vi.advanceTimersByTime(ATTEMPT_MS * CAPTION_ATTEMPTS * 2)
    expect(silent?.loadModule).toHaveBeenCalledTimes(CAPTION_ATTEMPTS)
    empty.disable()
  })

  it('stops retrying when disabled', () => {
    const setup = fakePage()
    setup.setPlayer(null)
    installPageScript(setup.page)
    setup.enable()
    setup.disable()
    const player = new FakePlayer()
    setup.setPlayer(player)
    vi.advanceTimersByTime(ATTEMPT_MS * 3)
    expect(player.setOption).not.toHaveBeenCalled()
  })

  it('follows navigation to another video while enabled', () => {
    const setup = fakePage()
    installPageScript(setup.page)
    setup.doc.dispatchEvent(new Event('yt-navigate-finish'))
    expect(setup.posted).toEqual([])
    setup.enable()
    const player = setup.player()
    if (player) {
      player.videoId = 'next'
      player.track = {}
    }
    setup.doc.dispatchEvent(new Event('yt-navigate-finish'))
    expect(setup.posted.at(-1)).toEqual({
      tag: PAGE_TAG,
      kind: 'video',
      videoId: 'next'
    })
    expect(player?.setOption).toHaveBeenCalledTimes(2)
    if (player) player.getVideoData = () => ({ video_id: 'bad id!' })
    setup.doc.dispatchEvent(new Event('yt-navigate-finish'))
    expect(setup.posted.at(-1)).toEqual({
      tag: PAGE_TAG,
      kind: 'video',
      videoId: null
    })
  })

  it('syncs when the player loads another video after the navigation event', async () => {
    const setup = fakePage()
    installPageScript(setup.page)
    setup.enable()
    const player = setup.player()
    // YouTube fires the navigation first, while the player still reports the old video.
    setup.doc.dispatchEvent(new Event('yt-navigate-finish'))
    if (player) player.videoId = 'next'
    setup.posted.length = 0
    // A payload of another video makes it look again: the player reports 'next' now. The payload
    // itself is not the player's video, so it waits.
    await setup.page.fetch(timedtext('later'))
    await flush()
    expect(setup.posted).toEqual([
      { tag: PAGE_TAG, kind: 'video', videoId: 'next' }
    ])
    await setup.page.fetch(timedtext('next'))
    await flush()
    expect(setup.posted.at(-1)).toEqual(
      expect.objectContaining({ kind: 'captions', videoId: 'next' })
    )
    setup.posted.length = 0
    if (player) player.videoId = 'later'
    setup.doc.dispatchEvent(new Event('loadedmetadata'))
    expect(setup.posted).toEqual([
      { tag: PAGE_TAG, kind: 'video', videoId: 'later' },
      expect.objectContaining({ kind: 'captions', videoId: 'later' })
    ])
    // The same video again (an ad ended, playback resumed): resent, captions left alone.
    const calls = player?.setOption.mock.calls.length
    setup.doc.dispatchEvent(new Event('playing'))
    expect(setup.posted.at(-1)).toEqual(
      expect.objectContaining({ kind: 'captions', videoId: 'later' })
    )
    expect(player?.setOption.mock.calls.length).toBe(calls)
  })

  it('ignores forged or foreign messages and never throws into the page', () => {
    const setup = fakePage()
    installPageScript(setup.page)
    setup.send({ tag: EXTENSION_TAG, kind: 'enable' }, {})
    setup.send({ tag: EXTENSION_TAG, kind: 'other' })
    expect(setup.posted).toEqual([])
    const player = setup.player()
    if (player)
      player.getVideoData = () => {
        throw new Error('player broke')
      }
    expect(() => {
      setup.enable()
    }).not.toThrow()
  })
})
