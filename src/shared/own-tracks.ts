/**
 * Text tracks created by Dubwave itself (the fullscreen fallback). Subtitle sources must ignore
 * them, or Dubwave would read back its own lines.
 */
const ownTracks = new WeakSet<TextTrack>()

/**
 * Marks a text track as created by Dubwave.
 * @param track - track to mark
 */
export function markOwnTrack(track: TextTrack): void {
  ownTracks.add(track)
}

/**
 * Tells whether Dubwave created a text track.
 * @param track - any text track
 * @returns true for Dubwave's own tracks
 */
export function isOwnTrack(track: TextTrack): boolean {
  return ownTracks.has(track)
}
