import { TextTrackSource } from '@/adapters/text-track-source'
import { VideoFinder } from '@/detect/video-finder'
import { Layer } from '@/overlay/layer'
import type { FrameStatus } from '@/shared/frame-api'
import { isAlwaysOn, type Settings } from '@/shared/settings'

/** Options of the {@link Controller}. */
export interface ControllerOptions {
  doc: Document
  settings: Settings
  /** Host used for the "always on" rule (the top page when known). */
  host: string | null
  /** Accessible name of the floating button. */
  buttonLabel: string
  /** Called after the frame state (videos or on/off) changes. */
  onChange?: () => void
}

/** One video with its layer and subtitle source. */
class VideoSession {
  readonly layer: Layer
  private readonly source: TextTrackSource
  private reading = false

  constructor(
    video: HTMLVideoElement,
    settings: Settings,
    label: string,
    onToggle: () => void
  ) {
    this.layer = new Layer({ video, settings, label, onToggle })
    this.source = new TextTrackSource(video, ({ text }) => {
      // Phase 3 adds the translation; until then the source line is the main line.
      this.layer.show({ text, original: text })
    })
  }

  setActive(active: boolean): void {
    this.layer.setActive(active)
    if (active && !this.reading) this.source.start()
    if (!active && this.reading) this.source.stop()
    this.reading = active
  }

  destroy(): void {
    if (this.reading) this.source.stop()
    this.reading = false
    this.layer.destroy()
  }
}

/**
 * Runs Dubwave in one frame: finds videos, attaches a layer to each, and turns subtitles on and
 * off for the whole frame (floating button, popup, shortcut or the "always on" rule).
 */
export class Controller {
  private readonly finder: VideoFinder
  private readonly sessions = new Map<HTMLVideoElement, VideoSession>()
  private settings: Settings
  private active = false

  /**
   * @param options - document, settings, host and button label
   */
  constructor(private readonly options: ControllerOptions) {
    this.settings = options.settings
    this.finder = new VideoFinder(options.doc, (videos) => {
      this.onVideos(videos)
    })
  }

  /** Starts watching the page; turns on by itself on "always on" sites. */
  start(): void {
    this.finder.start()
    if (isAlwaysOn(this.settings, this.options.host)) this.setActive(true)
  }

  /** Stops and removes every layer. */
  stop(): void {
    this.finder.stop()
    for (const session of this.sessions.values()) session.destroy()
    this.sessions.clear()
  }

  /**
   * Turns Dubwave on or off in this frame.
   * @param active - new state
   */
  setActive(active: boolean): void {
    const changed = active !== this.active
    this.active = active
    for (const session of this.sessions.values()) session.setActive(active)
    if (changed) this.options.onChange?.()
  }

  /** Flips the state of this frame. */
  toggle(): void {
    this.setActive(!this.active)
  }

  /**
   * Current state, as reported to the popup.
   * @returns number of videos and whether Dubwave is on
   */
  status(): FrameStatus {
    return { videos: this.sessions.size, active: this.active }
  }

  /**
   * Applies new settings; a site just added to "always on" turns on right away.
   * @param settings - new settings
   */
  applySettings(settings: Settings): void {
    const wasOn = isAlwaysOn(this.settings, this.options.host)
    this.settings = settings
    for (const session of this.sessions.values())
      session.layer.applySettings(settings)
    if (!wasOn && isAlwaysOn(settings, this.options.host)) this.setActive(true)
  }

  private onVideos(videos: HTMLVideoElement[]): void {
    const current = new Set(videos)
    for (const [video, session] of this.sessions) {
      if (!current.has(video)) {
        session.destroy()
        this.sessions.delete(video)
      }
    }
    for (const video of videos) {
      if (this.sessions.has(video)) continue
      const session = new VideoSession(
        video,
        this.settings,
        this.options.buttonLabel,
        () => {
          this.toggle()
        }
      )
      this.sessions.set(video, session)
      session.setActive(this.active)
    }
    this.options.onChange?.()
  }
}
