import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import {
  onTranslationMessage,
  routeAvailability
} from '@/background/translation'
import { askAvailability } from '@/translate/client'
import type { Availability, TranslationEngine } from '@/translate/engine'
import { TranslationHost } from '@/translate/host'
import { hostListener } from '@/translate/host-listener'
import {
  AVAILABILITY,
  HOST_AVAILABILITY,
  parseAvailabilityRequest,
  parseAvailabilityResponse
} from '@/translate/messages'

const pair = { source: 'es', target: 'en' }
const question = { type: AVAILABILITY, pair }
const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

const engine = (availability: Availability | Error): TranslationEngine => ({
  id: 'x',
  availability: () =>
    availability instanceof Error
      ? Promise.reject(availability)
      : Promise.resolve(availability),
  translate: () => Promise.resolve([])
})

describe('availability messages', () => {
  it('validates questions', () => {
    expect(parseAvailabilityRequest(question, AVAILABILITY)).toEqual(question)
    for (const bad of [
      null,
      { type: AVAILABILITY },
      { ...question, extra: 1 },
      { ...question, pair: { source: 'es' } },
      { ...question, type: HOST_AVAILABILITY }
    ])
      expect(parseAvailabilityRequest(bad, AVAILABILITY)).toBeNull()
  })

  it('validates answers', () => {
    expect(
      parseAvailabilityResponse({ ok: true, availability: 'downloadable' })
    ).toEqual({ ok: true, availability: 'downloadable' })
    expect(parseAvailabilityResponse({ ok: false, error: 'invalid' })).toEqual({
      ok: false,
      error: 'invalid'
    })
    for (const bad of [
      'x',
      { ok: true, availability: 'maybe' },
      { ok: true, availability: 'available', extra: 1 },
      { ok: false, error: 'boom' },
      { ok: 1 }
    ])
      expect(parseAvailabilityResponse(bad)).toEqual({
        ok: false,
        error: 'failed'
      })
  })
})

describe('TranslationHost availability', () => {
  it('answers with the best availability among the engines', async () => {
    const host = new TranslationHost([
      engine('unavailable'),
      engine(new Error('boom')),
      engine('downloadable')
    ])
    expect(await host.availability(question, AVAILABILITY)).toEqual({
      ok: true,
      availability: 'downloadable'
    })
    const ready = new TranslationHost([
      engine('downloadable'),
      engine('available')
    ])
    expect(await ready.availability(question, AVAILABILITY)).toEqual({
      ok: true,
      availability: 'available'
    })
    expect(
      await new TranslationHost([]).availability(question, AVAILABILITY)
    ).toEqual({ ok: true, availability: 'unavailable' })
    expect(await ready.availability({ pair }, AVAILABILITY)).toEqual({
      ok: false,
      error: 'invalid'
    })
  })

  it('is answered by the offscreen listener for the background only', async () => {
    const listen = hostListener(new TranslationHost([engine('downloadable')]))
    const sendResponse = vi.fn()
    const self = { id: fakeBrowser.runtime.id }
    const message = { type: HOST_AVAILABILITY, pair }
    expect(listen(message, self, sendResponse)).toBe(true)
    await flush()
    expect(sendResponse).toHaveBeenCalledWith({
      ok: true,
      availability: 'downloadable'
    })
    expect(listen(message, { ...self, tab: {} }, sendResponse)).toBe(false)
    expect(listen('nope', self, sendResponse)).toBe(false)
  })
})

describe('availability routing and client', () => {
  // The fake browser has an offscreen stub; without it the background acts like Firefox.
  beforeEach(() => {
    delete (fakeBrowser as { offscreen?: unknown }).offscreen
  })

  afterEach(() => {
    delete (fakeBrowser as { offscreen?: unknown }).offscreen
    vi.restoreAllMocks()
  })

  it('answers in the background page on Firefox', async () => {
    const sendResponse = vi.fn()
    expect(
      onTranslationMessage(
        question,
        { id: fakeBrowser.runtime.id },
        sendResponse
      )
    ).toBe(true)
    await flush()
    // Outside the e2e build the only engine is the browser one, missing here.
    expect(sendResponse).toHaveBeenCalledWith({
      ok: true,
      availability: 'unavailable'
    })
    expect(await routeAvailability({ type: AVAILABILITY })).toEqual({
      ok: false,
      error: 'invalid'
    })
  })

  it('asks the offscreen document on Chromium', async () => {
    Object.assign(fakeBrowser, {
      offscreen: {
        hasDocument: () => Promise.resolve(true),
        createDocument: vi.fn()
      }
    })
    const send = vi
      .spyOn(fakeBrowser.runtime, 'sendMessage')
      .mockResolvedValueOnce({
        ok: true,
        availability: 'downloadable'
      } as never)
      .mockRejectedValueOnce(new Error('gone'))
    expect(await routeAvailability(question)).toEqual({
      ok: true,
      availability: 'downloadable'
    })
    expect(send).toHaveBeenCalledWith({ type: HOST_AVAILABILITY, pair })
    expect(await routeAvailability(question)).toEqual({
      ok: false,
      error: 'failed'
    })
  })

  it('lets content scripts ask and validates the answer', async () => {
    const send = vi
      .spyOn(fakeBrowser.runtime, 'sendMessage')
      .mockResolvedValueOnce({ ok: true, availability: 'available' } as never)
      .mockResolvedValueOnce({ weird: true } as never)
      .mockRejectedValueOnce(new Error('no background'))
    expect(await askAvailability(pair)).toEqual({
      ok: true,
      availability: 'available'
    })
    expect(send).toHaveBeenCalledWith(question)
    expect(await askAvailability(pair)).toEqual({ ok: false, error: 'failed' })
    expect(await askAvailability(pair)).toEqual({ ok: false, error: 'failed' })
  })
})
