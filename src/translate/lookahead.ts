import type { LanguagePair } from './engine'
import { MAX_TEXT, type TranslateResponse } from './messages'

/** How far ahead of playback subtitles are translated, in seconds (PLAN.md section 3). */
export const LOOKAHEAD_S = 30

/** Most lines in one request: small batches bring the first lines quickly. */
export const BATCH_LINES = 8

/** First pause after a failed batch; it doubles on each failure up to {@link MAX_RETRY_MS}. */
export const RETRY_MS = 2000

/** Longest pause between retries of a failing host. */
export const MAX_RETRY_MS = 30_000

/** Sends one batch to the translation host (`translateLines` in production). */
export type TranslateFn = (
  pair: LanguagePair,
  texts: readonly string[]
) => Promise<TranslateResponse>

/**
 * What the lookahead is doing: `idle` (nothing to translate or no pair), `translating`,
 * `unavailable` (the host cannot translate the pair: waiting for a download) or `retrying`
 * (the last batch failed).
 */
export type LookaheadState = 'idle' | 'translating' | 'unavailable' | 'retrying'

/** Timer functions, replaced in tests. */
export interface Timers {
  set: (callback: () => void, ms: number) => unknown
  clear: (handle: unknown) => void
}

const REAL_TIMERS: Timers = {
  set: (callback, ms) => setTimeout(callback, ms),
  clear: (handle) => {
    clearTimeout(handle as ReturnType<typeof setTimeout>)
  }
}

const keyOf = (pair: LanguagePair): string => `${pair.source}>${pair.target}`

/** A cue's lines are one sentence or two: the engine gets them as one line. */
const asLine = (text: string): string => text.replace(/\n/g, ' ')

/**
 * Translates the subtitles of one video ahead of playback (PLAN.md section 3). The session says
 * which cue texts it wants, nearest first, every time playback moves; the lookahead sends them to
 * the translation host in small batches, one batch at a time, and keeps the translations in
 * memory for the current language pair. Wanting a new list replaces the queue, so after a seek
 * the new position comes first. Subtitle text is untrusted and never logged.
 */
export class Lookahead {
  private pair: LanguagePair | null = null
  private readonly done = new Map<string, string>()
  private readonly skipped = new Set<string>()
  private queue: string[] = []
  private inFlight = new Set<string>()
  private paused = false
  private retryMs = 0
  private failed = 0
  private timer: unknown = null
  private generation = 0

  /**
   * @param translate - sends a batch to the translation host
   * @param onTranslated - called after a batch arrives or fails, so the current line and the
   *   translator notice can be redrawn
   * @param timers - retry timer (replaced in tests)
   */
  constructor(
    private readonly translate: TranslateFn,
    private readonly onTranslated: () => void,
    private readonly timers: Timers = REAL_TIMERS
  ) {}

  /** What the lookahead is doing now. */
  get state(): LookaheadState {
    if (!this.pair) return 'idle'
    if (this.paused) return 'unavailable'
    if (this.timer !== null) return 'retrying'
    return this.inFlight.size > 0 || this.queue.length > 0
      ? 'translating'
      : 'idle'
  }

  /** Batches the host failed in a row (an answer, or `resume`, starts the count again). */
  get failures(): number {
    return this.failed
  }

  /**
   * Follows the language pair; a new pair forgets every translation, null stops.
   * @param pair - source and target, or null when there is nothing to translate
   */
  setPair(pair: LanguagePair | null): void {
    if (pair && this.pair && keyOf(pair) === keyOf(this.pair)) return
    this.generation++
    this.pair = pair
    this.done.clear()
    this.skipped.clear()
    this.queue = []
    this.inFlight = new Set()
    this.paused = false
    this.failed = 0
    this.stopRetry()
  }

  /**
   * Tries again after the host said the pair was unavailable (the model download finished, or
   * Dubwave was turned on again).
   */
  resume(): void {
    this.paused = false
    this.stopRetry()
    this.pump()
  }

  /**
   * Sets what to translate next, nearest first; texts already translated or on their way are left
   * out. An empty list stops sending.
   * @param texts - cue texts, in the order they will be needed
   */
  want(texts: readonly string[]): void {
    const queue: string[] = []
    const seen = new Set<string>()
    for (const text of texts) {
      if (text === '' || seen.has(text)) continue
      seen.add(text)
      if (this.done.has(text) || this.inFlight.has(text)) continue
      if (this.skipped.has(text)) continue
      if (text.length > MAX_TEXT) {
        // The host rejects such a line: it stays in the original language.
        this.skipped.add(text)
        continue
      }
      queue.push(text)
    }
    this.queue = queue
    this.pump()
  }

  /**
   * The translation of a cue text, when it has arrived.
   * @param text - cue text
   * @returns the translation, or undefined
   */
  get(text: string): string | undefined {
    return this.done.get(text)
  }

  private pump(): void {
    const pair = this.pair
    if (!pair || this.paused || this.timer !== null) return
    if (this.inFlight.size > 0 || this.queue.length === 0) return
    const batch = this.queue.splice(0, BATCH_LINES)
    this.inFlight = new Set(batch)
    const generation = this.generation
    void this.translate(pair, batch.map(asLine)).then((answer) => {
      if (generation !== this.generation) return
      this.inFlight = new Set()
      this.settle(batch, answer)
    })
  }

  private settle(batch: string[], answer: TranslateResponse): void {
    if (answer.ok) {
      batch.forEach((text, index) => {
        this.done.set(text, answer.texts[index] ?? text)
      })
      this.retryMs = 0
      this.failed = 0
      this.onTranslated()
      this.pump()
      return
    }
    if (answer.error === 'invalid') {
      // Lines the host refuses stay in the original language; the rest goes on.
      for (const text of batch) this.skipped.add(text)
      this.pump()
      return
    }
    // Keep the batch first in line for the next try.
    this.queue = [
      ...batch,
      ...this.queue.filter((text) => !batch.includes(text))
    ]
    if (answer.error === 'unavailable') {
      this.paused = true
      return
    }
    this.failed += 1
    this.onTranslated()
    this.retryMs = Math.min(
      this.retryMs === 0 ? RETRY_MS : this.retryMs * 2,
      MAX_RETRY_MS
    )
    this.timer = this.timers.set(() => {
      this.timer = null
      this.pump()
    }, this.retryMs)
  }

  private stopRetry(): void {
    if (this.timer !== null) this.timers.clear(this.timer)
    this.timer = null
    this.retryMs = 0
  }
}
