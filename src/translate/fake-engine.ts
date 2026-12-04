import type { Availability, LanguagePair, TranslationEngine } from './engine'

/** Source language that the fake engine treats as needing a one-time download. */
export const FAKE_DOWNLOADABLE_SOURCE = 'es'

/**
 * Deterministic engine for the e2e build (ADR 0027): prefixes each line with the target
 * language, so tests can tell translated text from the original without downloading models.
 * Pairs from Spanish report `downloadable`, so the e2e fixture `spanish.html` shows the download
 * card.
 */
export class FakeEngine implements TranslationEngine {
  readonly id = 'fake'

  /**
   * @param pair - languages
   * @returns `unavailable` for one language, `downloadable` from Spanish, else `available`
   */
  availability(pair: LanguagePair): Promise<Availability> {
    if (pair.source === pair.target) return Promise.resolve('unavailable')
    return Promise.resolve(
      pair.source === FAKE_DOWNLOADABLE_SOURCE ? 'downloadable' : 'available'
    )
  }

  /**
   * @param pair - languages
   * @param texts - lines
   * @returns each line as `[target] line`
   */
  translate(pair: LanguagePair, texts: readonly string[]): Promise<string[]> {
    return Promise.resolve(texts.map((text) => `[${pair.target}] ${text}`))
  }
}
