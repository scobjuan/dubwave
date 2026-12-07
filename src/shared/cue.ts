/** A subtitle line with its timing in seconds, normalized from any source (PLAN.md section 3). */
export interface Cue {
  id: string
  start: number
  end: number
  text: string
  lang?: string
}

const ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&nbsp;': ' ',
  '&lrm;': '',
  '&rlm;': ''
}

/**
 * Turns raw subtitle markup (WebVTT tags such as `<i>` or `<v Speaker>`, basic entities) into
 * plain text. The result is untrusted text, rendered with `textContent` only.
 * @param raw - cue text as delivered by the source
 * @returns plain text with one line per subtitle line
 */
export function cleanCueText(raw: string): string {
  return raw
    .replace(/<[^>]*>/g, '')
    .replace(
      /&(amp|lt|gt|quot|#39|nbsp|lrm|rlm);/g,
      (entity) => ENTITIES[entity] ?? ''
    )
    .split(/\r?\n/)
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter((line) => line.length > 0)
    .join('\n')
}

/**
 * Joins the cues active at the same moment into the text to display.
 * @param cues - active cues, in any order
 * @returns their text ordered by start time, one cue per line
 */
export function joinActiveCues(cues: readonly Cue[]): string {
  return [...cues]
    .sort((a, b) => a.start - b.start)
    .map((cue) => cue.text)
    .filter((text) => text.length > 0)
    .join('\n')
}

/**
 * Distinct, non-empty lines of a subtitle sample, in order.
 * @param texts - cue texts, one cue per item (a cue may hold several lines)
 * @param limit - most lines to keep
 * @returns the lines
 */
export function sampleLines(texts: readonly string[], limit: number): string[] {
  const seen = new Set<string>()
  for (const text of texts) {
    for (const raw of text.split('\n')) {
      const line = raw.trim()
      if (line !== '') seen.add(line)
      if (seen.size >= limit) return [...seen]
    }
  }
  return [...seen]
}
