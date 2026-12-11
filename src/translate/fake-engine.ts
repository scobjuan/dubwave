import type {
  Availability,
  DownloadProgress,
  LanguagePair,
  TranslationEngine
} from './engine'

/** Source language that the fake engine treats as needing a page download (browser API). */
export const FAKE_DOWNLOADABLE_SOURCE = 'es'

/** Source language that the fake engine downloads inside the host, like Bergamot. */
export const FAKE_HOST_SOURCE = 'fr'

/** Source language that no fake engine handles, for the "not available yet" notice. */
export const FAKE_UNAVAILABLE_SOURCE = 'ja'

/** Size the fake host download reports, close to a real Bergamot pair. */
export const FAKE_HOST_BYTES = 24_122_452

/** Steps and pause of the fake host download: slow enough for a test to see and cancel it. */
const STEPS = 4
const STEP_MS = 400

const pause = (ms: number, signal: AbortSignal): Promise<void> =>
  new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new Error('Cancelled'))
      return
    }
    const timer = setTimeout(resolve, ms)
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer)
        reject(new Error('Cancelled'))
      },
      { once: true }
    )
  })

/**
 * Deterministic engine for the e2e build (ADR 0027): prefixes each line with the target
 * language, so tests can tell translated text from the original without downloading models.
 * Pairs from Spanish report `downloadable` through the page (the browser API path); pairs from
 * French download inside the host (the Bergamot path), in a few timed steps. Pairs from Japanese
 * are unavailable.
 */
export class FakeEngine implements TranslationEngine {
  readonly id = 'fake'
  private readonly stored = new Set<string>()

  /**
   * @param stepMs - pause between fake download steps
   */
  constructor(private readonly stepMs = STEP_MS) {}

  /**
   * @param pair - languages
   * @returns `unavailable` for one language and from Japanese, `downloadable` from Spanish and
   *   from French until
   *   downloaded, else `available`
   */
  availability(pair: LanguagePair): Promise<Availability> {
    if (pair.source === pair.target || pair.source === FAKE_UNAVAILABLE_SOURCE)
      return Promise.resolve('unavailable')
    const pending =
      pair.source === FAKE_DOWNLOADABLE_SOURCE ||
      (pair.source === FAKE_HOST_SOURCE && !this.stored.has(pair.target))
    return Promise.resolve(pending ? 'downloadable' : 'available')
  }

  /**
   * @param pair - languages
   * @returns the fake size for French pairs, null for the others (page downloads)
   */
  downloadSize(pair: LanguagePair): Promise<number | null> {
    return Promise.resolve(
      pair.source === FAKE_HOST_SOURCE ? FAKE_HOST_BYTES : null
    )
  }

  /**
   * Simulates a host download: progress in steps, a check, then the pair is available.
   * @param pair - languages
   * @param onProgress - bytes received, then the check
   * @param signal - cancels the download
   * @returns a promise that settles when done; rejects when cancelled
   */
  async download(
    pair: LanguagePair,
    onProgress: (progress: DownloadProgress) => void,
    signal: AbortSignal
  ): Promise<void> {
    for (let step = 0; step <= STEPS; step++) {
      onProgress({
        phase: 'download',
        loaded: Math.round((FAKE_HOST_BYTES * step) / STEPS),
        total: FAKE_HOST_BYTES
      })
      await pause(this.stepMs, signal)
    }
    onProgress({ phase: 'check' })
    await pause(this.stepMs, signal)
    this.stored.add(pair.target)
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
