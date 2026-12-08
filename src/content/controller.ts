import { TextTrackSource } from '@/adapters/text-track-source'
import { VideoFinder } from '@/detect/video-finder'
import { Layer } from '@/overlay/layer'
import { type Cue, orderedCues } from '@/shared/cue'
import type { FrameStatus } from '@/shared/frame-api'
import { resolveTarget } from '@/shared/languages'
import { isAlwaysOn, type Settings } from '@/shared/settings'
import type { LanguagePair } from '@/translate/engine'
import { type DetectFn, SourceLanguage } from '@/translate/language-detection'
import { Lookahead, LOOKAHEAD_S, type TranslateFn } from '@/translate/lookahead'

import { DownloadOffer, type OfferDeps } from './download-offer'
import { Notices } from './notices'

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
  /** Sends a batch of lines to the translation host. */
  translateLines: TranslateFn
  /** Called after the frame state (videos or on/off) changes. */
  onChange?: () => void
}

/** What a video session needs from the outside. */
interface SessionDeps {
  label: string
  onToggle: () => void
  translation: OfferDeps
  detect: DetectFn
  translateLines: TranslateFn
}

/** One video with its layer, subtitle source, download offer and translation lookahead. */
class VideoSession {
  readonly layer: Layer
  private readonly source: TextTrackSource
  private readonly offer: DownloadOffer
  private readonly notices: Notices
  private readonly language: SourceLanguage
  private readonly lookahead: Lookahead
  private reading = false
  private track: object | null = null
  private cues: Cue[] = []
  private readonly onTime = (): void => {
    this.plan()
  }

  constructor(
    private readonly video: HTMLVideoElement,
    private settings: Settings,
    private readonly deps: SessionDeps
  ) {
    const { label, onToggle } = deps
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
    this.lookahead = new Lookahead(deps.translateLines, () => {
      this.render()
    })
    this.notices = new Notices(this.layer.card, deps.translation.uiLanguage)
    this.offer = new DownloadOffer(
      this.layer.card,
      deps.translation,
      () => {
        this.lookahead.resume()
      },
      (pair) => {
        if (this.reading) this.notices.unavailable(pair)
      }
    )
    this.language = new SourceLanguage(deps.detect, () => {
      this.refreshPair()
    })
    this.source = new TextTrackSource(video, ({ cues, lang, track }) => {
      this.cues = cues
      if (track !== this.track) {
        this.track = track
        this.language.reset()
      }
      if (track)
        this.language.update(lang, (limit) => this.source.sample(limit))
      this.render()
      this.plan()
    })
  }

  setActive(active: boolean): void {
    this.layer.setActive(active)
    if (active && !this.reading) {
      this.video.addEventListener('timeupdate', this.onTime)
      this.video.addEventListener('seeked', this.onTime)
      this.source.start()
    }
    if (!active && this.reading) this.stopReading()
    this.reading = active
    this.refreshPair()
    if (active) this.lookahead.resume()
    this.plan()
  }

  applySettings(settings: Settings): void {
    this.settings = settings
    this.layer.applySettings(settings)
    this.refreshPair()
    this.render()
  }

  destroy(): void {
    if (this.reading) this.stopReading()
    this.reading = false
    this.lookahead.setPair(null)
    this.layer.destroy()
  }

  private stopReading(): void {
    this.video.removeEventListener('timeupdate', this.onTime)
    this.video.removeEventListener('seeked', this.onTime)
    this.source.stop()
  }

  /** The pair to translate: the source language and the target, when they differ. */
  private pair(): LanguagePair | null {
    const source = this.language.language
    const target = resolveTarget(
      this.settings.targetLanguage,
      this.deps.translation.uiLanguage
    )
    return source && target && source !== target ? { source, target } : null
  }

  /**
   * Follows the language pair: the lookahead keeps its translations while Dubwave is off, the
   * download card shows only while it is on.
   */
  private refreshPair(): void {
    const pair = this.pair()
    this.lookahead.setPair(pair)
    void this.offer.update(this.reading ? pair : null)
    this.render()
    this.plan()
  }

  /** Asks the lookahead for the cues from now to {@link LOOKAHEAD_S} seconds ahead. */
  private plan(): void {
    if (!this.reading) {
      this.lookahead.want([])
      return
    }
    const now = this.video.currentTime
    this.lookahead.want(
      this.source.upcoming(now, now + LOOKAHEAD_S).map((cue) => cue.text)
    )
  }

  /** Draws the active cues: translated once every one has arrived, else the original. */
  private render(): void {
    const cues = orderedCues(this.cues)
    const original = cues.map((cue) => cue.text).join('\n')
    const translated = cues.map((cue) => this.lookahead.get(cue.text))
    const ready = translated.every((text) => text !== undefined)
    this.layer.show({
      text: cues.length > 0 && ready ? translated.join('\n') : original,
      original
    })
    this.updateNotices()
  }

  /** Tells why the lines stay in the original language (approved notices). */
  private updateNotices(): void {
    if (!this.reading) return
    if (this.language.gaveUp) this.notices.unknownLanguage()
    const pair = this.pair()
    if (pair) this.notices.translator(pair, this.lookahead.failures)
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
      const session = new VideoSession(video, this.settings, {
        label: this.options.buttonLabel,
        onToggle: () => {
          this.toggle()
        },
        translation: this.options.translation,
        detect: this.options.detectLanguage,
        translateLines: this.options.translateLines
      })
      this.sessions.set(video, session)
      session.setActive(this.active)
    }
    this.options.onChange?.()
  }
}
