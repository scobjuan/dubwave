import {
  type SpeechEngine,
  SpeechError,
  type SpeechFailure
} from '@/speech/engine'

/** A translated line to speak, timed on the video clock (seconds). */
export interface DubLine {
  /** Stable identity of the cue, so each line is spoken once per pass. */
  key: string
  start: number
  end: number
  /** Translated text (untrusted, never logged). */
  text: string
}

/** The part of the video the scheduler follows. */
export interface DubClock {
  readonly currentTime: number
  readonly paused: boolean
  readonly playbackRate: number
  /** `HTMLMediaElement.readyState`: below {@link PLAYABLE} the video is buffering. */
  readonly readyState: number
}

/** Voice of the dub: the chosen voice id (or none) and the target language. */
export interface DubVoice {
  id: string | null
  lang: string
}

/** Timers of the frame. */
export interface DubTimers {
  setTimeout: (callback: () => void, ms: number) => number
  clearTimeout: (id: number) => void
}

/** A failure the viewer should hear about (an interruption is Dubwave's own doing). */
export type DubFailure = Exclude<SpeechFailure, 'interrupted'>

/** What the scheduler needs from the video session. */
export interface DubSchedulerDeps {
  clock: DubClock
  /** The engine, created on first use (null when the browser has no speech synthesis). */
  engine: () => SpeechEngine | null
  /** Translated lines overlapping a window of the video clock, ordered by start. */
  lines: (from: number, to: number) => DubLine[]
  timers: DubTimers
  onFailure: (reason: DubFailure) => void
  /** Speech started or ended (ducking follows it). */
  onSpeaking?: (speaking: boolean) => void
}

/** Fastest fit: the voice speeds up to 1.5 times its pace to fit a cue (ADR 0007). */
export const MAX_FIT_RATE = 1.5

/** Lines are started this early: speech starts about 100 ms after `speak()` in Chromium. */
export const EARLY_S = 0.1

/** A line started within this time of its cue start is on time (event and timer jitter). */
export const ON_TIME_S = 0.3

/**
 * A line already running when the dub starts (or after a seek) is spoken only if it ends at most
 * this much after its cue (ADR 0032).
 */
export const MAX_OVERRUN_MS = 1000

/** Fastest catch-up: lines the voice fell behind on are spoken up to twice its pace (ADR 0035). */
export const MAX_CATCHUP_RATE = 2

/** Most lines joined into one utterance when the voice fell behind (ADR 0035). */
export const MAX_JOIN_LINES = 4

/**
 * Lines whose cue ended longer ago than this are not spoken: the voice only falls this far behind
 * when the translator or the system voice stalled (ADR 0035).
 */
export const MAX_LAG_S = 15

/** How far ahead the next cue start is looked up for the timer. */
export const WINDOW_S = 30

/** `HTMLMediaElement.HAVE_FUTURE_DATA`: the video can play on. */
export const PLAYABLE = 3

/** Duration estimate at rate 1 (ADR 0031: espeak-ng Spanish, both browsers within 10%). */
export const ESTIMATE_BASE_MS = 430
export const ESTIMATE_PER_CHAR_MS = 60

/** Weight of each new measurement in the calibrated time per character. */
export const CALIBRATION_WEIGHT = 0.3

/** Shorter lines say little about the time per character and are not measured. */
export const CALIBRATION_MIN_CHARS = 12

/** Bounds of the calibrated time per character at rate 1. */
export const MIN_PER_CHAR_MS = 20
export const MAX_PER_CHAR_MS = 200

/**
 * Speech duration estimate, calibrated with the times the engine reports (ADR 0031 and 0032).
 */
export class SpeechEstimate {
  private perChar = ESTIMATE_PER_CHAR_MS

  /** Time per character at rate 1, as calibrated so far. */
  get perCharMs(): number {
    return this.perChar
  }

  /**
   * Estimates how long a line takes.
   * @param text - line to speak
   * @returns milliseconds at rate 1
   */
  estimate(text: string): number {
    return ESTIMATE_BASE_MS + this.perChar * text.length
  }

