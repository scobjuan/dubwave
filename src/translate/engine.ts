/** Source and target language of a translation, as BCP 47 tags ("en", "es", "pt-BR"). */
export interface LanguagePair {
  source: string
  target: string
}

/**
 * Whether an engine can translate a pair: right now, after a one-time download, or not at all.
 * Same values as the browser Translator API (ADR 0027).
 */
export type Availability = 'available' | 'downloadable' | 'unavailable'

/**
 * A translation engine (ADR 0004): the browser Translator API, Bergamot, or the fake engine of
 * the e2e build. Engines run only in the translation host (ADR 0027).
 */
export interface TranslationEngine {
  /** Short stable name, reported with each result. */
  readonly id: string
  /**
   * Tells whether the engine can translate a pair.
   * @param pair - languages
   * @returns the availability
   */
  availability: (pair: LanguagePair) => Promise<Availability>
  /**
   * Translates a batch of lines, keeping their order.
   * @param pair - languages
   * @param texts - lines to translate (untrusted text)
   * @returns one translation per line
   */
  translate: (pair: LanguagePair, texts: readonly string[]) => Promise<string[]>
  /**
   * Engines that can download a pair inside the translation host (no click needed) say how many
   * bytes it takes. The browser engine has no such method: its download runs in the page, from
   * a click (ADR 0027).
   * @param pair - languages
   * @returns bytes still to download, or null when this engine cannot download the pair here
   */
  downloadSize?: (pair: LanguagePair) => Promise<number | null>
  /**
   * Downloads a pair inside the translation host; present with {@link downloadSize}.
   * @param pair - languages
   * @param onProgress - progress of the download, then of the check
   * @param signal - cancels the download
   * @returns a promise that settles once the pair is available
   */
  download?: (
    pair: LanguagePair,
    onProgress: (progress: DownloadProgress) => void,
    signal: AbortSignal
  ) => Promise<void>
}

/** Progress of a download in the translation host: bytes received, then the integrity check. */
export type DownloadProgress =
  { phase: 'download'; loaded: number; total: number } | { phase: 'check' }
