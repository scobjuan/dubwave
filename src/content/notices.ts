import type { CardState } from '@/overlay/download-card'
import {
  languageName,
  languageNameInText,
  targetLanguagesInText
} from '@/shared/languages'
import type { LanguagePair } from '@/translate/engine'

import type { CardView } from './download-offer'

/** Failed batches in a row before the "Translation paused" notice shows. */
export const PAUSE_AFTER = 3

const keyOf = (pair: LanguagePair): string => `${pair.source}>${pair.target}`

/**
 * The notices of one video (approved mockup `docs/design/translation-states.html`): why the lines
 * stay in the original language when there is nothing to download, and why the voice is silent. Each shows once per video and
 * pair, only while the card is free (the download card comes first), and closes by itself.
 */
export class Notices {
  private readonly shown = new Set<string>()

  /**
   * @param card - the video's download card
   * @param uiLanguage - browser interface language, for language names
   */
  constructor(
    private readonly card: CardView,
    private readonly uiLanguage: string
  ) {}

  /**
   * No engine can translate the pair.
   * @param pair - languages
   */
  unavailable(pair: LanguagePair): void {
    this.once(`unavailable:${keyOf(pair)}`, {
      kind: 'notice',
      notice: 'unavailable',
      from: languageName(pair.source, this.uiLanguage),
      to: languageName(pair.target, this.uiLanguage),
      source: languageNameInText(pair.source, this.uiLanguage),
      languages: targetLanguagesInText(this.uiLanguage)
    })
  }

  /** The language of the subtitles could not be told. */
  unknownLanguage(): void {
    this.once('unknown', { kind: 'notice', notice: 'unknown' })
  }

  /**
   * Follows the translator: the notice shows after {@link PAUSE_AFTER} failed batches in a row and
   * goes away once lines come back.
   * @param pair - languages being translated
   * @param failures - failed batches in a row
   */
  translator(pair: LanguagePair, failures: number): void {
    if (failures >= PAUSE_AFTER) {
      this.once(`paused:${keyOf(pair)}`, { kind: 'notice', notice: 'paused' })
      return
    }
    const current = this.card.current
    if (current.kind === 'notice' && current.notice === 'paused')
      this.card.show({ kind: 'hidden' })
  }

  /** The browser refused to speak: the viewer has not interacted with the page yet. */
  voiceBlocked(): void {
    this.once('voice-blocked', { kind: 'notice', notice: 'voice-blocked' })
  }

  /**
   * The system has no local voice for the language of the dub.
   * @param language - target language tag
   */
  noVoice(language: string): void {
    this.once(`no-voice:${language}`, {
      kind: 'notice',
      notice: 'no-voice',
      language: languageNameInText(language, this.uiLanguage)
    })
  }

  private once(key: string, state: CardState): void {
    if (this.shown.has(key) || this.card.current.kind !== 'hidden') return
    this.shown.add(key)
    this.card.show(state)
  }
}
