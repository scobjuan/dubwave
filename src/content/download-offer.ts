import type { CardState } from '@/overlay/download-card'
import { languageName } from '@/shared/languages'
import type { DownloadProgress, LanguagePair } from '@/translate/engine'
import type { AvailabilityResponse, DownloadPlan } from '@/translate/messages'

/** The part of the download card the offer drives. */
export interface CardView {
  readonly current: CardState
  show: (state: CardState) => void
}

/** What the offer needs from the outside (replaced in tests). */
export interface OfferDeps {
  ask: (pair: LanguagePair) => Promise<AvailabilityResponse>
  /**
   * Starts the download the plan names. Called synchronously inside the click handler: a page
   * download needs the click (ADR 0027). Page downloads report `loaded` as a fraction of a
   * `total` of 1.
   */
  download: (
    pair: LanguagePair,
    plan: DownloadPlan,
    onProgress: (progress: DownloadProgress) => void,
    signal: AbortSignal
  ) => Promise<void>
  /** Browser interface language, for language names and numbers. */
  uiLanguage: string
}

const keyOf = (pair: LanguagePair): string => `${pair.source}>${pair.target}`

/**
 * Formats a byte count in megabytes (10^6 bytes, as browsers show downloads).
 * @param bytes - byte count
 * @param language - interface language
 * @param decimals - digits after the decimal separator
 * @returns the number, without unit
 */
export function formatMegabytes(
  bytes: number,
  language: string,
  decimals: number
): string {
  const options = {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  }
  try {
    return new Intl.NumberFormat(language, options).format(bytes / 1e6)
  } catch {
    // An unknown language tag: fall back to the default locale.
    return new Intl.NumberFormat(undefined, options).format(bytes / 1e6)
  }
}

/**
 * Offers the one-time model download of a language pair on one video (approved download card,
 * ADR 0027, ADR 0028): asks the translation host when the pair changes and shows the card only
 * when the pair needs a download. "Not now" hides it for that pair until the page reloads; a
 * local model download (in the host) shows its size and can be cancelled.
 */
export class DownloadOffer {
  private pair: LanguagePair | null = null
  private plan: DownloadPlan = { where: 'page' }
  private readonly dismissed = new Set<string>()
  private running: AbortController | null = null

  /**
   * @param card - the layer's download card
   * @param deps - availability question, download and interface language
   * @param onReady - called once a download finished and the pair can be translated
   */
  constructor(
    private readonly card: CardView,
    private readonly deps: OfferDeps,
    private readonly onReady: () => void = () => undefined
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
    if (this.running) return
    if (this.dismissed.has(keyOf(usable))) {
      this.hideOffer()
      return
    }
    const answer = await this.deps.ask(usable)
    // The pair may have changed, or a download started, while the host answered.
    if (this.pair !== usable || this.isRunning()) return
    if (answer.ok && answer.availability === 'downloadable') {
      this.plan = answer.download ?? { where: 'page' }
      this.card.show(this.askState(usable))
    } else this.hideOffer()
  }

  /** Download or Try again clicked. Must run inside the click handler (user gesture). */
  download(): void {
    const pair = this.pair
    if (!pair || this.running) return
    const controller = new AbortController()
    this.running = controller
    const { signal } = controller
    const plan = this.plan
    const names = this.names(pair)
    const sizes = (loaded: number, total: number) =>
      plan.where === 'host'
        ? {
            sizes: {
              loaded: formatMegabytes(loaded, this.deps.uiLanguage, 1),
              total: formatMegabytes(total, this.deps.uiLanguage, 0)
            }
          }
        : {}
    const total = plan.where === 'host' ? plan.bytes : 1
    this.card.show({
      kind: 'downloading',
      ...names,
      fraction: 0,
      ...sizes(0, total)
    })
    this.deps
      .download(
        pair,
        plan,
        (progress) => {
          if (signal.aborted || !this.pair) return
          if (progress.phase === 'check') {
            this.card.show({ kind: 'checking' })
            return
          }
          const fraction = progress.total ? progress.loaded / progress.total : 0
          this.card.show({
            kind: 'downloading',
            ...names,
            fraction,
            ...sizes(progress.loaded, progress.total)
          })
        },
        signal
      )
      .then(
        () => {
          if (!this.settle(controller)) return
          // Turned off meanwhile: the model is kept, there is just nothing to say.
          this.card.show(this.pair ? { kind: 'ready' } : { kind: 'hidden' })
          this.onReady()
        },
        () => {
          // A cancelled download was settled by `cancel`, so this is a real failure.
          if (!this.settle(controller)) return
          this.card.show(this.pair ? { kind: 'failed' } : { kind: 'hidden' })
        }
      )
  }

  /** Cancel clicked during a local model download: stop it and offer it again. */
  cancel(): void {
    const controller = this.running
    if (!controller || !this.pair) return
    controller.abort()
    this.running = null
    this.card.show(this.askState(this.pair))
  }

  /** "Not now" clicked: hide the card for this pair until the page reloads. */
  dismiss(): void {
    if (this.pair) this.dismissed.add(keyOf(this.pair))
    this.card.show({ kind: 'hidden' })
  }

  /**
   * Ends a download; false when a newer download replaced it (its outcome is not shown).
   * @param controller - the download's controller
   * @returns true when this download is the current one
   */
  private settle(controller: AbortController): boolean {
    if (this.running !== controller) return false
    this.running = null
    return true
  }

  private askState(pair: LanguagePair): CardState {
    const names = this.names(pair)
    return this.plan.where === 'host'
      ? {
          kind: 'ask',
          ...names,
          size: formatMegabytes(this.plan.bytes, this.deps.uiLanguage, 0)
        }
      : { kind: 'ask', ...names }
  }

  private isRunning(): boolean {
    return this.running !== null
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
