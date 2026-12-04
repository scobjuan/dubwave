import type { CardState } from '@/overlay/download-card'
import { languageName } from '@/shared/languages'
import type { LanguagePair } from '@/translate/engine'
import type { AvailabilityResponse } from '@/translate/messages'

/** The part of the download card the offer drives. */
export interface CardView {
  readonly current: CardState
  show: (state: CardState) => void
}

/** What the offer needs from the outside (replaced in tests). */
export interface OfferDeps {
  ask: (pair: LanguagePair) => Promise<AvailabilityResponse>
  /** Starts the download; called synchronously inside the click handler (ADR 0027). */
  download: (
    pair: LanguagePair,
    onProgress: (fraction: number) => void
  ) => Promise<void>
  /** Browser interface language, for the language names. */
  uiLanguage: string
}

const keyOf = (pair: LanguagePair): string => `${pair.source}>${pair.target}`

/**
 * Offers the one-time model download of a language pair on one video (approved download card,
 * ADR 0027): asks the translation host when the pair changes and shows the card only when the
 * pair needs a download. "Not now" hides it for that pair until the page reloads.
 */
export class DownloadOffer {
  private pair: LanguagePair | null = null
  private readonly dismissed = new Set<string>()
  private downloading = false

  /**
   * @param card - the layer's download card
   * @param deps - availability question, download and interface language
   */
  constructor(
    private readonly card: CardView,
    private readonly deps: OfferDeps
  ) {}

  /**
   * Follows the language pair of the video; null when Dubwave is off or the pair is unknown.
   * Asking again for the same pair does nothing.
   * @param pair - source and target, or null
   * @returns a promise that settles once the card is up to date
   */
  async update(pair: LanguagePair | null): Promise<void> {
    const usable = pair && pair.source !== pair.target ? pair : null
    if (usable && this.pair && keyOf(usable) === keyOf(this.pair)) return
    this.pair = usable
    if (!usable) {
      // Dubwave turned off or the pair is unknown: no card at all (a download keeps going).
      this.card.show({ kind: 'hidden' })
      return
    }
    if (this.downloading) return
    if (this.dismissed.has(keyOf(usable))) {
      this.hideOffer()
      return
    }
    const answer = await this.deps.ask(usable)
    // The pair may have changed, or a download started, while the host answered.
    if (this.pair !== usable || this.isDownloading()) return
    if (answer.ok && answer.availability === 'downloadable')
      this.card.show({ kind: 'ask', ...this.names(usable) })
    else this.hideOffer()
  }

  /** Download or Try again clicked. Must run inside the click handler (user gesture). */
  download(): void {
    const pair = this.pair
    if (!pair || this.downloading) return
    this.downloading = true
    const names = this.names(pair)
    this.card.show({ kind: 'downloading', ...names, fraction: 0 })
    this.deps
      .download(pair, (fraction) => {
        if (this.downloading && this.pair)
          this.card.show({ kind: 'downloading', ...names, fraction })
      })
      .then(
        () => {
          // Turned off meanwhile: the model is kept, there is just nothing to say.
          this.card.show(this.pair ? { kind: 'ready' } : { kind: 'hidden' })
        },
        () => {
          this.card.show(this.pair ? { kind: 'failed' } : { kind: 'hidden' })
        }
      )
      .finally(() => {
        this.downloading = false
      })
  }

  /** "Not now" clicked: hide the card for this pair until the page reloads. */
  dismiss(): void {
    if (this.pair) this.dismissed.add(keyOf(this.pair))
    this.card.show({ kind: 'hidden' })
  }

  private isDownloading(): boolean {
    return this.downloading
  }

  private hideOffer(): void {
    const kind = this.card.current.kind
    if (kind === 'ask' || kind === 'failed') this.card.show({ kind: 'hidden' })
  }

  private names(pair: LanguagePair): { from: string; to: string } {
    return {
      from: languageName(pair.source, this.deps.uiLanguage),
      to: languageName(pair.target, this.deps.uiLanguage)
    }
  }
}
