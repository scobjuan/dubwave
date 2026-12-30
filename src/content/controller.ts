import { createSource, SITE_ADAPTERS } from '@/adapters/registry'
import type { SubtitleSource } from '@/adapters/source'
import { VideoFinder } from '@/detect/video-finder'
import { Ducking } from '@/dub/ducking'
import {
  type DubFailure,
  type DubLine,
  DubScheduler,
  type DubVoice
} from '@/dub/scheduler'
import { Layer } from '@/overlay/layer'
import { type Cue, orderedCues } from '@/shared/cue'
import type { FrameStatus } from '@/shared/frame-api'
import { isTargetLanguage, resolveTarget } from '@/shared/languages'
import { isAlwaysOn, type Settings } from '@/shared/settings'
import type { SpeechEngine } from '@/speech/engine'
import { speakableText } from '@/speech/speakable'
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
  /** The frame's speech engine, created on first use; null without speech synthesis (default). */
  speech?: () => SpeechEngine | null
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
  speech: () => SpeechEngine | null
}

/** Video events that stop the voice, and the ones after which it looks for the current line. */
const PAUSE_EVENTS = ['pause', 'waiting'] as const
const TICK_EVENTS = [
  'timeupdate',
  'play',
  'playing',
  'seeked',
  'ratechange',
  'canplay'
] as const

const noSpeech = (): null => null

const lineKey = (cue: Cue): string =>
  `${String(cue.start)}|${String(cue.end)}|${cue.text}`