  /**
   * Learns from a spoken line.
   * @param text - the line
   * @param spokenMs - time from the start of speech to its end
   * @param rate - rate it was spoken at
   */
  record(text: string, spokenMs: number, rate: number): void {
    if (text.length < CALIBRATION_MIN_CHARS || !(spokenMs > 0) || !(rate > 0))
      return
    const measured = (spokenMs * rate - ESTIMATE_BASE_MS) / text.length
    const bounded = Math.min(
      MAX_PER_CHAR_MS,
      Math.max(MIN_PER_CHAR_MS, measured)
    )
    this.perChar += CALIBRATION_WEIGHT * (bounded - this.perChar)
  }

  /** Forgets the calibration (another voice). */
  reset(): void {
    this.perChar = ESTIMATE_PER_CHAR_MS
  }
}

/**
 * The speech rate that fits a line in the time it has: the video's playback rate, sped up to
 * `maxFactor` times it when the line would not fit (ADR 0007, ADR 0035).
 * @param estimateMs - estimated duration at rate 1
 * @param availableMs - real time left before the cue ends
 * @param playbackRate - video playback rate
 * @param maxFactor - fastest speed-up: {@link MAX_FIT_RATE} on time, {@link MAX_CATCHUP_RATE}
 *   behind
 * @returns the rate to speak at
 */
export function fitRate(
  estimateMs: number,
  availableMs: number,
  playbackRate: number,
  maxFactor = MAX_FIT_RATE
): number {
  const base =
    playbackRate > 0 && Number.isFinite(playbackRate) ? playbackRate : 1
  const needed = availableMs > 0 ? estimateMs / availableMs : Infinity
  return Math.min(base * maxFactor, Math.max(base, needed))
}

/** The utterance in progress: its lines, and the cursor before it (restored on pause). */
interface Speaking {
  keys: string[]
  cursor: number
}

/**
 * Speaks the translated lines of one video in time with it (ADR 0007, 0032, 0035). Each line
 * starts with its cue, sped up to fit. A line that runs long delays the next ones; they are never
 * dropped: once the voice is free, the lines it owes are joined into one utterance and spoken up
 * to {@link MAX_CATCHUP_RATE} times faster, so the delay shrinks again. The video is never paused.
 * Pause, seek and buffering stop the voice; playback picks up from the current line.
 */
export class DubScheduler {
  readonly estimate = new SpeechEstimate()
  private voice: DubVoice | null = null
  private readonly done = new Set<string>()
  private speaking: Speaking | null = null
  private timer: number | null = null
  /** Video time this pass started at: earlier lines are spoken only if they still fit. */
  private since: number | null = null
  /** Start of the last line spoken: earlier lines are behind the voice and stay unsaid. */
  private cursor = Number.NEGATIVE_INFINITY

  /**
   * @param deps - video clock, engine, lines, timers and callbacks
   */
  constructor(private readonly deps: DubSchedulerDeps) {}

  /** True while a line is being spoken. */
  get isSpeaking(): boolean {
    return this.speaking !== null
  }

  /**
   * Sets the voice, or null to stop dubbing (Dubwave off, subtitles-only mode, no language pair).
   * @param voice - voice and language
   */
  setVoice(voice: DubVoice | null): void {
    const same =
      voice?.id === this.voice?.id && voice?.lang === this.voice?.lang
    if (!same) {
      this.estimate.reset()
      this.stopLine()
      this.restart()
    }
    this.voice = voice
    if (voice) this.tick()
    else this.clearTimer()
  }

