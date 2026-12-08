import { primaryLanguage } from '@/shared/languages'

/** One candidate of the browser's language detector (`i18n.detectLanguage`). */
export interface DetectedLanguage {
  language: string
  percentage: number
}

/** What the browser's language detector answers. */
export interface DetectionResult {
  isReliable: boolean
  languages: DetectedLanguage[]
}

/** Runs the browser's on-device language detector on a text. */
export type DetectFn = (text: string) => Promise<DetectionResult>

/** Fewest distinct lines the detector gets: one short line is often wrong (ADR 0027). */
export const MIN_LINES = 5

/** Fewest characters the detector gets, so that five interjections are not enough. */
export const MIN_CHARS = 60

/** Most lines one detection reads; a track that still fails at this size is left unknown. */
export const MAX_LINES = 40

/** Tags that name no language: the track language is treated as missing. */
const NO_LANGUAGE = new Set(['und', 'zxx', 'mul', 'mis'])

/**
 * The language a track declares, when it names one.
 * @param tag - declared language tag (untrusted page data)
 * @returns the primary language, or null when it is missing, malformed or names no language
 */
export function declaredLanguage(tag: string | null): string | null {
  const primary = tag === null ? null : primaryLanguage(tag)
  return primary && !NO_LANGUAGE.has(primary) ? primary : null
}

const enoughText = (lines: readonly string[]): boolean =>
  lines.length >= MIN_LINES &&
  lines.reduce((sum, line) => sum + line.length, 0) >= MIN_CHARS

/**
 * Detects the language of subtitle lines on the device.
 * @param lines - distinct subtitle lines (untrusted text, never logged)
 * @param detect - the browser's detector
 * @returns the primary language, or null when the sample is too short or the answer is unsure
 */
export async function detectLanguage(
  lines: readonly string[],
  detect: DetectFn
): Promise<string | null> {
  if (!enoughText(lines)) return null
  try {
    const result = await detect(lines.slice(0, MAX_LINES).join('\n'))
    if (!result.isReliable) return null
    const best = [...result.languages].sort(
      (a, b) => b.percentage - a.percentage
    )[0]
    return best ? declaredLanguage(best.language) : null
  } catch {
    // A detector that fails is the same as an unsure answer.
    return null
  }
}

/**
 * Source language of one subtitle track (ADR 0011, ADR 0027): the declared track language when
 * it names one, otherwise the on-device detector on up to {@link MAX_LINES} of the track's lines.
 * Detection starts once {@link MIN_LINES} lines are known and, when unsure, tries again once the
 * track has twice as many lines; after an unsure answer on {@link MAX_LINES} lines the language
 * stays unknown for that track.
 */
export class SourceLanguage {
  private current: string | null = null
  private declared = false
  private nextSize = MIN_LINES
  private running = false
  private done = false
  private generation = 0

  /**
   * @param detect - the browser's detector
   * @param onChange - called when the language changes (null when unknown), and when the
   *   detector gives up
   */
  constructor(
    private readonly detect: DetectFn,
    private readonly onChange: (language: string | null) => void
  ) {}

  /** True once the detector gave up on this track: its language stays unknown. */
  get gaveUp(): boolean {
    return this.done && this.current === null
  }

  /** The known source language, or null. */
  get language(): string | null {
    return this.current
  }

  /**
   * Follows the track: call it on every subtitle update.
   * @param tag - language the track declares, if any
   * @param sample - reads up to `limit` distinct lines of the track (only called when detection
   *   needs them)
   */
  update(tag: string | null, sample: (limit: number) => string[]): void {
    const declared = declaredLanguage(tag)
    if (declared) {
      // A declaration wins over a detection still running.
      if (!this.declared) this.generation++
      this.declared = true
      this.running = false
      this.set(declared)
      return
    }
    if (this.declared) this.reset()
    if (this.current || this.running || this.done) return
    const lines = sample(MAX_LINES)
    if (lines.length < this.nextSize || !enoughText(lines)) return
    this.running = true
    const generation = this.generation
    void detectLanguage(lines, this.detect).then((language) => {
      if (generation !== this.generation) return
      this.running = false
      if (language) this.set(language)
      else if (lines.length >= MAX_LINES) {
        this.done = true
        this.onChange(null)
      } else this.nextSize = Math.min(lines.length * 2, MAX_LINES)
    })
  }

  /** Forgets the language: the source switched to another track. */
  reset(): void {
    this.generation++
    this.declared = false
    this.running = false
    this.done = false
    this.nextSize = MIN_LINES
    this.set(null)
  }

  private set(language: string | null): void {
    if (language === this.current) return
    this.current = language
    this.onChange(language)
  }
}
