import { TextTrackSource } from '@/adapters/text-track-source'
import { VideoFinder } from '@/detect/video-finder'
import { Layer } from '@/overlay/layer'
import type { FrameStatus } from '@/shared/frame-api'
import { resolveTarget } from '@/shared/languages'
import { isAlwaysOn, type Settings } from '@/shared/settings'
import { type DetectFn, SourceLanguage } from '@/translate/language-detection'

import { DownloadOffer, type OfferDeps } from './download-offer'

/** Options of the {@link Controller}. */
export interface ControllerOptions {
  doc: Document
  settings: Settings
  /** Host used for the "always on" rule (the top page when known). */
  host: string | null
  /** Accessible name of the floating button. */
  buttonLabel: string
  /** Availability question, model download and interface language (download card). */
  translation: OfferDeps
  /** The browser's on-device language detector, for tracks that declare no language. */
  detectLanguage: DetectFn
  /** Called after the frame state (videos or on/off) changes. */
  onChange?: () => void
}

/** One video with its layer, subtitle source and download offer. */
class VideoSession {
  readonly layer: Layer
  private readonly source: TextTrackSource
  private readonly offer: DownloadOffer
  private readonly language: SourceLanguage
  private reading = false
  private track: object | null = null

  constructor(
    video: HTMLVideoElement,
    private settings: Settings,
    label: string,
    onToggle: () => void,
    private readonly translation: OfferDeps,
    detect: DetectFn
  ) {
    this.layer = new Layer({
      video,
      settings,
      label,
      onToggle,
      card: {
        onDownload: () => {
          this.offer.download()
        },
        onDismiss: () => {
          this.offer.dismiss()
        },
        onRetry: () => {
          this.offer.download()
        },
        onCancel: () => {
          this.offer.cancel()
        }
      }
    })
    this.offer = new DownloadOffer(this.layer.card, translation)
    this.language = new SourceLanguage(detect, () => {
      this.refreshOffer()
    })
    this.source = new TextTrackSource(video, ({ text, lang, track }) => {
      // The translation is wired in a later step; until then the source line is the main line.
      this.layer.show({ text, original: text })
      if (track !== this.track) {
        this.track = track
        this.language.reset()
      }
      if (track)
        this.language.update(lang, (limit) => this.source.sample(limit))
    })
  }

  setActive(active: boolean): void {
    this.layer.setActive(active)
    if (active && !this.reading) this.source.start()
    if (!active && this.reading) this.source.stop()
    this.reading = active
    this.refreshOffer()
  }

  applySettings(settings: Settings): void {
    this.settings = settings
    this.layer.applySettings(settings)
    this.refreshOffer()
  }

  /** Offers a download when the source language and the target language need one. */
  private refreshOffer(): void {
    const source = this.reading ? this.language.language : null
    const target = resolveTarget(
      this.settings.targetLanguage,
      this.translation.uiLanguage
    )
    void this.offer.update(source && target ? { source, target } : null)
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
      session.applySettings(settings)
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
        },
        this.options.translation,
        this.options.detectLanguage
      )
      this.sessions.set(video, session)
      session.setActive(this.active)
    }
    this.options.onChange?.()
  }
}
