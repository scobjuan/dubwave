/** Receives the current list of videos whenever it changes. */
export type VideosListener = (videos: HTMLVideoElement[]) => void

/** Delay that batches bursts of DOM mutations into one scan. */
export const SCAN_DELAY_MS = 250

/**
 * Finds the `<video>` elements of a document, including those inside open shadow roots, and
 * keeps the list current as the page changes (single-page apps replace players without reloads).
 */
export class VideoFinder {
  private readonly observers = new Map<Node, MutationObserver>()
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
    this.scan()
  }

  /** Stops watching. */
  stop(): void {
    clearTimeout(this.timer)
    this.timer = undefined
    for (const observer of this.observers.values()) observer.disconnect()
    this.observers.clear()
    this.videos = []
  }

  /** Scans now and reports the list if it changed. */
  scan(): void {
    this.timer = undefined
    const found: HTMLVideoElement[] = []
    this.collect(this.doc, found)
    const changed =
      found.length !== this.videos.length ||
      found.some((video, index) => video !== this.videos[index])
    this.videos = found
    if (changed) this.onChange([...found])
  }

  private schedule(): void {
    this.timer ??= setTimeout(() => {
      this.scan()
    }, SCAN_DELAY_MS)
  }

  private observe(root: Document | ShadowRoot): void {
    if (this.observers.has(root)) return
    const observer = new MutationObserver(() => {
      this.schedule()
    })
    observer.observe(root, { childList: true, subtree: true })
    this.observers.set(root, observer)
  }

  private collect(
    root: Document | ShadowRoot,
    found: HTMLVideoElement[]
  ): void {
    for (const element of root.querySelectorAll('*')) {
      if (element instanceof HTMLVideoElement) found.push(element)
      const shadow = element.shadowRoot
      if (shadow) {
        this.observe(shadow)
        this.collect(shadow, found)
      }
    }
  }
}