/** One video with its layer, subtitle source, download offer, translation lookahead and dub. */
class VideoSession {
  readonly layer: Layer
  private readonly source: SubtitleSource
  private readonly offer: DownloadOffer
  private readonly notices: Notices
  private readonly language: SourceLanguage
  private readonly lookahead: Lookahead
  private readonly dub: DubScheduler
  private readonly ducking: Ducking
  private dubVoice: DubVoice | null = null
  /** Target language found to have no local voice; cleared when the settings change. */
  private silentLanguage: string | null = null
  private reading = false
  private track: object | null = null
  private picked = false
  private cues: Cue[] = []
  private readonly onTime = (): void => {
    this.plan()
  }
  private readonly onPause = (): void => {
    this.dub.pause()
  }
  private readonly onSeeking = (): void => {
    this.dub.seek()
  }
  private readonly onTick = (): void => {
    this.dub.tick()
  }
  /** Playback resumes: a translator that failed while paused is tried again at once. */
  private readonly onPlay = (): void => {
    if (this.lookahead.state === 'retrying') this.lookahead.resume()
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
      lang: deps.translation.uiLanguage,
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
      this.dub.tick()
    })
    const win = video.ownerDocument.defaultView ?? window
    const timers = {
      setTimeout: (callback: () => void, ms: number) =>
        win.setTimeout(callback, ms),
      clearTimeout: (id: number) => {
        win.clearTimeout(id)
      }
    }
    this.ducking = new Ducking(video, timers, settings.duckLevel)
    this.dub = new DubScheduler({
      clock: video,
      engine: deps.speech,
      lines: (from, to) => this.dubLines(from, to),
      timers,
      onFailure: (reason) => {
        this.onDubFailure(reason)
      },
      onSpeaking: (speaking) => {
        this.ducking.speaking(speaking)
      }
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
    this.source = createSource(
      video,
      ({ cues, lang, track }) => {
        this.cues = cues
        if (track !== this.track) {
          this.track = track
          this.language.reset()
        }
        if (track)
          this.language.update(lang, (limit) => this.source.sample(limit))
        if (this.source.picked !== this.picked) {
          this.picked = this.source.picked
          this.updateDub()
        }
        this.render()
        this.plan()
      },
      SITE_ADAPTERS,
      { target: () => this.target() }
    )
  }

  setActive(active: boolean): void {
    this.layer.setActive(active)
    if (active && !this.reading) {
      this.video.addEventListener('timeupdate', this.onTime)
      this.video.addEventListener('seeked', this.onTime)
      for (const type of PAUSE_EVENTS)
        this.video.addEventListener(type, this.onPause)
      for (const type of TICK_EVENTS)
        this.video.addEventListener(type, this.onTick)
      this.video.addEventListener('seeking', this.onSeeking)
      this.video.addEventListener('play', this.onPlay)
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
    this.silentLanguage = null
    this.ducking.setLevel(settings.duckLevel)
    this.layer.applySettings(settings)
    this.refreshPair()
    this.render()
  }

  destroy(): void {
    if (this.reading) this.stopReading()
    this.reading = false
    this.dub.stop()
    this.ducking.restore()
    this.lookahead.setPair(null)
    this.layer.destroy()
  }

  private stopReading(): void {
    this.video.removeEventListener('timeupdate', this.onTime)
    this.video.removeEventListener('seeked', this.onTime)
    for (const type of PAUSE_EVENTS)
      this.video.removeEventListener(type, this.onPause)
    for (const type of TICK_EVENTS)
      this.video.removeEventListener(type, this.onTick)
    this.video.removeEventListener('seeking', this.onSeeking)
    this.video.removeEventListener('play', this.onPlay)
    this.ducking.restore()
    this.source.stop()
  }

  /** The language to translate into, from the settings and the interface language. */
  private target(): string | null {
    return resolveTarget(
      this.settings.targetLanguage,
      this.deps.translation.uiLanguage
    )
  }

  /** The pair to translate: the source language and the target, when they differ. */
  private pair(): LanguagePair | null {
    const source = this.language.language
    const target = this.target()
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
    this.updateDub()
    this.render()
    this.plan()
  }

  /**
   * The viewer picked subtitles that are already in the target language over other audio: there
   * is nothing to translate, and the voice reads them as they are (ADR 0042).
   */
  private readsOriginal(): boolean {
    const source = this.language.language
    return this.picked && source !== null && source === this.target()
  }

  /**
   * Follows the mode and the voice: the dub speaks while Dubwave is on, the mode includes the
   * voice, there are lines in the target language and that language has a voice.
   */
  private updateDub(): void {
    const target = this.target()
    const speaks =
      this.reading &&
      (this.pair() !== null || this.readsOriginal()) &&
      this.settings.mode !== 'subtitles' &&
      isTargetLanguage(target) &&
      target !== this.silentLanguage
    this.dubVoice = speaks
      ? { id: this.settings.voices[target] ?? null, lang: target }
      : null
    this.dub.setVoice(this.dubVoice)
    if (!this.dubVoice) this.ducking.restore()
  }

  /**
   * Lines of the window in the target language, for the dub. Lines still being translated are
   * left out, and so are lines with nothing to say aloud (music notes, sound descriptions,
   * emojis).
   */
  private dubLines(from: number, to: number): DubLine[] {
    if (!this.dubVoice) return []
    const original = this.readsOriginal()
    return this.source.upcoming(from, to).flatMap((cue) => {
      const line = original ? cue.text : this.lookahead.get(cue.text)
      const text = line === undefined ? '' : speakableText(line)
      return text
        ? [{ key: lineKey(cue), start: cue.start, end: cue.end, text }]
        : []
    })
  }

  /** The voice is silent: say why on the video (approved notice card). */
  private onDubFailure(reason: DubFailure): void {
    if (reason === 'not-allowed') this.notices.voiceBlocked()
    if (reason !== 'no-voice' || !this.dubVoice) return
    const language = this.dubVoice.lang
    this.silentLanguage = language
    this.notices.noVoice(language)
    this.updateDub()
    this.render()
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
    // Dub mode: the voice replaces the subtitles while it can speak, else the subtitles stay.
    if (this.settings.mode === 'dub' && this.dubVoice) {
      this.layer.show({ text: '', original: '' })
      this.updateNotices()
      return
    }
    const pair = this.pair()
    const source = this.language.language
    const isTranslated = cues.length > 0 && ready
    this.layer.show({
      text: isTranslated ? translated.join('\n') : original,
      original,
      lang: isTranslated && pair ? pair.target : source,
      originalLang: source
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
        translateLines: this.options.translateLines,
        speech: this.options.speech ?? noSpeech
      })
      this.sessions.set(video, session)
      session.setActive(this.active)
    }
    this.options.onChange?.()
  }
}
