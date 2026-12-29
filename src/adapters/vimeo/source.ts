import type { Cue } from '@/shared/cue'

import {
  type CaptionFile,
  CaptionFiles,
  loadDetachedTrack,
  type TrackLoader
} from '../caption-files'
import type {
  SiteAdapter,
  SourceContext,
  SubtitleSource,
  UpdateFn
} from '../source'
import { isVimeoUrl } from './pages'

/** Hides the Vimeo player's own caption layer while Dubwave reads the captions (ADR 0008). */
export const HIDE_CAPTIONS = '.vp-captions { display: none !important; }'

/** The element around the Vimeo player's video. */
export const PLAYER_SELECTOR = '.vp-video-wrapper'

const SUBTITLE_KINDS = new Set(['subtitles', 'captions'])
const TRACK_EVENTS = ['change', 'addtrack', 'removetrack'] as const

/**
 * Subtitles of the Vimeo player (ADR 0040). The player lists its caption files as `<track>`
 * elements and resets any track mode it did not set, so this source never changes them: it
 * reads the chosen file through {@link CaptionFiles}.
 */
export class VimeoSource implements SubtitleSource {
  private readonly files: CaptionFiles
  private observer: MutationObserver | null = null
  private readonly onTracks = (): void => {
    this.files.offer(this.playerTracks())
  }

  /**
   * @param video - the player's video element
   * @param onUpdate - receives the updates
   * @param context - the current target language
   * @param loadTrack - loads a caption file (replaced in tests)
   */
  constructor(
    private readonly video: HTMLVideoElement,
    onUpdate: UpdateFn,
    context: SourceContext,
    loadTrack: TrackLoader = loadDetachedTrack
  ) {
    this.files = new CaptionFiles(
      video,
      onUpdate,
      context,
      HIDE_CAPTIONS,
      loadTrack
    )
  }

  /** True when the player lists at least one caption file. */
  get available(): boolean {
    return this.playerTracks().length > 0
  }

  /** True when the loaded file is the one the viewer turned on in the CC menu. */
  get picked(): boolean {
    return this.files.picked
  }

  /** Starts following the player's tracks and time, and hides its caption layer. */
  start(): void {
    this.files.start()
    for (const type of TRACK_EVENTS)
      this.video.textTracks.addEventListener(type, this.onTracks)
    // The player swaps its `<track>` elements when it loads another video.
    this.observer = new MutationObserver(this.onTracks)
    this.observer.observe(this.video, { childList: true })
    this.onTracks()
  }

  /** Stops following the player and shows its caption layer again. */
  stop(): void {
    for (const type of TRACK_EVENTS)
      this.video.textTracks.removeEventListener(type, this.onTracks)
    this.observer?.disconnect()
    this.observer = null
    this.files.stop()
  }

  /**
   * @param limit - most distinct lines to read
   * @returns the first lines of the loaded file, for language detection
   */
  sample(limit: number): string[] {
    return this.files.sample(limit)
  }

  /**
   * @param from - window start, in seconds
   * @param to - window end, in seconds
   * @returns the cues overlapping the window, ordered by start
   */
  upcoming(from: number, to: number): Cue[] {
    return this.files.upcoming(from, to)
  }

  private playerTracks(): CaptionFile[] {
    const tracks: CaptionFile[] = []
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
}

/** The Vimeo site adapter: videos inside the Vimeo player on Vimeo pages and embeds. */
export const vimeoAdapter: SiteAdapter = {
  id: 'vimeo',
  matches: (video, url) =>
    isVimeoUrl(url) && video.closest(PLAYER_SELECTOR) !== null,
  create: (video, onUpdate, context) =>
    new VimeoSource(video, onUpdate, context)
}
