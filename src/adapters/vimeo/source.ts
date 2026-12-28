import { type Cue, joinActiveCues } from '@/shared/cue'
import { isTargetLanguage, primaryLanguage } from '@/shared/languages'

import { cuesAt, cuesBetween, sampleCues } from '../cue-timeline'
import type {
  SiteAdapter,
  SourceContext,
  SubtitleSource,
  UpdateFn
} from '../source'
import { toCue } from '../text-track-source'
import { isVimeoUrl } from './pages'

/** Hides the Vimeo player's own caption layer while Dubwave reads the captions (ADR 0008). */
export const HIDE_CAPTIONS = '.vp-captions { display: none !important; }'

/** The element around the Vimeo player's video. */
export const PLAYER_SELECTOR = '.vp-video-wrapper'

const SUBTITLE_KINDS = new Set(['subtitles', 'captions'])
const TIME_EVENTS = ['timeupdate', 'seeked', 'loadedmetadata'] as const

/** What the choice of a track needs to know about it. */
export interface TrackChoice {
  /** Language the player declares (`srclang`). */
  lang: string
  /** The player marks it as the default track. */
  isDefault: boolean
  /** The viewer turned it on in the player's CC menu. */
  chosen: boolean
}

/**
 * Orders the player's tracks by preference (ADR 0040): the track the viewer turned on; else a
 * track in a language Dubwave translates that is not the target, the default one first; else
 * the default track; else the rest in the player's order.
 * @param tracks - the player's subtitle tracks, in its order
 * @param target - the language Dubwave translates into, or null
 * @returns the tracks to try, best first
 */
