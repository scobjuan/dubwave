import { cleanCueText, type Cue } from '@/shared/cue'

/** Most events read from one payload; a feature film has a few thousand. */
export const MAX_EVENTS = 20_000

interface Json3Event {
  tStartMs?: unknown
  dDurationMs?: unknown
  aAppend?: unknown
  segs?: unknown
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isTime = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0

const segText = (segs: unknown): string => {
  if (!Array.isArray(segs)) return ''
  return segs
    .map((seg) =>
      isRecord(seg) && typeof seg.utf8 === 'string' ? seg.utf8 : ''
    )
    .join('')
}

/**
 * Reads YouTube's `json3` timed text (ADR 0033) into cues. Events without text, appended line
 * breaks and malformed events are skipped. Automatic captions keep a line on screen until a later
 * one replaces it, so a cue ends where the next one starts.
 * @param body - response body, untrusted
 * @param lang - language of the track
 * @returns the cues ordered by start, or null when the body is not a `json3` payload
 */
export function parseJson3(body: string, lang: string): Cue[] | null {
  let data: unknown
  try {
    data = JSON.parse(body)
  } catch {
    return null
  }
  if (!isRecord(data) || !Array.isArray(data.events)) return null
  const cues: Cue[] = []
  for (const item of data.events.slice(0, MAX_EVENTS) as unknown[]) {
    if (!isRecord(item)) continue
    const event = item as Json3Event
    if (event.aAppend !== undefined) continue
    if (!isTime(event.tStartMs) || !isTime(event.dDurationMs)) continue
    const text = cleanCueText(segText(event.segs))
    if (!text) continue
    const start = event.tStartMs / 1000
    cues.push({
      id: `yt-${String(event.tStartMs)}-${String(cues.length)}`,
      start,
      end: start + event.dDurationMs / 1000,
      text,
      lang
    })
  }
  cues.sort((a, b) => a.start - b.start)
  for (let index = 0; index < cues.length - 1; index++) {
    const cue = cues[index]
    const next = cues[index + 1]
    if (cue && next && next.start > cue.start && next.start < cue.end)
      cue.end = next.start
  }
  return cues
}
