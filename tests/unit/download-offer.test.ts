import { describe, expect, it, vi } from 'vitest'

import {
  type CardView,
  DownloadOffer,
  type OfferDeps
} from '@/content/download-offer'
import type { CardState } from '@/overlay/download-card'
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
  let finish: (ok: boolean) => void = () => undefined
  let progress: (fraction: number) => void = () => undefined
  const deps = {
    ask: vi.fn<OfferDeps['ask']>(() => Promise.resolve(answer)),
    download: vi.fn<OfferDeps['download']>(
      (_pair, onProgress) =>
        new Promise<void>((resolve, reject) => {
          progress = onProgress
          finish = (ok) => {
            if (ok) resolve()
            else reject(new Error('network'))
          }
        })
    ),
    uiLanguage: 'en'
  }
  const offer = new DownloadOffer(card, deps)
  return {
    card,
    deps,
    offer,
    finish: (ok: boolean) => {
      finish(ok)
      return new Promise((resolve) => setTimeout(resolve, 0))
    },
    progress: (fraction: number) => {
      progress(fraction)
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
    expect(deps.download).toHaveBeenCalledWith(esEn, expect.any(Function))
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
    const { card, deps, offer, finish } = setup()
    await offer.update(esEn)
    offer.download()
    await finish(false)
    expect(card.current).toEqual({ kind: 'failed' })
    offer.download()
    expect(deps.download).toHaveBeenCalledTimes(2)
    await finish(true)
    expect(card.current).toEqual({ kind: 'ready' })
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

  it('needs a pair to download or dismiss', () => {
    const { card, deps, offer } = setup()
    offer.download()
    offer.dismiss()
    expect(deps.download).not.toHaveBeenCalled()
    expect(card.current).toEqual({ kind: 'hidden' })
  })
})
