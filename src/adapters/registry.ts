import {
  NO_CONTEXT,
  type SiteAdapter,
  type SourceContext,
  type SubtitleSource,
  type UpdateFn
} from './source'
import { TextTrackSource } from './text-track-source'
import { udemyAdapter } from './udemy/source'
import { vimeoAdapter } from './vimeo/source'
import { youtubeAdapter } from './youtube/source'

/** Site adapters, asked in order before the generic text track adapter (ADR 0033, ADR 0040, ADR 0044). */
export const SITE_ADAPTERS: readonly SiteAdapter[] = [
  youtubeAdapter,
  vimeoAdapter,
  udemyAdapter
]

const frameUrl = (video: HTMLVideoElement): URL | null => {
  try {
    return new URL(video.ownerDocument.location.href)
  } catch {
    return null
  }
}

/**
 * Picks the subtitle source of a video: the first site adapter that matches it, else the generic
 * HTML5 text track adapter.
 * @param video - video element
 * @param onUpdate - receives the source's updates
 * @param adapters - site adapters to ask, in order
 * @param context - the page's Dubwave state, for the site adapter
 * @returns the source, not started yet
 */
export function createSource(
  video: HTMLVideoElement,
  onUpdate: UpdateFn,
  adapters: readonly SiteAdapter[] = SITE_ADAPTERS,
  context: SourceContext = NO_CONTEXT
): SubtitleSource {
  const url = frameUrl(video)
  const adapter = url
    ? adapters.find((candidate) => candidate.matches(video, url))
    : undefined
  return adapter
    ? adapter.create(video, onUpdate, context)
    : new TextTrackSource(video, onUpdate, context)
}
