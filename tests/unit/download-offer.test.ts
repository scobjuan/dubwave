import { describe, expect, it, vi } from 'vitest'

import {
  type CardView,
  DownloadOffer,
  type OfferDeps
} from '@/content/download-offer'
import type { CardState } from '@/overlay/download-card'
import { formatMegabytes } from '@/shared/format'
import { type FollowProgress, HostDownloadError } from '@/translate/client'
import type { AvailabilityResponse } from '@/translate/messages'

const esEn = { source: 'es', target: 'en' }
const enEs = { source: 'en', target: 'es' }

/** A card that records what it was asked to show. */
const fakeCard = (): CardView & { states: CardState[] } => {
  const card = {
    states: [] as CardState[],
    current: { kind: 'hidden' } as CardState,
    show(state: CardState) {
      card.current = state
      card.states.push(state)
    }
  }
  return card
}

const setup = (
  answer: AvailabilityResponse = {
    ok: true,
    availability: 'downloadable'
  }
) => {
  const card = fakeCard()
  let finish: (ok: boolean | 'closed') => void = () => undefined
  let progress: (step: FollowProgress) => void = () => undefined
  const deps = {
    ask: vi.fn<OfferDeps['ask']>(() => Promise.resolve(answer)),
    download: vi.fn<OfferDeps['download']>(
      (_pair, _plan, onProgress) =>
        new Promise<void>((resolve, reject) => {
          progress = onProgress
          finish = (ok) => {
            if (ok === true) resolve()
            else if (ok === 'closed') reject(new HostDownloadError('cancelled'))
            else reject(new Error('network'))
          }
        })
    ),
    uiLanguage: 'en'
  }
  const onReady = vi.fn()
  const offer = new DownloadOffer(card, deps, onReady)
  return {
    card,
    deps,
    offer,
    onReady,
    finish: (ok: boolean | 'closed') => {
      finish(ok)
      return new Promise((resolve) => setTimeout(resolve, 0))
    },
    progress: (fraction: number) => {
      progress({ phase: 'download', loaded: fraction, total: 1 })
    },
    step: (value: FollowProgress) => {
      progress(value)
    }
  }
}

