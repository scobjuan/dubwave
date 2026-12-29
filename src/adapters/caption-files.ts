import { type Cue, joinActiveCues } from '@/shared/cue'

import { cuesAt, cuesBetween, sampleCues } from './cue-timeline'
import type { SourceContext, UpdateFn } from './source'
import { toCue } from './text-track-source'
import { type TrackChoice, trackOrder } from './track-order'

const TIME_EVENTS = ['timeupdate', 'seeked', 'loadedmetadata'] as const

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

/** A caption file a player offers, with what the choice needs. */
export interface CaptionFile extends TrackChoice {
  /** Address of the file, signed or not. */
  src: string
}

/** A loaded caption file: its cues and an identity that changes with every load. */
interface Loaded {
  id: object
  key: string
  lang: string
  cues: Cue[]
}

/** The same file keeps its path when the site signs its address again. */
const keyOf = (src: string): string => src.replace(/[?#].*$/, '')

/**
 * Reads the caption files a player offers without touching the player (ADR 0040, ADR 0044):
 * picks the best file, loads it through a detached track, follows the page video's time and
 * hides the player's own captions while it runs.
 */
export class CaptionFiles {
  private loaded: Loaded | null = null
  /** The file being loaded. */
  private pending: { key: string } | null = null
  private style: HTMLStyleElement | null = null
  private activeKey = ''
  /** The file the viewer turned on in the player, if any. */
  private pickedKey: string | null = null
  private readonly onTime = (): void => {
    this.emit(false)
  }

  /**
   * @param video - the player's video element
   * @param onUpdate - receives the updates
   * @param context - the current target language
   * @param hideCaptions - style rule that hides the player's own captions (ADR 0008)
   * @param loadTrack - loads a caption file
   */
  constructor(
    private readonly video: HTMLVideoElement,
    private readonly onUpdate: UpdateFn,
    private readonly context: SourceContext,
    private readonly hideCaptions: string,
    private readonly loadTrack: TrackLoader
  ) {}

  /** True when the loaded file is the one the viewer turned on in the player. */
  get picked(): boolean {
    return this.pickedKey !== null && this.pickedKey === this.loaded?.key
  }

  /** Starts following the video's time and hides the player's captions. */
  start(): void {
    for (const type of TIME_EVENTS)
      this.video.addEventListener(type, this.onTime)
    const doc = this.video.ownerDocument
    this.style = doc.createElement('style')
    this.style.textContent = this.hideCaptions
    doc.documentElement.append(this.style)
  }

  /** Stops following the video and shows the player's captions again. */
  stop(): void {
    for (const type of TIME_EVENTS)
      this.video.removeEventListener(type, this.onTime)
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

  /**
   * Takes the player's current list: picks the best file and loads it, unless it is already
   * loaded or loading.
   * @param files - the files the player offers now
   */
  offer(files: readonly CaptionFile[]): void {
    const wasPicked = this.picked
    const chosen = files.find((file) => file.chosen)
    this.pickedKey = chosen ? keyOf(chosen.src) : null
    // The player moved to another video: the old lines must go at once.
    if (
      this.loaded &&
      !files.some((file) => keyOf(file.src) === this.loaded?.key)
    ) {
      this.loaded = null
      this.emit(true)
    }
    const order = trackOrder(files, this.context.target())
    const best = order[0]
    if (!best) {
      this.pending = null
      return
    }
    const key = keyOf(best.src)
    if (key === this.loaded?.key) {
      this.pending = null
      // The same file, now turned on or off by the viewer.
      if (this.picked !== wasPicked) this.emit(true)
      return
    }
    if (key === this.pending?.key) return
    this.load(order)
  }

  /** Loads the first file of a list; a file that fails moves to the next one. */
  private load(order: readonly CaptionFile[]): void {
    const [file, ...rest] = order
    if (!file) {
      this.pending = null
      return
    }
    const pending = { key: keyOf(file.src) }
    this.pending = pending
    this.loadTrack(this.video.ownerDocument, file.src, file.lang, (cues) => {
      if (this.pending !== pending) return
      if (!cues) {
        this.load(rest)
        return
      }
      this.pending = null
      this.loaded = { id: {}, key: pending.key, lang: file.lang, cues }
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
