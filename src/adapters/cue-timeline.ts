import { type Cue, sampleLines } from '@/shared/cue'

/**
 * The cues of a list that are active at a moment of media time.
 * @param cues - cues ordered by start time
 * @param now - media time, in seconds
 * @returns the cues with `start <= now < end`
 */
export function cuesAt(cues: readonly Cue[], now: number): Cue[] {
  const active: Cue[] = []
  for (const cue of cues) {
    if (cue.start > now) break
    if (now < cue.end) active.push(cue)
  }
  return active
}

/**
 * The cues of a list that overlap a window of media time, for the translation lookahead.
 * @param cues - cues ordered by start time
 * @param from - window start, in seconds
 * @param to - window end, in seconds
 * @returns the overlapping cues, ordered by start
 */
export function cuesBetween(
  cues: readonly Cue[],
  from: number,
  to: number
): Cue[] {
  const found: Cue[] = []
  for (const cue of cues) {
    // The list is ordered by start time: nothing later can overlap the window.
    if (cue.start >= to) break
    if (cue.end > from) found.push(cue)
  }
  return found
}

/**
 * The first distinct lines of a cue list, for language detection.
 * @param cues - cues ordered by start time
 * @param limit - most lines to return
 * @returns the lines
 */
export function sampleCues(cues: readonly Cue[], limit: number): string[] {
  return sampleLines(
    cues.slice(0, limit * 2).map((cue) => cue.text),
    limit
  )
}