describe('DownloadOffer', () => {
  it('asks once per pair and shows the card only for a pair that needs a download', async () => {
    const { card, deps, offer } = setup()
    await offer.update(esEn)
    await offer.update({ ...esEn })
    expect(deps.ask).toHaveBeenCalledOnce()
    expect(card.current).toEqual({
      kind: 'ask',
      from: 'Spanish',
      to: 'English'
    })

    deps.ask.mockResolvedValueOnce({ ok: true, availability: 'available' })
    await offer.update(enEs)
    expect(card.current).toEqual({ kind: 'hidden' })
  })

  it('reports a pair no engine can translate, for the notice', async () => {
    const onUnavailable = vi.fn()
    const card = { current: { kind: 'hidden' } as CardState, show: vi.fn() }
    const ask = vi.fn<OfferDeps['ask']>(() =>
      Promise.resolve({ ok: true, availability: 'unavailable' })
    )
    const offer = new DownloadOffer(
      card,
      { ask, download: vi.fn(), uiLanguage: 'en' },
      () => undefined,
      onUnavailable
    )
    await offer.update(esEn)
    expect(onUnavailable).toHaveBeenCalledWith(esEn)
    // Without a callback nothing happens.
    await new DownloadOffer(card, {
      ask,
      download: vi.fn(),
      uiLanguage: 'en'
    }).update(esEn)
  })

  it('does nothing for an unknown pair, the same language or a failed question', async () => {
    const { card, deps, offer } = setup({ ok: false, error: 'failed' })
    await offer.update(null)
    await offer.update({ source: 'en', target: 'en' })
    expect(deps.ask).not.toHaveBeenCalled()
    await offer.update(esEn)
    expect(card.current).toEqual({ kind: 'hidden' })
  })

  it('ignores an answer that arrives after the pair changed', async () => {
    const { card, deps, offer } = setup()
    let answer: (value: AvailabilityResponse) => void = () => undefined
    deps.ask.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          answer = resolve
        })
    )
    const first = offer.update(esEn)
    await offer.update(null)
    answer({ ok: true, availability: 'downloadable' })
    await first
    expect(card.current).toEqual({ kind: 'hidden' })
  })

  it('downloads with progress, then says it is ready', async () => {
    const { card, deps, offer, progress, finish } = setup()
    await offer.update(esEn)
    offer.download()
    offer.download()
    expect(deps.download).toHaveBeenCalledOnce()
    expect(deps.download).toHaveBeenCalledWith(
      esEn,
      { where: 'page' },
      expect.any(Function),
      expect.any(AbortSignal)
    )
    progress(0.5)
    expect(card.current).toEqual({
      kind: 'downloading',
      from: 'Spanish',
      to: 'English',
      fraction: 0.5
    })
    // A new pair while downloading waits: the card keeps showing the download.
    await offer.update(enEs)
    expect(deps.ask).toHaveBeenCalledOnce()
    await finish(true)
    expect(card.current).toEqual({ kind: 'ready' })
  })

  it('reports a failure and can try again', async () => {
    const { card, deps, offer, finish, onReady } = setup()
    await offer.update(esEn)
    offer.download()
    await finish(false)
    expect(card.current).toEqual({ kind: 'failed' })
    expect(onReady).not.toHaveBeenCalled()
    offer.download()
    expect(deps.download).toHaveBeenCalledTimes(2)
    await finish(true)
    expect(card.current).toEqual({ kind: 'ready' })
    // The lookahead can start translating.
    expect(onReady).toHaveBeenCalledOnce()
  })

  it('offers the download again when the download window closes', async () => {
    const { card, offer, finish, onReady } = setup()
    await offer.update(esEn)
    offer.download()
    await finish('closed')
    expect(card.current).toMatchObject({ kind: 'ask', from: 'Spanish' })
    expect(onReady).not.toHaveBeenCalled()
  })

  it('hides everything when Dubwave turns off, even during a download', async () => {
    const { card, offer, progress, finish } = setup()
    await offer.update(esEn)
    offer.download()
    await offer.update(null)
    expect(card.current).toEqual({ kind: 'hidden' })
    progress(0.7)
    expect(card.current).toEqual({ kind: 'hidden' })
    await finish(true)
    expect(card.current).toEqual({ kind: 'hidden' })

    const failing = setup()
    await failing.offer.update(esEn)
    failing.offer.download()
    await failing.offer.update(null)
    await failing.finish(false)
    expect(failing.card.current).toEqual({ kind: 'hidden' })
  })

  it('keeps "Not now" for that pair until the page reloads', async () => {
    const { card, deps, offer } = setup()
    await offer.update(esEn)
    offer.dismiss()
    expect(card.current).toEqual({ kind: 'hidden' })
    await offer.update(null)
    await offer.update(esEn)
    expect(deps.ask).toHaveBeenCalledOnce()
    expect(card.current).toEqual({ kind: 'hidden' })
  })

  it('needs a pair to download, cancel or dismiss', () => {
    const { card, deps, offer } = setup()
    offer.download()
    offer.cancel()
    offer.dismiss()
    expect(deps.download).not.toHaveBeenCalled()
    expect(card.current).toEqual({ kind: 'hidden' })
  })

  const host: AvailabilityResponse = {
    ok: true,
    availability: 'downloadable',
    download: { where: 'host', bytes: 24_122_452 }
  }

  it('shows the size of a local model download, its megabytes and the check', async () => {
    const { card, deps, offer, step, finish } = setup(host)
    await offer.update(esEn)
    expect(card.current).toEqual({
      kind: 'ask',
      from: 'Spanish',
      to: 'English',
      size: '24'
    })
    offer.download()
    expect(deps.download).toHaveBeenCalledWith(
      esEn,
      { where: 'host', bytes: 24_122_452 },
      expect.any(Function),
      expect.any(AbortSignal)
    )
    expect(card.current).toEqual({
      kind: 'downloading',
      from: 'Spanish',
      to: 'English',
      fraction: 0,
      sizes: { loaded: '0.0', total: '24' }
    })
    step({ phase: 'download', loaded: 16_100_000, total: 24_122_452 })
    expect(card.current).toMatchObject({
      sizes: { loaded: '16.1', total: '24' }
    })
    // The host does not know the total until the first file answers: the plan does.
    step({ phase: 'download', loaded: 0, total: 0 })
    expect(card.current).toMatchObject({
      fraction: 0,
      sizes: { loaded: '0.0', total: '24' }
    })
    // A download window waiting for its click says so (ADR 0038).
    step({ phase: 'waiting' })
    expect(card.current).toEqual({
      kind: 'waiting',
      from: 'Spanish',
      to: 'English'
    })
    step({ phase: 'check' })
    expect(card.current).toEqual({ kind: 'checking' })
    await finish(true)
    expect(card.current).toEqual({ kind: 'ready' })
  })

  it('cancels a local model download and offers it again', async () => {
    const { card, deps, offer, step, finish } = setup(host)
    await offer.update(esEn)
    offer.download()
    const [, , , signal] = deps.download.mock.calls[0] ?? []
    offer.cancel()
    expect(signal?.aborted).toBe(true)
    expect(card.current).toMatchObject({ kind: 'ask', size: '24' })
    // Late progress and the rejection of the cancelled download change nothing.
    step({ phase: 'check' })
    await finish(false)
    expect(card.current).toMatchObject({ kind: 'ask' })
    offer.cancel()
    expect(deps.download).toHaveBeenCalledOnce()
  })

  it('keeps a new download when the cancelled one ends later', async () => {
    const { card, deps, offer, step } = setup(host)
    await offer.update(esEn)
    let endFirst: () => void = () => undefined
    deps.download.mockImplementationOnce(
      () =>
        new Promise<void>((_resolve, reject) => {
          endFirst = () => {
            reject(new Error('cancelled'))
          }
        })
    )
    offer.download()
    offer.cancel()
    offer.download()
    expect(deps.download).toHaveBeenCalledTimes(2)
    step({ phase: 'download', loaded: 1_000_000, total: 24_122_452 })
    endFirst()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(card.current).toMatchObject({
      kind: 'downloading',
      sizes: { loaded: '1.0' }
    })
  })

  it('ignores a cancelled download that still finishes', async () => {
    const { card, offer, finish } = setup(host)
    await offer.update(esEn)
    offer.download()
    offer.cancel()
    await finish(true)
    expect(card.current).toMatchObject({ kind: 'ask', size: '24' })
  })
})

describe('formatMegabytes', () => {
  it('uses megabytes of 10^6 bytes in the interface language', () => {
    expect(formatMegabytes(16_100_000, 'en', 1)).toBe('16.1')
    expect(formatMegabytes(16_100_000, 'es', 1)).toBe('16,1')
    expect(formatMegabytes(24_122_452, 'en', 0)).toBe('24')
    expect(formatMegabytes(1_500_000, 'not a language', 1)).toMatch(/^1[.,]5$/)
  })
})

describe('DownloadOffer without a ready callback', () => {
  it('still finishes a download', async () => {
    const card = fakeCard()
    const offer = new DownloadOffer(card, {
      ask: () => Promise.resolve({ ok: true, availability: 'downloadable' }),
      download: () => Promise.resolve(),
      uiLanguage: 'en'
    })
    await offer.update(esEn)
    offer.download()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(card.current).toEqual({ kind: 'ready' })
  })
})
