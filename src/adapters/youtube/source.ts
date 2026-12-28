import { type Cue, joinActiveCues } from '@/shared/cue'
import { primaryLanguage } from '@/shared/languages'

import { cuesAt, cuesBetween, sampleCues } from '../cue-timeline'
import type { SiteAdapter, SubtitleSource, UpdateFn } from '../source'
import { parseJson3 } from './json3'
import { isYoutubeUrl } from './pages'
import {
  EXTENSION_TAG,
  type ExtensionMessage,
  type PageMessage,
  parsePageMessage
} from './protocol'

/** Hides YouTube's own caption rendering while Dubwave reads the captions (ADR 0008). */
export const HIDE_CAPTIONS =
  '.ytp-caption-window-container { display: none !important; }'

const TIME_EVENTS = ['timeupdate', 'seeked', 'loadedmetadata'] as const

/** A loaded track: its cues and an identity that changes with every new payload. */
interface Track {
  id: object
  videoId: string
  lang: string
  spoken: string | null
  body: string
  cues: Cue[]
}

/**
 * Subtitles of the YouTube player (ADR 0033): the page script forwards the timed text the player
 * downloads, and this source turns it into cues and follows the video's time. It hides YouTube's
 * caption window while it reads and asks the page script to turn the captions on.
 */
export class YoutubeSource implements SubtitleSource {
  private track: Track | null = null
  private videoId: string | null = null
  private style: HTMLStyleElement | null = null
  private activeKey = ''
  private readonly win: Window
  private readonly onMessage = (event: MessageEvent): void => {
    try {
      if (event.source !== this.win) return
      if (event.origin !== this.win.location.origin) return
      const message = parsePageMessage(event.data)
      if (message) this.receive(message)
    } catch {
      // A broken message never breaks the page.
    }
  }
  private readonly onTime = (): void => {
    this.emit(false)
  }
  /** The player loads another video into the element: the old lines must go at once. */
  private readonly onEmptied = (): void => {
    if (!this.track) return
    this.track = null
    this.emit(true)
  }

  /**
   * @param video - the player's video element
   * @param onUpdate - receives the updates
   */
  constructor(
    private readonly video: HTMLVideoElement,
    private readonly onUpdate: UpdateFn
  ) {
    this.win = video.ownerDocument.defaultView ?? window
  }

  /** True once captions of the current video arrived. */
  get available(): boolean {
    return (this.track?.cues.length ?? 0) > 0
  }

  /** True when the captions are not in the language the player says is spoken. */
  get picked(): boolean {
    const track = this.track
    if (!track?.spoken) return false
    return primaryLanguage(track.lang) !== primaryLanguage(track.spoken)
  }

  /** Starts listening, hides YouTube's captions and asks for the player's captions. */
  start(): void {
    this.win.addEventListener('message', this.onMessage)
    for (const type of TIME_EVENTS)
      this.video.addEventListener(type, this.onTime)
    this.video.addEventListener('emptied', this.onEmptied)
    const doc = this.video.ownerDocument
    this.style = doc.createElement('style')
    this.style.textContent = HIDE_CAPTIONS
    doc.documentElement.append(this.style)
    this.send('enable')
    this.emit(true)
  }

  /** Stops listening, shows YouTube's captions again and lets the player turn its own off. */
  stop(): void {
    this.win.removeEventListener('message', this.onMessage)
    for (const type of TIME_EVENTS)
      this.video.removeEventListener(type, this.onTime)
    this.video.removeEventListener('emptied', this.onEmptied)
    this.style?.remove()
    this.style = null
    this.send('disable')
  }

  /**
   * @param limit - most distinct lines to read
   * @returns the first lines of the track, for language detection
   */
  sample(limit: number): string[] {
    return sampleCues(this.track?.cues ?? [], limit)
  }

  /**
   * @param from - window start, in seconds
   * @param to - window end, in seconds
   * @returns the cues overlapping the window, ordered by start
   */
  upcoming(from: number, to: number): Cue[] {
    return cuesBetween(this.track?.cues ?? [], from, to)
  }

  private send(kind: ExtensionMessage['kind']): void {
    const message: ExtensionMessage = { tag: EXTENSION_TAG, kind }
    this.win.postMessage(message, this.win.location.origin)
  }

  private receive(message: PageMessage): void {
    if (message.kind === 'video') {
      if (message.videoId === this.videoId) return
      this.videoId = message.videoId
      if (this.track && this.track.videoId !== message.videoId) {
        this.track = null
        this.emit(true)
      }
      return
    }
    if (this.videoId !== null && message.videoId !== this.videoId) return
    const current = this.track
    // The page script resends what it keeps on every sync: the same payload is the same track.
    if (
      current?.videoId === message.videoId &&
      current.lang === message.lang &&
      current.body === message.body
    ) {
      // The player may only know the spoken language once its track list is loaded.
      if (message.spoken !== null && current.spoken !== message.spoken) {
        current.spoken = message.spoken
        this.emit(true)
      }
      return
    }
    const cues = parseJson3(message.body, message.lang)
    if (!cues) return
    this.videoId = message.videoId
    this.track = {
      id: {},
      videoId: message.videoId,
      lang: message.lang,
      spoken: message.spoken,
      body: message.body,
      cues
    }
    this.emit(true)
  }

  /** Reports the active cues; on a time change only when they changed. */
  private emit(force: boolean): void {
    const track = this.track
    const cues = cuesAt(track?.cues ?? [], this.video.currentTime)
    const key = cues.map((cue) => cue.id).join('|')
    if (!force && key === this.activeKey) return
    this.activeKey = key
    this.onUpdate({
      text: joinActiveCues(cues),
      cues,
      lang: track?.lang ?? null,
      track: track?.id ?? null
    })
  }
}

/** The YouTube site adapter: videos inside the YouTube player on YouTube pages. */
export const youtubeAdapter: SiteAdapter = {
  id: 'youtube',
  matches: (video, url) =>
    isYoutubeUrl(url) && video.closest('#movie_player') !== null,
  create: (video, onUpdate) => new YoutubeSource(video, onUpdate)
}
