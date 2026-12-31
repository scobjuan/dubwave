import type { CardState } from '@/overlay/download-card'
import { formatMegabytes } from '@/shared/format'
import { languageName } from '@/shared/languages'
import { HostDownloadError } from '@/translate/client'
import type { VideoDownloadFn } from '@/translate/download'
import type { LanguagePair } from '@/translate/engine'
import type { AvailabilityResponse, DownloadPlan } from '@/translate/messages'

/** The part of the download card the offer drives. */
export interface CardView {
  readonly current: CardState
  show: (state: CardState) => void
}

/** What the offer needs from the outside (replaced in tests). */
export interface OfferDeps {
  ask: (pair: LanguagePair) => Promise<AvailabilityResponse>
  /** Starts the download the plan names, from the click handler. */
  download: VideoDownloadFn
  /** Browser interface language, for language names and numbers. */
  uiLanguage: string
}

const keyOf = (pair: LanguagePair): string => `${pair.source}>${pair.target}`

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
   * @param onUnavailable - called when no engine can translate the pair (the notice)
   */
  constructor(
    private readonly card: CardView,
    private readonly deps: OfferDeps,
    private readonly onReady: () => void = () => undefined,
    private readonly onUnavailable: (pair: LanguagePair) => void = () =>
      undefined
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
      return
    }
    this.hideOffer()
    if (answer.ok && answer.availability === 'unavailable')
      this.onUnavailable(usable)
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
          if (progress.phase === 'waiting') {
            this.card.show({ kind: 'waiting', ...names })
            return
          }
          const fraction = progress.total ? progress.loaded / progress.total : 0
          this.card.show({
            kind: 'downloading',
            ...names,
            fraction,
            ...sizes(progress.loaded, progress.total || total)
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
        (error: unknown) => {
          // A download cancelled here was settled by `cancel`. One cancelled elsewhere (the
          // download window closed, ADR 0034) offers the download again; the rest failed.
          if (!this.settle(controller)) return
          if (!this.pair) this.card.show({ kind: 'hidden' })
          else if (
            error instanceof HostDownloadError &&
            error.reason === 'cancelled'
          )
            this.card.show(this.askState(this.pair))
          else this.card.show({ kind: 'failed' })
        }
      )
  }

  /** Cancel clicked during a download: stop it (or close its window) and offer it again. */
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
