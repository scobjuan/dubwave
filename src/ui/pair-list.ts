import { formatMegabytes } from '@/shared/format'
import { t } from '@/shared/i18n'
import { languageName, TARGET_LANGUAGES } from '@/shared/languages'
import type { StorageAction } from '@/translate/client'
import type { DownloadFn } from '@/translate/download'
import type { LanguagePair } from '@/translate/engine'
import type {
  AvailabilityResponse,
  DownloadPlan,
  StorageInfo,
  StorageResponse
} from '@/translate/messages'

/**
 * State of one language pair in the settings page (approved design, `translation-states.html`):
 * ready with the browser translator or a stored local model, a download to offer, a download
 * running or being checked, a failed download, or no translator at all.
 */
export type PairRow =
  | { kind: 'loading' }
  | { kind: 'ready'; localBytes: number | null }
  | { kind: 'download'; plan: DownloadPlan }
  | { kind: 'downloading'; plan: DownloadPlan; loaded: number; total: number }
  | { kind: 'checking' }
  | { kind: 'failed'; plan: DownloadPlan }
  | { kind: 'unavailable' }

/** What the list needs from the outside (replaced in tests). */
export interface PairListDeps {
  ask: (pair: LanguagePair) => Promise<AvailabilityResponse>
  storage: (action: StorageAction) => Promise<StorageResponse>
  download: DownloadFn
}

/**
 * Every ordered pair of the languages Dubwave translates (ADR 0011).
 * @param languages - language tags
 * @returns the pairs, source by source
 */
export function pairsOf(
  languages: readonly string[] = TARGET_LANGUAGES
): LanguagePair[] {
  return languages.flatMap((source) =>
    languages
      .filter((target) => target !== source)
      .map((target) => ({ source, target }))
  )
}

const keyOf = (pair: LanguagePair): string => `${pair.source}>${pair.target}`

const sameLanguages = (a: LanguagePair, b: LanguagePair): boolean =>
  a.source === b.source && a.target === b.target

/**
 * The row of a pair from the host's answers.
 * @param answer - availability of the pair
 * @param info - what the host keeps, or null when it could not be read
 * @param pair - languages
 * @returns the row
 */
export function rowOf(
  answer: AvailabilityResponse,
  info: StorageInfo | null,
  pair: LanguagePair
): PairRow {
  if (!answer.ok || answer.availability === 'unavailable')
    return { kind: 'unavailable' }
  if (answer.availability === 'downloadable')
    return { kind: 'download', plan: answer.download ?? { where: 'page' } }
  const local = info?.models.find((model) => sameLanguages(model.pair, pair))
  return { kind: 'ready', localBytes: local?.bytes ?? null }
}

/**
 * The language pairs and saved translations of the settings page. Framework-free, so the page
 * component only renders it.
 */
export class PairList {
  /** The pairs shown, in order. */
  readonly pairs: readonly LanguagePair[]
  private readonly rows = new Map<string, PairRow>()
  private readonly running = new Map<string, AbortController>()
  private stored: StorageInfo | null = null

  /**
   * @param deps - host questions and downloads
   * @param onChange - called after every change, to render again
   * @param pairs - pairs to show
   */
  constructor(
    private readonly deps: PairListDeps,
    private readonly onChange: () => void,
    pairs: readonly LanguagePair[] = pairsOf()
  ) {
    this.pairs = pairs
  }

  /**
   * @param pair - languages
   * @returns the row of the pair
   */
  row(pair: LanguagePair): PairRow {
    return this.rows.get(keyOf(pair)) ?? { kind: 'loading' }
  }

  /** What the host keeps on the device, or null until it is known. */
  get info(): StorageInfo | null {
    return this.stored
  }

  /**
   * Reads every pair and the storage again; rows with a download running keep their state.
   * @returns a promise that settles once the rows are up to date
   */
  async refresh(): Promise<void> {
    const answer = await this.deps.storage({ action: 'info' })
    this.stored = answer.ok ? answer.info : null
    await Promise.all(this.pairs.map((pair) => this.refreshPair(pair)))
    this.onChange()
  }

  /**
   * Starts the download of a pair. Call it from the click handler: a browser model download
   * needs the click (ADR 0027).
   * @param pair - languages
   */
  download(pair: LanguagePair): void {
    const row = this.row(pair)
    if (row.kind !== 'download' && row.kind !== 'failed') return
    const { plan } = row
    const controller = new AbortController()
    const key = keyOf(pair)
    this.running.set(key, controller)
    const total = plan.where === 'host' ? plan.bytes : 1
    this.set(pair, { kind: 'downloading', plan, loaded: 0, total })
    this.deps
      .download(
        pair,
        plan,
        (progress) => {
          if (controller.signal.aborted) return
          this.set(
            pair,
            progress.phase === 'check'
              ? { kind: 'checking' }
              : {
                  kind: 'downloading',
                  plan,
                  loaded: progress.loaded,
                  total: progress.total
                }
          )
        },
        controller.signal
      )
      .then(
        () => {
          this.running.delete(key)
          return this.refresh()
        },
        () => {
          this.running.delete(key)
          if (controller.signal.aborted) return this.refresh()
          this.set(pair, { kind: 'failed', plan })
          return undefined
        }
      )
      .catch(() => undefined)
  }

