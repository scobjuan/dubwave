/** The part of the video the ducking changes. */
export interface DuckedMedia {
  volume: number
  addEventListener: (type: 'volumechange', listener: () => void) => void
  removeEventListener: (type: 'volumechange', listener: () => void) => void
}

/** Timers of the frame. */
export interface DuckingTimers {
  setTimeout: (callback: () => void, ms: number) => number
  clearTimeout: (id: number) => void
}

/** The volume comes back this long after a line ends, so chained lines do not pump it. */
export const RELEASE_MS = 300

/** Volumes closer than this are the same (browsers round the stored volume). */
const SAME_VOLUME = 0.001

/**
 * Lowers the video's own volume while the dub speaks and restores it between lines (ADR 0006).
 * Only `HTMLMediaElement.volume` is touched, never Web Audio: cross-origin media would go silent.
 * When the viewer or the page changes the volume during a line, their volume wins and is kept.
 */
export class Ducking {
  /** Percent of the original volume kept while ducked; 0 mutes. */
  private level = 100
  /** The volume before ducking, while ducked. */
  private saved: number | null = null
  /** The volume Dubwave set, to tell its own changes from the viewer's. */
  private applied: number | null = null
  private release: number | null = null
  private readonly onVolume = (): void => {
    if (this.applied === null) return
    if (Math.abs(this.media.volume - this.applied) <= SAME_VOLUME) return
    // Someone else set the volume during a line: keep it, and stop ducking this line.
    this.forget()
  }

  /**
   * @param media - the video
   * @param timers - timers of the frame
   * @param level - percent of the original volume kept while the voice speaks (settings)
   */
  constructor(
    private readonly media: DuckedMedia,
    private readonly timers: DuckingTimers,
    level: number
  ) {
    this.setLevel(level)
  }

  /** True while the original volume is lowered. */
  get ducked(): boolean {
    return this.saved !== null
  }

  /**
   * Sets the level kept while the voice speaks; applies at once to a lowered volume.
   * @param percent - 0 to 100
   */
  setLevel(percent: number): void {
    this.level = Math.min(100, Math.max(0, percent))
    if (this.saved !== null) this.lower(this.saved)
  }

  /**
   * Follows the voice: lowers the volume when a line starts, restores it shortly after it ends.
   * @param speaking - whether a line is being spoken
   */
  speaking(speaking: boolean): void {
    if (speaking) {
      this.cancelRelease()
      if (this.saved === null) {
        this.saved = this.media.volume
        this.media.addEventListener('volumechange', this.onVolume)
        this.lower(this.saved)
      }
      return
    }
    if (this.saved === null || this.release !== null) return
    this.release = this.timers.setTimeout(() => {
      this.release = null
      this.restore()
    }, RELEASE_MS)
  }

  /** Brings the volume back now (Dubwave off, mode change, the video leaves the page). */
  restore(): void {
    this.cancelRelease()
    const saved = this.saved
    if (saved === null) return
    this.forget()
    this.media.volume = saved
  }

  private lower(from: number): void {
    const volume = (from * this.level) / 100
    this.applied = volume
    this.media.volume = volume
  }

  private forget(): void {
    this.cancelRelease()
    this.saved = null
    this.applied = null
    this.media.removeEventListener('volumechange', this.onVolume)
  }

  private cancelRelease(): void {
    if (this.release === null) return
    this.timers.clearTimeout(this.release)
    this.release = null
  }
}
