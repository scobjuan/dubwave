import { describe, expect, it, vi } from 'vitest'

import { activeCues, TextTrackSource } from '@/adapters/text-track-source'

import { cue, FakeTrack, makeVideo } from './support/media'

const asTrack = (track: FakeTrack): TextTrack => track as unknown as TextTrack

describe('activeCues', () => {
  it('normalizes cues, with an id fallback and the track language', () => {
    const track = new FakeTrack('subtitles', 'en')
    track.activeCues = [cue('<i>Hi</i>', 1, 'c1'), cue('there', 2)]
    expect(activeCues(asTrack(track))).toEqual([
      { id: 'c1', start: 1, end: 3, text: 'Hi', lang: 'en' },
      { id: '2-4', start: 2, end: 4, text: 'there', lang: 'en' }
    ])
  })

  it('omits an empty language and handles tracks without cues', () => {
    const track = new FakeTrack('subtitles')
    track.activeCues = [cue('x')]
    expect(activeCues(asTrack(track))[0]).not.toHaveProperty('lang')
    track.activeCues = null
    expect(activeCues(asTrack(track))).toEqual([])
  })
})

describe('TextTrackSource', () => {
  it('reads the track the viewer had on, hides its native rendering and restores it', () => {
    const chapters = new FakeTrack('chapters', 'en', 'hidden')
    const english = new FakeTrack('subtitles', 'en', 'disabled')
    const spanish = new FakeTrack('captions', 'es', 'showing')
    const { video } = makeVideo(document, [chapters, english, spanish])
    const onUpdate = vi.fn()
    const source = new TextTrackSource(video, onUpdate)
    expect(source.available).toBe(true)

    source.start()
    expect(spanish.mode).toBe('hidden')
    expect(english.mode).toBe('disabled')
    expect(chapters.mode).toBe('hidden')
    expect(onUpdate).toHaveBeenLastCalledWith({
      text: '',
      cues: [],
      lang: 'es',
      track: spanish
    })

    spanish.say(cue('Hola', 1), cue('<b>amigos</b>', 0.5))
    expect(onUpdate).toHaveBeenLastCalledWith({
      text: 'amigos\nHola',
      cues: [
        { id: '1-3', start: 1, end: 3, text: 'Hola', lang: 'es' },
        { id: '0.5-2.5', start: 0.5, end: 2.5, text: 'amigos', lang: 'es' }
      ],
      lang: 'es',
      track: spanish
    })

    source.stop()
    expect(spanish.mode).toBe('showing')
    spanish.say(cue('ignored'))
    expect(onUpdate).toHaveBeenCalledTimes(2)
  })

  it('falls back to the first subtitle track and follows a track the viewer turns on', () => {
    const english = new FakeTrack('subtitles', 'en')
    const spanish = new FakeTrack('subtitles', 'es')
    const { video, list } = makeVideo(document, [english, spanish])
    const onUpdate = vi.fn()
    const source = new TextTrackSource(video, onUpdate)
    source.start()
    expect(english.mode).toBe('hidden')

    spanish.mode = 'showing'
    list.dispatchEvent(new Event('change'))
    expect(spanish.mode).toBe('hidden')
    expect(english.mode).toBe('hidden')
    const spanishUpdate = { text: '', cues: [], lang: 'es', track: spanish }
    expect(onUpdate).toHaveBeenLastCalledWith(spanishUpdate)
    english.say(cue('not read anymore'))
    expect(onUpdate).toHaveBeenLastCalledWith(spanishUpdate)
    source.stop()
  })

  it('knows when the current track is one the viewer had showing', () => {
    const english = new FakeTrack('subtitles', 'en')
    const spanish = new FakeTrack('subtitles', 'es')
    const { video, list } = makeVideo(document, [english, spanish])
    const source = new TextTrackSource(video, vi.fn())
    expect(source.picked).toBe(false)
    source.start()
    expect(source.picked).toBe(false)
    spanish.mode = 'showing'
    list.dispatchEvent(new Event('change'))
    expect(source.picked).toBe(true)
    source.stop()
    expect(source.picked).toBe(false)
  })

  it('picks a track worth translating when none is on, in any order they arrive', () => {
    const german = new FakeTrack('captions', 'de')
    const english = new FakeTrack('captions', 'en')
    const { video, list } = makeVideo(document, [german])
    const onUpdate = vi.fn()
    const source = new TextTrackSource(video, onUpdate, { target: () => 'es' })
    source.start()
    expect(german.mode).toBe('hidden')
    list.add(new FakeTrack('captions', 'es'))
    list.add(english)
    expect(english.mode).toBe('hidden')
    expect(onUpdate).toHaveBeenLastCalledWith(
      expect.objectContaining({ lang: 'en', track: english })
    )
    expect(source.picked).toBe(false)
    // The viewer's own choice wins, and stays when more tracks arrive.
    german.mode = 'showing'
    list.dispatchEvent(new Event('change'))
    list.add(new FakeTrack('captions', 'en'))
    expect(onUpdate).toHaveBeenLastCalledWith(
      expect.objectContaining({ lang: 'de', track: german })
    )
    source.stop()
  })

  it('moves on when the page swaps the tracks for the next video', () => {
    const old = new FakeTrack('captions', 'en', 'showing')
    const { video, list } = makeVideo(document, [old])
    const onUpdate = vi.fn()
    const source = new TextTrackSource(video, onUpdate)
    source.start()
    list.remove(old)
    expect(onUpdate).toHaveBeenLastCalledWith(
      expect.objectContaining({ text: '', track: null })
    )
    expect(source.picked).toBe(false)
    const element = document.createElement('track')
    video.append(element)
    const next = new FakeTrack('captions', 'en')
    list.add(next)
    const count = onUpdate.mock.calls.length
    element.dispatchEvent(new Event('load'))
    expect(onUpdate).toHaveBeenCalledTimes(count + 1)
    next.say(cue('New line'))
    expect(onUpdate).toHaveBeenLastCalledWith(
      expect.objectContaining({ text: 'New line', track: next })
    )
    source.stop()
    expect(old.mode).toBe('hidden')
    expect(next.mode).toBe('disabled')
  })

  it('picks up tracks added by the page later', () => {
    const { video, list } = makeVideo(document, [])
    const onUpdate = vi.fn()
    const source = new TextTrackSource(video, onUpdate)
    expect(source.available).toBe(false)
    source.start()
    expect(onUpdate).toHaveBeenLastCalledWith({
      text: '',
      cues: [],
      lang: null,
      track: null
    })
    const track = new FakeTrack('subtitles', 'fr')
    list.add(track)
    expect(track.mode).toBe('hidden')
    track.say(cue('Bonjour'))
    expect(onUpdate).toHaveBeenLastCalledWith({
      text: 'Bonjour',
      cues: [{ id: '1-3', start: 1, end: 3, text: 'Bonjour', lang: 'fr' }],
      lang: 'fr',
      track
    })
    source.stop()
    expect(track.mode).toBe('disabled')
  })

  it('samples the lines of the chosen track for language detection', () => {
    const track = new FakeTrack('subtitles')
    track.cues = [cue('<i>Uno</i>\nDos'), cue('Uno'), cue(''), cue('Tres')]
    const { video } = makeVideo(document, [track])
    const source = new TextTrackSource(video, vi.fn())
    expect(source.sample(10)).toEqual([])
    source.start()
    expect(source.sample(10)).toEqual(['Uno', 'Dos', 'Tres'])
    expect(source.sample(1)).toEqual(['Uno'])
    track.cues = null
    expect(source.sample(10)).toEqual([])
    source.stop()
  })

  it('reports again when a track element finishes loading its cues', () => {
    const track = new FakeTrack('subtitles')
    const { video } = makeVideo(document, [track])
    const element = document.createElement('track')
    video.append(element)
    const onUpdate = vi.fn()
    const source = new TextTrackSource(video, onUpdate)
    source.start()
    expect(onUpdate).toHaveBeenCalledTimes(1)
    element.dispatchEvent(new Event('load'))
    expect(onUpdate).toHaveBeenCalledTimes(2)
    source.stop()
    element.dispatchEvent(new Event('load'))
    expect(onUpdate).toHaveBeenCalledTimes(2)
  })

  it('lists the cues that overlap a time window, for the lookahead', () => {
    const track = new FakeTrack('subtitles', 'en')
    track.cues = [
      cue('past', 0),
      cue('now', 4),
      cue('soon', 10),
      cue('later', 40)
    ]
    const { video } = makeVideo(document, [track])
    const source = new TextTrackSource(video, vi.fn())
    expect(source.upcoming(5, 35)).toEqual([])
    source.start()
    expect(source.upcoming(5, 35).map((item) => item.text)).toEqual([
      'now',
      'soon'
    ])
    expect(source.upcoming(5, 35)[0]).toEqual({
      id: '4-6',
      start: 4,
      end: 6,
      text: 'now',
      lang: 'en'
    })
    track.cues = null
    expect(source.upcoming(5, 35)).toEqual([])
    source.stop()
  })
})
