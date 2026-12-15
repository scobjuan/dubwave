import type { SiteAdapter, SubtitleSource, UpdateFn } from './source'
import { TextTrackSource } from './text-track-source'
import { youtubeAdapter } from './youtube/source'

/** Site adapters, asked in order before the generic text track adapter (ADR 0033). */
export const SITE_ADAPTERS: readonly SiteAdapter[] = [youtubeAdapter]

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
 * @returns the source, not started yet
 */
export function createSource(
  video: HTMLVideoElement,
  onUpdate: UpdateFn,
  adapters: readonly SiteAdapter[] = SITE_ADAPTERS
): SubtitleSource {
  const url = frameUrl(video)
  const adapter = url
    ? adapters.find((candidate) => candidate.matches(video, url))
    : undefined
  return adapter
    ? adapter.create(video, onUpdate)
    : new TextTrackSource(video, onUpdate)
}
