import type { Availability, LanguagePair, TranslationEngine } from './engine'

/**
 * Deterministic engine for the e2e build (ADR 0027): prefixes each line with the target
 * language, so tests can tell translated text from the original without downloading models.
 */
export class FakeEngine implements TranslationEngine {
  readonly id = 'fake'

  /**
   * @param pair - languages
   * @returns `available` for any pair of two different languages
   */
  availability(pair: LanguagePair): Promise<Availability> {
    return Promise.resolve(
      pair.source === pair.target ? 'unavailable' : 'available'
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
