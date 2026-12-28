import { describe, expect, it, vi } from 'vitest'

import { createSource, SITE_ADAPTERS } from '@/adapters/registry'
import {
  NO_CONTEXT,
  type SiteAdapter,
  type SubtitleSource
} from '@/adapters/source'
import { TextTrackSource } from '@/adapters/text-track-source'

import { FakeTrack, makeVideo } from './support/media'

const siteSource: SubtitleSource = {
  available: true,
  picked: false,
  start: () => undefined,
  stop: () => undefined,
  sample: () => [],
  upcoming: () => []
}

const adapter = (id: string, host: string): SiteAdapter => ({
  id,
  matches: (_video, url) => url.hostname === host,
  create: () => siteSource
})

describe('createSource', () => {
  it('falls back to the generic text track adapter', () => {
    const { video } = makeVideo(document, [new FakeTrack('subtitles', 'en')])
    const source = createSource(video, vi.fn(), [
      adapter('other', 'example.org')
    ])
    expect(source).toBeInstanceOf(TextTrackSource)
    expect(source.available).toBe(true)
  })

  it('uses the first site adapter that matches the frame address', () => {
    const { video } = makeVideo(document, [])
    const host = new URL(document.location.href).hostname
    const first = adapter('first', host)
    const second = adapter('second', host)
    const firstCreate = vi.spyOn(first, 'create')
    const secondCreate = vi.spyOn(second, 'create')
    const onUpdate = vi.fn()
    expect(createSource(video, onUpdate, [first, second])).toBe(siteSource)
    expect(firstCreate).toHaveBeenCalledWith(video, onUpdate, NO_CONTEXT)
    expect(secondCreate).not.toHaveBeenCalled()
    const context = { target: () => 'es' }
    createSource(video, onUpdate, [first], context)
    expect(firstCreate).toHaveBeenLastCalledWith(video, onUpdate, context)
    expect(NO_CONTEXT.target()).toBeNull()
  })

  it('uses the generic adapter when the frame address cannot be read', () => {
    const { video } = makeVideo(document, [])
    const site = adapter('site', 'example.org')
    const matches = vi.spyOn(site, 'matches')
    vi.spyOn(video, 'ownerDocument', 'get').mockReturnValue({
      location: { href: 'not a url' }
    } as unknown as Document)
    expect(createSource(video, vi.fn(), [site])).toBeInstanceOf(TextTrackSource)
    expect(matches).not.toHaveBeenCalled()
  })

  it('registers YouTube, Vimeo and Udemy, in that order', () => {
    expect(SITE_ADAPTERS.map((item) => item.id)).toEqual([
      'youtube',
      'vimeo',
      'udemy'
    ])
  })

  it('asks the registered site adapters by default', () => {
    const { video } = makeVideo(document, [])
    expect(
      SITE_ADAPTERS.every(
        (item) => !item.matches(video, new URL('http://127.0.0.1/'))
      )
    ).toBe(true)
    expect(createSource(video, vi.fn())).toBeInstanceOf(TextTrackSource)
  })
})
