import { isTargetLanguage, primaryLanguage } from '@/shared/languages'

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
 * Orders the player's tracks by preference (ADR 0040, ADR 0043): the track the viewer turned on; else a
 * track in a language Dubwave translates that is not the target, the default one first; else
 * the default track; else the rest in the page's order.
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
