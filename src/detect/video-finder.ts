import { Pace } from '@/shared/pace'

/** Receives the current list of videos whenever it changes. */
export type VideosListener = (videos: HTMLVideoElement[]) => void

/** Delay that batches bursts of DOM mutations into one scan. */
export const SCAN_DELAY_MS = 250

/** Longest wait for a scan on pages so large that each one is slow (ADR 0046). */
export const MAX_SCAN_DELAY_MS = 2000

/** Longest the search for shadow roots runs before it lets the page work. */
export const SLICE_MS = 5

/** Elements looked at between two looks at the clock. */
const SLICE_STEP = 100

/**
 * Finds the `<video>` elements of a document, including those inside open shadow roots, and
 * keeps the list current as the page changes (single-page apps replace players without reloads).
 *
 * The browser lists the videos of a root at once, but shadow roots can only be found by looking at
 * every element, which takes about 50 ms on a long YouTube page. That search runs in slices with
 * rests between them (ADR 0046); on ordinary pages the first slice is the whole search.
 */
export class VideoFinder {
  /** The document and the shadow roots found, in the order they were found. */
  private readonly observers = new Map<
    Document | ShadowRoot,
    MutationObserver
  >()
  private readonly pace = new Pace(SCAN_DELAY_MS, MAX_SCAN_DELAY_MS)
  /** Roots of the running search that are still to be looked at. */
  private pending: (Document | ShadowRoot)[] = []
  private walker: TreeWalker | null = null
  /** The page changed since the running search started. */
  private stale = false
  private videos: HTMLVideoElement[] = []
  private timer: ReturnType<typeof setTimeout> | undefined

  /**
   * @param doc - document to watch
   * @param onChange - called with the full list after each change
   */
  constructor(
    private readonly doc: Document,
    private readonly onChange: VideosListener
  ) {}

  /** Starts watching and reports the videos already in the page. */
  start(): void {
    this.observe(this.doc)
    this.stale = true
    this.scan()
  }

  /** Stops watching. */
  stop(): void {
    clearTimeout(this.timer)
    this.timer = undefined
    for (const observer of this.observers.values()) observer.disconnect()
    this.observers.clear()
    this.pending = []
    this.walker = null
    this.stale = false
    this.videos = []
  }

  /** Scans now and reports the list if it changed. */
  scan(): void {
    this.timer = undefined
    const found = this.pace.run(() => {
      this.findRoots()
      return this.collect()
    })
    const changed =
      found.length !== this.videos.length ||
      found.some((video, index) => video !== this.videos[index])
    this.videos = found
    if (this.walker || this.stale) this.schedule()
    if (changed) this.onChange([...found])
  }

  private schedule(): void {
    this.timer ??= setTimeout(
      () => {
        this.scan()
      },
      Math.max(SCAN_DELAY_MS, this.pace.wait)
    )
  }

  private observe(root: Document | ShadowRoot): void {
    if (this.observers.has(root)) return
    const observer = new MutationObserver(() => {
      this.stale = true
      this.schedule()
    })
    observer.observe(root, { childList: true, subtree: true })
    this.observers.set(root, observer)
  }

  /** One slice of the search for shadow roots; starts a new search if the page changed. */
  private findRoots(): void {
    if (!this.walker) {
      if (!this.stale) return
      this.stale = false
      this.pending = [this.doc]
    }
    const end = performance.now() + SLICE_MS
    let count = 0
    for (;;) {
      this.walker ??= this.nextWalker()
      if (!this.walker) return
      // A place that the page removed meanwhile ends its root early; the change starts a new search.
      const element = this.walker.nextNode() as Element | null
      if (!element) this.walker = null
      else if (element.shadowRoot) {
        this.observe(element.shadowRoot)
        this.pending.push(element.shadowRoot)
      }
      count += 1
      if (count % SLICE_STEP === 0 && performance.now() >= end) return
    }
  }

  private nextWalker(): TreeWalker | null {
    const root = this.pending.shift()
    return root
      ? this.doc.createTreeWalker(root, NodeFilter.SHOW_ELEMENT)
      : null
  }

  /** The videos of every known root; roots that left the page are forgotten. */
  private collect(): HTMLVideoElement[] {
    const found: HTMLVideoElement[] = []
    for (const [root, observer] of this.observers) {
      if (root !== this.doc && !root.isConnected) {
        observer.disconnect()
        this.observers.delete(root)
        continue
      }
      found.push(...root.querySelectorAll('video'))
    }
    return found
  }
}
