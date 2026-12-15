import type { FollowProgress } from '@/translate/client'
import type { DownloadProgress, LanguagePair } from '@/translate/engine'
import type { DownloadStatus } from '@/translate/messages'
import { parsePair } from '@/translate/messages'

/** How long the window shows "Ready" before it closes by itself. */
export const CLOSE_MS = 1500

/** Parts a window download reports its progress in (the background's `WINDOW_PARTS`). */
export const PARTS = 1000

/**
 * A browser download whose progress has not changed for this long is stopped and shown as
 * failed, with Dubwave's own translator offered instead (ADR 0038). Chrome can report nothing
 * for a while when it first fetches its translation component, so the limit is generous.
 */
export const STALL_MS = 120_000

/** The window waits for its click: before the first try, and again after a failure. */
const WAITING: DownloadStatus = { state: 'waiting' }

/** What the download window shows. `sizes`: bytes so far and in all, for Dubwave's own model. */
export type WindowState =
  | { kind: 'ask' }
  | {
      kind: 'downloading'
      fraction: number
      sizes?: { loaded: number; total: number }
    }
  | { kind: 'checking' }
  | { kind: 'ready' }
  | { kind: 'failed' }

/** What the window needs from the outside (replaced in tests). */
export interface WindowDeps {
  /** Downloads the browser model of a pair; must start inside the click handler. */
  download: (
    pair: LanguagePair,
    onProgress: (fraction: number) => void,
    signal: AbortSignal
  ) => Promise<void>
  /** Downloads Dubwave's own model of the pair in the translation host (ADR 0038). */
  ownDownload: (
    pair: LanguagePair,
    onProgress: (progress: FollowProgress) => void,
    signal: AbortSignal
  ) => Promise<void>
  /** Tells the background how the download goes. */
  report: (status: DownloadStatus) => void
  /** Closes the window. */
  close: () => void
  setTimeout: (run: () => void, ms: number) => unknown
  clearTimeout: (handle: unknown) => void
}

/**
 * Reads the pair of the window from its URL (`?from=en&to=es`), set by the background.
 * @param search - `location.search`
 * @returns the pair, or null when the URL does not name a valid one
 */
export function pairFromQuery(search: string): LanguagePair | null {
  const query = new URLSearchParams(search)
  const source = query.get('from')
  const target = query.get('to')
  if (source === null || target === null || source === target) return null
  return parsePair({ source, target })
}

/**
 * The download of one pair in the download window (ADR 0034, ADR 0038): Download starts the
 * browser's download from the click, progress and the outcome go to the background, and the
 * window closes once the model is ready. A browser download that fails or stalls can be replaced
 * by Dubwave's own model, downloaded in the translation host.
 */
export class WindowDownload {
  private current: WindowState = { kind: 'ask' }
  private running: AbortController | null = null
  private stallTimer: unknown = null

  /**
   * @param pair - languages of the window
   * @param deps - downloads, report, close and timers
   * @param onChange - called after each change of {@link state}
   */
  constructor(
    readonly pair: LanguagePair,
    private readonly deps: WindowDeps,
    private readonly onChange: (state: WindowState) => void = () => undefined
  ) {}

  /** What the window shows now. */
  get state(): WindowState {
    return this.current
  }

  /** Download or Try again clicked. Must run inside the click handler (user gesture). */
  download(): void {
    this.run(true, (signal) =>
      this.deps.download(
        this.pair,
        (fraction) => {
          this.progress(fraction)
        },
        signal
      )
    )
  }

  /** "Use Dubwave's translator" clicked after a failure: downloads Dubwave's own model. */
  useOwn(): void {
    this.run(false, (signal) =>
      this.deps.ownDownload(
        this.pair,
        (progress) => {
          this.ownProgress(progress)
        },
        signal
      )
    )
  }

  private run(
    watch: boolean,
    work: (signal: AbortSignal) => Promise<void>
  ): void {
    const kind = this.current.kind
    if (this.running || kind === 'ready') return
    const controller = new AbortController()
    this.running = controller
    this.show({ kind: 'downloading', fraction: 0 })
    this.deps.report({ state: 'downloading', loaded: 0, total: PARTS })
    if (watch) this.watch()
    // The async wrapper still calls `work` right away, inside the click, and turns a throw into
    // a rejection.
    const request = (async () => work(controller.signal))()
    void request.then(
      () => {
        if (!this.settle(controller)) return
        this.show({ kind: 'ready' })
        this.deps.report({ state: 'done' })
        this.deps.setTimeout(() => {
          this.deps.close()
        }, CLOSE_MS)
      },
      () => {
        this.fail(controller)
      }
    )
  }

  /** Browser progress, a fraction from 0 to 1; any change restarts the stall timer. */
  private progress(fraction: number): void {
    if (!this.running || this.current.kind !== 'downloading') return
    const clamped = Math.min(1, Math.max(0, fraction))
    if (clamped !== this.current.fraction) this.watch()
    this.show({ kind: 'downloading', fraction: clamped })
    this.report(clamped)
  }

  /** Progress of Dubwave's own model, in bytes; the host stops a stalled download itself. */
  private ownProgress(progress: FollowProgress): void {
    if (!this.running) return
    if (progress.phase === 'check') {
      this.show({ kind: 'checking' })
      this.deps.report({ state: 'checking' })
      return
    }
    if (progress.phase !== 'download') return
    const fraction = fractionOf(progress)
    this.show({
      kind: 'downloading',
      fraction,
      sizes: { loaded: progress.loaded, total: progress.total }
    })
    this.report(fraction)
  }

  private report(fraction: number): void {
    this.deps.report({
      state: 'downloading',
      loaded: Math.round(fraction * PARTS),
      total: PARTS
    })
  }

  private watch(): void {
    this.deps.clearTimeout(this.stallTimer)
    const controller = this.running
    this.stallTimer = this.deps.setTimeout(() => {
      controller?.abort()
      if (controller) this.fail(controller)
    }, STALL_MS)
  }

  /**
   * Shows a failure. Try again is in this window, so the video is told the window waits again
   * instead of showing a failure it could not follow.
   */
  private fail(controller: AbortController): void {
    if (!this.settle(controller)) return
    this.show({ kind: 'failed' })
    this.deps.report(WAITING)
  }

  private settle(controller: AbortController): boolean {
    if (this.running !== controller) return false
    this.running = null
    this.deps.clearTimeout(this.stallTimer)
    this.stallTimer = null
    return true
  }

  private show(state: WindowState): void {
    this.current = state
    this.onChange(state)
  }
}

const fractionOf = (
  progress: Extract<DownloadProgress, { phase: 'download' }>
) => (progress.total > 0 ? Math.min(1, progress.loaded / progress.total) : 0)
