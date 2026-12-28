import type { Cue } from '@/shared/cue'

import {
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
import { isUdemyUrl } from './pages'
import {
  EXTENSION_TAG,
  type ExtensionMessage,
  parsePageMessage
} from './protocol'

/** Hides the captions Udemy draws, in lectures and in course previews (ADR 0008). */
export const HIDE_CAPTIONS =
  '[data-purpose="captions-cue-text"], [class*="_caption-container_"] { display: none !important; }'

/**
 * Subtitles of the Udemy player (ADR 0044). The player has no text tracks: the page script
 * reports its list of caption files, and this source reads the chosen one through
 * {@link CaptionFiles}.
 */
export class UdemySource implements SubtitleSource {
  private readonly files: CaptionFiles
  private readonly win: Window
  private count = 0
  private readonly onMessage = (event: MessageEvent): void => {
    try {
      if (event.source !== this.win) return
      if (event.origin !== this.win.location.origin) return
      const message = parsePageMessage(event.data)
      if (!message) return
      this.count = message.captions.length
      this.files.offer(
        message.captions.map((caption) => ({ ...caption, isDefault: false }))
      )
    } catch {
      // A broken message never breaks the page.
    }
  }

  /**
   * @param video - the player's video element
   * @param onUpdate - receives the updates
   * @param context - the current target language
   * @param loadTrack - loads a caption file (replaced in tests)
   */
  constructor(
    video: HTMLVideoElement,
    onUpdate: UpdateFn,
    context: SourceContext,
    loadTrack: TrackLoader = loadDetachedTrack
  ) {
    this.win = video.ownerDocument.defaultView ?? window
    this.files = new CaptionFiles(
      video,
      onUpdate,
      context,
      HIDE_CAPTIONS,
      loadTrack
    )
  }

  /** True once the page script reported at least one caption file. */
  get available(): boolean {
    return this.count > 0
  }

  /** True when the loaded file is the one the viewer turned on in the player. */
  get picked(): boolean {
    return this.files.picked
  }

  /** Hides Udemy's captions and asks the page script for the player's files. */
  start(): void {
    this.win.addEventListener('message', this.onMessage)
    this.files.start()
    this.send('enable')
  }

  /** Stops listening and shows Udemy's captions again. */
  stop(): void {
    this.win.removeEventListener('message', this.onMessage)
    this.files.stop()
    this.send('disable')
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

  private send(kind: ExtensionMessage['kind']): void {
    const message: ExtensionMessage = { tag: EXTENSION_TAG, kind }
    this.win.postMessage(message, this.win.location.origin)
  }
}

/** The Udemy site adapter: the videos of Udemy's lectures and course previews. */
export const udemyAdapter: SiteAdapter = {
  id: 'udemy',
  matches: (_video, url) => isUdemyUrl(url),
  create: (video, onUpdate, context) =>
    new UdemySource(video, onUpdate, context)
}
