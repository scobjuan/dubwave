import type { LanguagePair } from '@/translate/engine'
import type { DownloadStatus } from '@/translate/messages'
import { parsePair } from '@/translate/messages'

/** How long the window shows "Ready" before it closes by itself. */
export const CLOSE_MS = 1500

/** Parts a window download reports its progress in (the background's `WINDOW_PARTS`). */
export const PARTS = 1000

/** Nothing downloaded yet: before the click, and again after a failure. */
const WAITING: DownloadStatus = {
  state: 'downloading',
  loaded: 0,
  total: PARTS
}

/** What the download window shows. */
export type WindowState =
  | { kind: 'ask' }
  | { kind: 'downloading'; fraction: number }
  | { kind: 'ready' }
  | { kind: 'failed' }

/** What the window needs from the outside (replaced in tests). */
export interface WindowDeps {
  /** Downloads the browser model of a pair; must start inside the click handler. */
  download: (
    pair: LanguagePair,
    onProgress: (fraction: number) => void
  ) => Promise<void>
  /** Tells the background how the download goes. */
  report: (status: DownloadStatus) => void
  /** Closes the window. */
  close: () => void
  setTimeout: (run: () => void, ms: number) => unknown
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
 * The download of one pair in the download window (ADR 0034): Download starts it from the
 * click, progress and the outcome go to the background, and the window closes once the model is
 * ready.
 */
export class WindowDownload {
  private current: WindowState = { kind: 'ask' }

  /**
   * @param pair - languages of the window
   * @param deps - download, report, close and timer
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
    if (this.current.kind === 'downloading' || this.current.kind === 'ready')
      return
    this.progress(0)
    // The async wrapper still calls `download` right away, inside the click, and turns a throw
    // into a rejection.
    const request = (async () =>
      this.deps.download(this.pair, (fraction) => {
        if (this.current.kind === 'downloading') this.progress(fraction)
      }))()
    void request.then(
      () => {
        this.show({ kind: 'ready' })
        this.deps.report({ state: 'done' })
        this.deps.setTimeout(() => {
          this.deps.close()
        }, CLOSE_MS)
      },
      () => {
        // Try again is in this window, so the video keeps waiting for it (or for the window
        // to close) instead of showing a failure it could not follow.
        this.show({ kind: 'failed' })
        this.deps.report(WAITING)
      }
    )
  }

  private progress(fraction: number): void {
    const clamped = Math.min(1, Math.max(0, fraction))
    this.show({ kind: 'downloading', fraction: clamped })
    this.deps.report({
      state: 'downloading',
      loaded: Math.round(clamped * PARTS),
      total: PARTS
    })
  }

  private show(state: WindowState): void {
    this.current = state
    this.onChange(state)
  }
}