  /**
   * Cancels the running download of a pair (local models only: the browser's own download cannot
   * be stopped).
   * @param pair - languages
   */
  cancel(pair: LanguagePair): void {
    this.running.get(keyOf(pair))?.abort()
  }

  /**
   * Deletes the local model of a pair.
   * @param pair - languages
   * @returns a promise that settles once the list is up to date
   */
  async remove(pair: LanguagePair): Promise<void> {
    await this.deps.storage({ action: 'remove', pair })
    await this.refresh()
  }

  /**
   * Deletes the saved translations.
   * @returns a promise that settles once the list is up to date
   */
  async clear(): Promise<void> {
    const answer = await this.deps.storage({ action: 'clear' })
    if (answer.ok) this.stored = answer.info
    this.onChange()
  }

  private async refreshPair(pair: LanguagePair): Promise<void> {
    if (this.running.has(keyOf(pair))) return
    const answer = await this.deps.ask(pair)
    this.rows.set(keyOf(pair), rowOf(answer, this.stored, pair))
  }

  private set(pair: LanguagePair, row: PairRow): void {
    this.rows.set(keyOf(pair), row)
    this.onChange()
  }
}

/** What a row button does. */
export type RowAction = 'download' | 'cancel' | 'remove'

/** How a row reads on the page: text, badge, button and progress. */
export interface RowView {
  name: string
  detail: string
  danger: boolean
  badge: string | null
  badgeOff: boolean
  action: RowAction | null
  actionText: string
  actionLabel: string
  primary: boolean
  /** Progress in percent, or null without a bar. */
  progress: number | null
  checking: boolean
}

const percent = (loaded: number, total: number): number =>
  total > 0 ? Math.min(100, Math.round((loaded / total) * 100)) : 0

/**
 * The text, badge, button and progress of a row (approved design, `translation-states.html`).
 * @param row - state of the pair
 * @param pair - languages
 * @param language - browser interface language, for names and numbers
 * @returns the view of the row
 */
export function describeRow(
  row: PairRow,
  pair: LanguagePair,
  language: string
): RowView {
  const names = [
    languageName(pair.source, language),
    languageName(pair.target, language)
  ]
  const mb = (bytes: number, decimals = 0): string =>
    formatMegabytes(bytes, language, decimals)
  const view: RowView = {
    name: t('pairName', names),
    detail: '',
    danger: false,
    badge: null,
    badgeOff: false,
    action: null,
    actionText: '',
    actionLabel: '',
    primary: false,
    progress: null,
    checking: false
  }
  const button = (action: RowAction): Partial<RowView> => {
    const text = {
      download: [t('dlDownload'), t('pairDownloadLabel', names)],
      cancel: [t('dlCancel'), t('pairCancelLabel', names)],
      remove: [t('pairRemove'), t('pairRemoveLabel', names)]
    }[action]
    const [actionText = '', actionLabel = ''] = text
    return { action, actionText, actionLabel }
  }
  switch (row.kind) {
    case 'loading':
      return { ...view, detail: t('pairLoading') }
    case 'unavailable':
      return {
        ...view,
        detail: t('pairUnavailable'),
        badge: t('badgeUnavailable'),
        badgeOff: true
      }
    case 'ready':
      return row.localBytes === null
        ? { ...view, detail: t('pairBrowser'), badge: t('badgeReady') }
        : {
            ...view,
            detail: t('pairLocalStored', mb(row.localBytes)),
            badge: t('badgeReady'),
            ...button('remove')
          }
    case 'download':
      return {
        ...view,
        detail:
          row.plan.where === 'host'
            ? t('pairLocalDownload', mb(row.plan.bytes))
            : t('pairBrowserDownload'),
        primary: true,
        ...button('download')
      }
    case 'downloading':
      return {
        ...view,
        detail:
          row.plan.where === 'host'
            ? t('pairDownloadingMb', [mb(row.loaded, 1), mb(row.total)])
            : t(
                'pairDownloadingPercent',
                String(percent(row.loaded, row.total))
              ),
        progress: percent(row.loaded, row.total),
        ...(row.plan.where === 'host' ? button('cancel') : {})
      }
    case 'checking':
      return { ...view, detail: t('dlChecking'), checking: true }
    case 'failed':
      return {
        ...view,
        detail: t('pairFailed'),
        danger: true,
        ...button('download'),
        actionText: t('dlRetry'),
        actionLabel: t('pairRetryLabel', names)
      }
  }
}
