import type { Availability, LanguagePair, TranslationEngine } from './engine'

/** One translator of the browser Translator API, bound to a language pair. */
export interface BrowserTranslator {
  translate: (text: string) => Promise<string>
  destroy?: () => void
}

/** Download progress events of the browser Translator API (`loaded` goes from 0 to 1). */
export interface DownloadMonitor {
  addEventListener: (
    type: 'downloadprogress',
    listener: (event: { loaded: number }) => void
  ) => void
}

/** Options the browser Translator API takes. */
interface TranslatorOptions {
  sourceLanguage: string
  targetLanguage: string
  monitor?: (monitor: DownloadMonitor) => void
  signal?: AbortSignal
}

/** The parts of the browser Translator API (`globalThis.Translator`) that Dubwave uses. */
export interface TranslatorApi {
  availability: (options: TranslatorOptions) => Promise<string>
  create: (options: TranslatorOptions) => Promise<BrowserTranslator>
}

/**
 * Tells whether the browser is Brave (`navigator.brave`, present in pages, workers and extension
 * pages). Brave lists the Translator API and calls every pair `downloadable`, but its component
 * updater never delivers Chrome's translation component: `create()` always fails (ADR 0037).
 * @param scope - global object to look in
 * @returns true in Brave
 */
const isBrave = (scope: object): boolean =>
  (scope as { navigator?: { brave?: unknown } }).navigator?.brave !== undefined

/**
 * Finds the browser Translator API (Chromium; Firefox has none). Brave's is left out: it can
 * never download a model, so Dubwave's own engine serves Brave (ADR 0037).
 * @param scope - global object to look in
 * @returns the API, or undefined
 */
export function translatorApi(
  scope: object = globalThis
): TranslatorApi | undefined {
  if (isBrave(scope)) return undefined
  const api = (scope as { Translator?: Partial<TranslatorApi> }).Translator
  return typeof api?.availability === 'function' &&
    typeof api.create === 'function'
    ? (api as TranslatorApi)
    : undefined
}

const toOptions = (pair: LanguagePair): TranslatorOptions => ({
  sourceLanguage: pair.source,
  targetLanguage: pair.target
})

/**
 * Maps the browser's answer to Dubwave's: a pair that is still downloading is not ready yet.
 * @param value - `available`, `downloadable`, `downloading` or `unavailable`
 * @returns the availability
 */
export function toAvailability(value: string): Availability {
  if (value === 'available') return 'available'
  if (value === 'downloadable' || value === 'downloading') return 'downloadable'
  return 'unavailable'
}

/**
 * Engine backed by the browser Translator API (ADR 0004, ADR 0027). It never starts a model
 * download: that needs a click, see {@link downloadPair}.
 */
export class BrowserTranslatorEngine implements TranslationEngine {
  readonly id = 'browser'
  private readonly translators = new Map<string, Promise<BrowserTranslator>>()

  /**
   * @param api - returns the browser Translator API, if any
   */
  constructor(
    private readonly api: () => TranslatorApi | undefined = translatorApi
  ) {}

  /**
   * @param pair - languages
   * @returns the availability; `unavailable` without the API or when it fails
   */
  async availability(pair: LanguagePair): Promise<Availability> {
    const api = this.api()
    if (!api) return 'unavailable'
    try {
      return toAvailability(await api.availability(toOptions(pair)))
    } catch {
      return 'unavailable'
    }
  }

  /**
   * Translates line by line with one translator per pair, created on first use. Blank lines are
   * kept as they are.
   * @param pair - languages
   * @param texts - lines
   * @returns one translation per line
   */
  async translate(
    pair: LanguagePair,
    texts: readonly string[]
  ): Promise<string[]> {
    const api = this.api()
    if (!api) throw new Error('No browser translator')
    const key = `${pair.source}>${pair.target}`
    let pending = this.translators.get(key)
    if (!pending) {
      pending = api.create(toOptions(pair))
      this.translators.set(key, pending)
    }
    try {
      const translator = await pending
      const results: string[] = []
      for (const text of texts)
        results.push(text.trim() ? await translator.translate(text) : text)
      return results
    } catch (error) {
      // Forget a translator that failed, so the next batch creates a fresh one.
      if (this.translators.get(key) === pending) this.translators.delete(key)
      throw error
    }
  }

  /** Forgets every translator (a batch never answered); each is destroyed once it exists. */
  reset(): void {
    const pending = [...this.translators.values()]
    this.translators.clear()
    for (const translator of pending)
      void translator.then(
        (created) => {
          created.destroy?.()
        },
        () => undefined
      )
  }
}

/** Options of {@link downloadPair}. */
export interface DownloadOptions {
  api?: TranslatorApi | undefined
  /** Extra attempts after `NotSupportedError` (browser still starting, ADR 0027). */
  retries?: number
  /** Pause between attempts; all of them must fit in the click's activation window. */
  delayMs?: number
  /** Stops the download (a stalled download, ADR 0038). */
  signal?: AbortSignal
}

const isNotSupported = (error: unknown): boolean =>
  error instanceof Error && error.name === 'NotSupportedError'

const pause = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Downloads the browser model of a pair. Call it directly from a click handler (a content script
 * or an extension page): the browser refuses the first download without a click (ADR 0027).
 * @param pair - languages
 * @param onProgress - receives the downloaded fraction, from 0 to 1
 * @param options - API, retries and pause (defaults: the global API, 2 retries, 1 s)
 * @returns a promise that settles when the model is ready; rejects when it cannot be downloaded
 */
export async function downloadPair(
  pair: LanguagePair,
  onProgress: (fraction: number) => void,
  options: DownloadOptions = {}
): Promise<void> {
  const api = 'api' in options ? options.api : translatorApi()
  const { retries = 2, delayMs = 1000, signal } = options
  if (!api) throw new Error('No browser translator')
  for (let attempt = 0; ; attempt++) {
    try {
      const translator = await api.create({
        ...toOptions(pair),
        ...(signal ? { signal } : {}),
        monitor(monitor) {
          monitor.addEventListener('downloadprogress', (event) => {
            onProgress(Math.min(1, Math.max(0, event.loaded)))
          })
        }
      })
      translator.destroy?.()
      return
    } catch (error) {
      if (!isNotSupported(error) || attempt >= retries || signal?.aborted)
        throw error
      await pause(delayMs)
    }
  }
}
