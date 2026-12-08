import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { TextTrackSource } from '@/adapters/text-track-source'
import { FALLBACK_LABEL, NativeFallback } from '@/overlay/native-fallback'
import { isOwnTrack } from '@/shared/own-tracks'

import { FakeTrack, FakeVttCue, makeVideo } from './support/media'

describe('NativeFallback', () => {
  beforeEach(() => {
    vi.stubGlobal('VTTCue', FakeVttCue)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('shows the current text in its own track only while enabled', () => {
    const { video, list } = makeVideo(document)
    const fallback = new NativeFallback(video)
    fallback.show('Hello')
    expect(list.tracks).toHaveLength(0)

    fallback.setEnabled(true)
    const track = list.tracks[0]
    expect(track).toMatchObject({
      kind: 'subtitles',
      label: FALLBACK_LABEL,
      mode: 'showing'
    })
    expect(isOwnTrack(track as unknown as TextTrack)).toBe(true)
    expect(track?.cues?.map((cue) => cue.text)).toEqual(['Hello'])

    fallback.show('Original\nTranslation')
    expect(track?.cues?.map((cue) => cue.text)).toEqual([
      'Original\nTranslation'
    ])
    fallback.show('')
    expect(track?.cues).toEqual([])

    fallback.setEnabled(true)
    fallback.show('Again')
    fallback.destroy()
    expect(track?.mode).toBe('disabled')
    expect(track?.cues).toEqual([])
    fallback.setEnabled(true)
    expect(list.tracks).toHaveLength(1)
  })

  it('stays silent where the browser has no VTTCue', () => {
    vi.stubGlobal('VTTCue', undefined)
    const { video, list } = makeVideo(document)
    const fallback = new NativeFallback(video)
    fallback.setEnabled(true)
    fallback.show('Hello')
    expect(list.tracks[0]?.cues).toEqual([])
    const cueless = list.tracks[0]
    if (cueless) cueless.cues = null
    fallback.show('Again')
    fallback.setEnabled(false)
    expect(cueless?.mode).toBe('disabled')
  })

  it('is never read back as a subtitle source', () => {
    const page = new FakeTrack('subtitles', 'en')
    const { video, list } = makeVideo(document, [page])
    new NativeFallback(video).setEnabled(true)
    const own = list.tracks[1]
    const onUpdate = vi.fn()
    const source = new TextTrackSource(video, onUpdate)
    source.start()
    list.dispatchEvent(new Event('change'))
    expect(page.mode).toBe('hidden')
    expect(own?.mode).toBe('showing')
    expect(onUpdate).toHaveBeenLastCalledWith({
      text: '',
      cues: [],
      lang: 'en',
      track: page
    })
    source.stop()
  })
})
