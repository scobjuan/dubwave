import { afterEach, describe, expect, it, vi } from 'vitest'

import type { CardView } from '@/content/download-offer'
import { Notices, PAUSE_AFTER } from '@/content/notices'
import type { CardState } from '@/overlay/download-card'

/** A card that records what it shows. */
const fakeCard = (): CardView & { current: CardState; shown: CardState[] } => {
  const card = {
    current: { kind: 'hidden' } as CardState,
    shown: [] as CardState[],
    show(state: CardState) {
      card.current = state
      card.shown.push(state)
    }
  }
  return card
}

const jaEn = { source: 'ja', target: 'en' }
const enEs = { source: 'en', target: 'es' }

describe('Notices', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('names the pair, the source mid-sentence and the languages Dubwave has', () => {
    const card = fakeCard()
    new Notices(card, 'es').unavailable(jaEn)
    expect(card.current).toEqual({
      kind: 'notice',
      notice: 'unavailable',
      from: 'Japonés',
      to: 'Inglés',
      source: 'japonés',
      languages: 'inglés y español'
    })
  })

  it('shows each notice once per pair, and only while the card is free', () => {
    const card = fakeCard()
    const notices = new Notices(card, 'en')
    card.current = { kind: 'ask', from: 'Spanish', to: 'English' }
    notices.unavailable(jaEn)
    notices.unknownLanguage()
    expect(card.shown).toEqual([])
    card.current = { kind: 'hidden' }
    notices.unknownLanguage()
    // The card is busy with that notice.
    notices.unavailable(jaEn)
    card.current = { kind: 'hidden' }
    notices.unknownLanguage()
    expect(card.shown).toEqual([{ kind: 'notice', notice: 'unknown' }])
    notices.unavailable(jaEn)
    card.current = { kind: 'hidden' }
    notices.unavailable(jaEn)
    notices.unavailable({ source: 'ja', target: 'es' })
    expect(card.shown).toHaveLength(3)
  })

  it('shows the paused notice after failures in a row and hides it when lines come back', () => {
    const card = fakeCard()
    const notices = new Notices(card, 'en')
    notices.translator(enEs, PAUSE_AFTER - 1)
    expect(card.shown).toEqual([])
    notices.translator(enEs, PAUSE_AFTER)
    expect(card.current).toEqual({ kind: 'notice', notice: 'paused' })
    notices.translator(enEs, 0)
    expect(card.current).toEqual({ kind: 'hidden' })
    // Another notice is left alone when lines come back.
    notices.unknownLanguage()
    notices.translator(enEs, 0)
    expect(card.current).toEqual({ kind: 'notice', notice: 'unknown' })
  })

  it('says why the voice is silent, once per reason and language', () => {
    const card = fakeCard()
    const notices = new Notices(card, 'es')
    notices.voiceBlocked()
    expect(card.current).toEqual({ kind: 'notice', notice: 'voice-blocked' })
    card.current = { kind: 'hidden' }
    notices.voiceBlocked()
    notices.noVoice('es')
    expect(card.current).toEqual({
      kind: 'notice',
      notice: 'no-voice',
      language: 'español'
    })
    card.current = { kind: 'hidden' }
    notices.noVoice('es')
    expect(card.shown).toHaveLength(2)
    notices.noVoice('en')
    expect(card.shown).toHaveLength(3)
  })
})