export function trackOrder<T extends TrackChoice>(
  tracks: readonly T[],
  target: string | null
): T[] {
  const rank = (track: T): number => {
    if (track.chosen) return 0
    const lang = primaryLanguage(track.lang)
    const useful = isTargetLanguage(lang) && lang !== target
    if (useful) return track.isDefault ? 1 : 2
    return track.isDefault ? 3 : 4
  }
  return tracks
    .map((track, index) => ({ track, index, rank: rank(track) }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map(({ track }) => track)
}

/**
 * Loads a caption file and calls `done` once, with its cues or with null when it failed.
 * @param doc - the player's document
 * @param src - address of the file
 * @param lang - its declared language
 * @param done - receives the cues
 */
export type TrackLoader = (
  doc: Document,
  src: string,
  lang: string,
  done: (cues: Cue[] | null) => void
) => void

/**
 * Loads a caption file through a `<track>` of a video that is never attached to the page: the
 * browser parses the file, and the player can neither see nor reset the track (ADR 0040).
 */
export const loadDetachedTrack: TrackLoader = (doc, src, lang, done) => {
  const holder = doc.createElement('video')
  holder.crossOrigin = 'anonymous'
  holder.muted = true
  const element = doc.createElement('track')
  element.kind = 'subtitles'
  element.srclang = lang
  element.src = src
  holder.append(element)
  element.addEventListener('load', () => {
    const list = element.track.cues
    done(list ? [...list].map((cue) => toCue(cue, element.track)) : [])
  })
  element.addEventListener('error', () => {
    done(null)
  })
  element.track.mode = 'hidden'
}

/** One of the player's `<track>` elements, with what the choice needs. */
interface PlayerTrack extends TrackChoice {
  src: string
}

/** A loaded caption file: its cues and an identity that changes with every load. */
interface Loaded {
  id: object
  src: string
  lang: string
  cues: Cue[]
}

/**
 * Subtitles of the Vimeo player (ADR 0040). The player lists its caption files as `<track>`
 * elements and resets any track mode it did not set, so this source never changes them: it loads
 * the chosen file through a `<track>` of a detached video, follows the page video's time, and
 * hides the player's caption layer while it reads.
 */
export class VimeoSource implements SubtitleSource {
  private loaded: Loaded | null = null
  /** The file being loaded. */
  private pending: { src: string } | null = null
  private style: HTMLStyleElement | null = null
  private observer: MutationObserver | null = null
  private activeKey = ''
  /** The file the viewer turned on in the player, if any. */
  private pickedSrc: string | null = null
  private running = false
  private readonly onTime = (): void => {
    this.emit(false)
  }
  private readonly onTracks = (): void => {
    this.choose()
  }

  /**
   * @param video - the player's video element
   * @param onUpdate - receives the updates
   * @param context - the current target language
   * @param loadTrack - loads a caption file (replaced in tests)
   */
  constructor(
    private readonly video: HTMLVideoElement,
    private readonly onUpdate: UpdateFn,
    private readonly context: SourceContext,
    private readonly loadTrack: TrackLoader = loadDetachedTrack
  ) {}

  /** True when the player lists at least one caption file. */
  get available(): boolean {
    return this.playerTracks().length > 0
  }

  /** True when the loaded file is the one the viewer turned on in the CC menu. */
  get picked(): boolean {
    return this.pickedSrc !== null && this.pickedSrc === this.loaded?.src
  }

  /** Starts following the player's tracks and time, and hides its caption layer. */
  start(): void {
    this.running = true
    for (const type of TIME_EVENTS)
      this.video.addEventListener(type, this.onTime)
    const tracks = this.video.textTracks
    tracks.addEventListener('change', this.onTracks)
    tracks.addEventListener('addtrack', this.onTracks)
    tracks.addEventListener('removetrack', this.onTracks)
    const doc = this.video.ownerDocument
    // The player swaps its `<track>` elements when it loads another video.
    this.observer = new MutationObserver(this.onTracks)
    this.observer.observe(this.video, { childList: true })
    this.style = doc.createElement('style')
    this.style.textContent = HIDE_CAPTIONS
    doc.documentElement.append(this.style)
    this.choose()
  }

  /** Stops following the player and shows its caption layer again. */
  stop(): void {
    this.running = false
    for (const type of TIME_EVENTS)
      this.video.removeEventListener(type, this.onTime)
    const tracks = this.video.textTracks
    tracks.removeEventListener('change', this.onTracks)
    tracks.removeEventListener('addtrack', this.onTracks)
    tracks.removeEventListener('removetrack', this.onTracks)
    this.observer?.disconnect()
    this.observer = null
    this.style?.remove()
    this.style = null
    this.pending = null
  }

  /**
   * @param limit - most distinct lines to read
   * @returns the first lines of the loaded file, for language detection
   */
  sample(limit: number): string[] {
    return sampleCues(this.loaded?.cues ?? [], limit)
  }

  /**
   * @param from - window start, in seconds
   * @param to - window end, in seconds
   * @returns the cues overlapping the window, ordered by start
   */
  upcoming(from: number, to: number): Cue[] {
    return cuesBetween(this.loaded?.cues ?? [], from, to)
  }

  private playerTracks(): PlayerTrack[] {
    const tracks: PlayerTrack[] = []
    for (const element of this.video.querySelectorAll('track')) {
      if (!SUBTITLE_KINDS.has(element.kind) || !element.src) continue
      const mode = element.track.mode
      tracks.push({
        src: element.src,
        lang: element.srclang,
        isDefault: element.default,
        chosen: mode === 'hidden' || mode === 'showing'
      })
    }
    return tracks
  }

  /** Picks the best track and loads it, unless it is already loaded or loading. */
  private choose(): void {
    if (!this.running) return
    const tracks = this.playerTracks()
    const wasPicked = this.picked
    this.pickedSrc = tracks.find((track) => track.chosen)?.src ?? null
    // The player moved to another video: the old lines must go at once.
    if (
      this.loaded &&
      !tracks.some((track) => track.src === this.loaded?.src)
    ) {
      this.loaded = null
      this.emit(true)
    }
    const order = trackOrder(tracks, this.context.target())
    const best = order[0]
    if (!best) {
      this.pending = null
      return
    }
    if (best.src === this.loaded?.src || best.src === this.pending?.src) {
      // The same file, now turned on or off by the viewer.
      if (this.picked !== wasPicked) this.emit(true)
      return
    }
    this.load(order)
  }

  /** Loads the first track of a list; a file that fails moves to the next one. */
  private load(order: readonly PlayerTrack[]): void {
    const [track, ...rest] = order
    if (!track) {
      this.pending = null
      return
    }
    const pending = { src: track.src }
    this.pending = pending
    this.loadTrack(this.video.ownerDocument, track.src, track.lang, (cues) => {
      if (this.pending !== pending) return
      if (!cues) {
        this.load(rest)
        return
      }
      this.pending = null
      this.loaded = { id: {}, src: track.src, lang: track.lang, cues }
      this.emit(true)
    })
  }

  /** Reports the active cues; on a time change only when they changed. */
  private emit(force: boolean): void {
    const loaded = this.loaded
    const cues = cuesAt(loaded?.cues ?? [], this.video.currentTime)
    const key = cues.map((cue) => cue.id).join('|')
    if (!force && key === this.activeKey) return
    this.activeKey = key
    this.onUpdate({
      text: joinActiveCues(cues),
      cues,
      lang: loaded ? loaded.lang || null : null,
      track: loaded?.id ?? null
    })
  }
}

/** The Vimeo site adapter: videos inside the Vimeo player on Vimeo pages and embeds. */
export const vimeoAdapter: SiteAdapter = {
  id: 'vimeo',
  matches: (video, url) =>
    isVimeoUrl(url) && video.closest(PLAYER_SELECTOR) !== null,
  create: (video, onUpdate, context) =>
    new VimeoSource(video, onUpdate, context)
}