  /** Speaks the lines due now (joined when the voice is behind), or sets a timer for the next. */
  tick(): void {
    this.clearTimer()
    const { voice } = this
    const { clock } = this.deps
    if (!voice || this.speaking) return
    if (clock.paused || clock.readyState < PLAYABLE) return
    const now = clock.currentTime
    const since = (this.since ??= now)
    const due: DubLine[] = []
    for (const line of this.deps.lines(now - MAX_LAG_S, now + WINDOW_S)) {
      if (this.done.has(line.key) || line.start < this.cursor) continue
      if (line.start > now + EARLY_S) {
        if (due.length === 0)
          this.wake((line.start - EARLY_S - now) / this.rate())
        break
      }
      this.done.add(line.key)
      if (line.text.trim() === '') continue
      // A line already running when this pass started is said only if it still fits.
      if (line.start < since - ON_TIME_S && !this.fits(line, now)) continue
      due.push(line)
      if (due.length === MAX_JOIN_LINES) break
    }
    if (due.length > 0) this.speak(due, voice, now)
  }

  /** The video paused or is buffering: stop the voice; its lines are spoken again on play. */
  pause(): void {
    this.clearTimer()
    const current = this.speaking
    this.stopLine()
    if (!current) return
    for (const key of current.keys) this.done.delete(key)
    this.cursor = current.cursor
  }

  /** The video jumps: stop the voice and forget what was spoken, so rewinding speaks again. */
  seek(): void {
    this.clearTimer()
    this.stopLine()
    this.restart()
  }

  /** Stops the voice and every timer. */
  stop(): void {
    this.setVoice(null)
    this.restart()
  }

  /** Starts a new pass from the current position. */
  private restart(): void {
    this.done.clear()
    this.since = null
    this.cursor = Number.NEGATIVE_INFINITY
  }

  private rate(): number {
    const rate = this.deps.clock.playbackRate
    return rate > 0 && Number.isFinite(rate) ? rate : 1
  }

  /** Still running and able to end within {@link MAX_OVERRUN_MS} of its cue at full speed. */
  private fits(line: DubLine, now: number): boolean {
    if (line.end <= now) return false
    const left = ((line.end - now) * 1000) / this.rate()
    const fastest =
      this.estimate.estimate(line.text) / (MAX_FIT_RATE * this.rate())
    return fastest <= left + MAX_OVERRUN_MS
  }

  private speak(lines: DubLine[], voice: DubVoice, now: number): void {
    const engine = this.deps.engine()
    if (!engine) {
      this.deps.onFailure('no-voice')
      return
    }
    const first = lines[0]
    const last = lines.at(-1)
    if (!first || !last) return
    const text = lines.map((line) => line.text.trim()).join(' ')
    const behind = now - first.start > ON_TIME_S
    const available = ((last.end - now) * 1000) / this.rate()
    const rate = fitRate(
      this.estimate.estimate(text),
      available,
      this.rate(),
      behind ? MAX_CATCHUP_RATE : MAX_FIT_RATE
    )
    const current: Speaking = {
      keys: lines.map((line) => line.key),
      cursor: this.cursor
    }
    this.cursor = last.start
    this.speaking = current
    this.deps.onSpeaking?.(true)
    engine
      .speak(text, { voice: voice.id, lang: voice.lang, rate })
      .then(
        (spokenMs) => {
          this.estimate.record(text, spokenMs, rate)
        },
        (error: unknown) => {
          const reason = error instanceof SpeechError ? error.reason : 'failed'
          if (reason !== 'interrupted' && this.speaking === current)
            this.deps.onFailure(reason)
        }
      )
      .finally(() => {
        if (this.speaking !== current) return
        this.speaking = null
        this.deps.onSpeaking?.(false)
        this.tick()
      })
      .catch(() => undefined)
  }

  private stopLine(): void {
    if (!this.speaking) return
    this.speaking = null
    this.deps.engine()?.cancel()
    this.deps.onSpeaking?.(false)
  }

  private wake(seconds: number): void {
    this.timer = this.deps.timers.setTimeout(
      () => {
        this.timer = null
        this.tick()
      },
      Math.max(0, seconds * 1000)
    )
  }

  private clearTimer(): void {
    if (this.timer === null) return
    this.deps.timers.clearTimeout(this.timer)
    this.timer = null
  }
}
