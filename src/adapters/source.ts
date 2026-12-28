import type { Cue } from '@/shared/cue'

/**
 * What a subtitle source reports: the cues active now and their text, the language the track
 * declares and the track itself (an identity only: it changes when the source switches tracks).
 */
export interface SubtitleUpdate {
  text: string
  cues: Cue[]
  lang: string | null
  track: object | null
}

/** Receives every {@link SubtitleUpdate} of a source. */
export type UpdateFn = (update: SubtitleUpdate) => void

/**
 * Where the subtitles of one video come from (ADR 0033): the generic text track adapter or a
 * site adapter. Cue text is untrusted input.
 */
export interface SubtitleSource {
  /** True when the video has subtitles this source can read. */
  readonly available: boolean
  /**
   * True when the viewer picked the current track over the language spoken in the video, as far
   * as the site tells: lines already in the target language are then read aloud (ADR 0042).
   */
  readonly picked: boolean
  /** Starts reading cues; updates follow through the source's callback. */
  start(): void
  /** Stops reading and gives the page back what the source changed. */
  stop(): void
  /**
   * Lines of the current track from its start, for language detection.
   * @param limit - most distinct lines to read
   */
  sample(limit: number): string[]
  /**
   * Cues of the current track that overlap a window of media time, ordered by start.
   * @param from - window start, in seconds
   * @param to - window end, in seconds
   */
  upcoming(from: number, to: number): Cue[]
}

/** What a site adapter may ask the page's Dubwave about while it chooses a track. */
export interface SourceContext {
  /** The language Dubwave translates into now, or null when none is set. */
  target: () => string | null
}

/** A context with no target language, for sources built without one. */
export const NO_CONTEXT: SourceContext = { target: () => null }

/** A site adapter: which videos it serves and how to read their subtitles. */
export interface SiteAdapter {
  /** Short id, for tests and logs. */
  readonly id: string
  /**
   * True when this adapter reads the subtitles of the video.
   * @param video - video element
   * @param url - address of the frame that holds the video
   */
  matches(video: HTMLVideoElement, url: URL): boolean
  /**
   * Builds the source of one video.
   * @param video - video element
   * @param onUpdate - receives the updates
   * @param context - the page's Dubwave state the adapter may use (ADR 0040)
   */
  create(
    video: HTMLVideoElement,
    onUpdate: UpdateFn,
    context: SourceContext
  ): SubtitleSource
}
