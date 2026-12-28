import {
  cleanCueText,
  type Cue,
  joinActiveCues,
  sampleLines
} from '@/shared/cue'
import { isOwnTrack } from '@/shared/own-tracks'

import {
  NO_CONTEXT,
  type SourceContext,
  type SubtitleSource,
  type UpdateFn
} from './source'
import { trackOrder } from './track-order'

const SUBTITLE_KINDS = new Set(['subtitles', 'captions'])

const isSubtitleTrack = (track: TextTrack): boolean =>
  SUBTITLE_KINDS.has(track.kind) && !isOwnTrack(track)

/**
 * Converts the active cues of a text track to the normalized cue model.
 * @param track - text track
 * @returns active cues with plain text
 */
export function activeCues(track: TextTrack): Cue[] {
  const list = track.activeCues
  if (!list) return []
  return [...list].map((item) => toCue(item, track))
}

/**
 * Converts one cue of a text track to the normalized cue model.
 * @param item - a cue of the track
 * @param track - its track, for the language
 * @returns the cue with plain text
 */
export function toCue(item: TextTrackCue, track: TextTrack): Cue {
  const cue = item as TextTrackCue & { text?: string }
  return {
    id: cue.id || `${String(cue.startTime)}-${String(cue.endTime)}`,
    start: cue.startTime,
    end: cue.endTime,
    text: cleanCueText(cue.text ?? ''),
    ...(track.language ? { lang: track.language } : {})
  }
}

/**
 * Generic adapter for HTML5 `<video>` elements with `<track>` or script-added text tracks
 * (ADR 0009). It hides the native rendering of the chosen track (ADR 0008) and reports the active
 * cue text; `stop()` restores the track modes the page had.
 */
export class TextTrackSource implements SubtitleSource {
  private track: TextTrack | null = null
  /** The track the viewer (or the page) had showing. */
  private shown: TextTrack | null = null
  private readonly savedModes = new Map<TextTrack, TextTrackMode>()
  private readonly onCueChange = (): void => {
    this.emit()
  }
  private readonly onTracksChange = (): void => {
    this.choose()
  }
  private readonly onTrackLoad = (): void => {
    // The cues of a `<track>` element arrived: language detection can read them before playback.
    this.emit()
  }
  private readonly trackElements = new Set<HTMLTrackElement>()

  /**
   * @param video - video element
   * @param onUpdate - called with the text to display (empty when nothing is said)
   * @param context - the current target language
   */
  constructor(
    private readonly video: HTMLVideoElement,
    private readonly onUpdate: UpdateFn,
    private readonly context: SourceContext = NO_CONTEXT
  ) {}

  /** True when the video has at least one subtitle or caption track. */
  get available(): boolean {
    return this.subtitleTracks().length > 0
  }

  /** True when the current track was showing: the viewer or the page turned it on. */
  get picked(): boolean {
    return this.track !== null && this.track === this.shown
  }

  /** Starts reading cues. */
  start(): void {
    const tracks = this.video.textTracks
    tracks.addEventListener('addtrack', this.onTracksChange)
    tracks.addEventListener('removetrack', this.onTracksChange)
    tracks.addEventListener('change', this.onTracksChange)
    this.choose()
  }

  /** Stops reading cues and gives the page its track modes back. */
  stop(): void {
    const tracks = this.video.textTracks
    tracks.removeEventListener('addtrack', this.onTracksChange)
    tracks.removeEventListener('removetrack', this.onTracksChange)
    tracks.removeEventListener('change', this.onTracksChange)
    for (const element of this.trackElements)
      element.removeEventListener('load', this.onTrackLoad)
    this.trackElements.clear()
    this.track?.removeEventListener('cuechange', this.onCueChange)
    this.track = null
    this.shown = null
    for (const [track, mode] of this.savedModes) track.mode = mode
    this.savedModes.clear()
  }

  /**
   * Lines of the chosen track from its start, for language detection; the text is untrusted.
   * @param limit - most distinct lines to read
   * @returns the lines loaded so far (empty without a track)
   */
  sample(limit: number): string[] {
    const cues = this.track?.cues
    if (!cues) return []
    const texts: string[] = []
    for (const item of cues) {
      const text = cleanCueText(
        (item as TextTrackCue & { text?: string }).text ?? ''
      )
      texts.push(text)
      if (texts.length >= limit) break
    }
    return sampleLines(texts, limit)
  }

  /**
   * Cues of the chosen track that overlap a time window, for the translation lookahead.
   * @param from - window start, in seconds of media time
   * @param to - window end, in seconds of media time
   * @returns the cues ordered by start time (empty without a track)
   */
  upcoming(from: number, to: number): Cue[] {
    const track = this.track
    const list = track?.cues
    if (!track || !list) return []
    const cues: Cue[] = []
    for (const item of list) {
      // The list is ordered by start time: nothing later can overlap the window.
      if (item.startTime >= to) break
      if (item.endTime > from) cues.push(toCue(item, track))
    }
    return cues
  }

  private subtitleTracks(): TextTrack[] {
    return [...this.video.textTracks].filter(isSubtitleTrack)
  }

  /** Follows the `<track>` elements of the video, also the ones the page adds later. */
  private followElements(): void {
    for (const element of this.video.querySelectorAll('track')) {
      if (this.trackElements.has(element)) continue
      this.trackElements.add(element)
      element.addEventListener('load', this.onTrackLoad)
    }
  }

  /**
   * Picks the track the viewer chose (the last "showing" one), else the best one to translate
   * (ADR 0043); a page that swaps its tracks for the next video gets a new choice. The chosen track is set to "hidden": cues still load and fire,
   * but the browser does not draw them.
   */
  private choose(): void {
    const tracks = this.subtitleTracks()
    this.followElements()
    for (const track of this.savedModes.keys())
      if (!tracks.includes(track)) this.savedModes.delete(track)
    const shown = tracks.find((track) => track.mode === 'showing')
    if (shown) this.shown = shown
    else if (this.shown && !tracks.includes(this.shown)) this.shown = null
    const next = this.shown ?? this.best(tracks)
    if (next !== this.track) {
      this.track?.removeEventListener('cuechange', this.onCueChange)
      this.track = next
      next?.addEventListener('cuechange', this.onCueChange)
    }
    for (const track of tracks) {
      if (!this.savedModes.has(track)) this.savedModes.set(track, track.mode)
      const wanted: TextTrackMode =
        track === next
          ? 'hidden'
          : track.mode === 'showing'
            ? 'disabled'
            : track.mode
      if (track.mode !== wanted) track.mode = wanted
    }
    this.emit()
  }

  /** The best track to translate when none is showing (a `default` track shows by itself). */
  private best(tracks: readonly TextTrack[]): TextTrack | null {
    const choices = tracks.map((track) => ({
      track,
      lang: track.language,
      isDefault: false,
      chosen: false
    }))
    return trackOrder(choices, this.context.target())[0]?.track ?? null
  }

  private emit(): void {
    const track = this.track
    const cues = track ? activeCues(track) : []
    this.onUpdate({
      text: joinActiveCues(cues),
      cues,
      lang: track && track.language !== '' ? track.language : null,
      track
    })
  }
}
