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

/** A late line is still spoken when it ends at most this much after its cue (ADR 0032). */
export const MAX_OVERRUN_MS = 1000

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
 * {@link MAX_FIT_RATE} times it when the line would not fit (ADR 0007).
 * @param estimateMs - estimated duration at rate 1
 * @param availableMs - real time left before the cue ends
 * @param playbackRate - video playback rate
 * @returns the rate to speak at
 */
export function fitRate(
  estimateMs: number,
  availableMs: number,
  playbackRate: number
): number {
  const base =
    playbackRate > 0 && Number.isFinite(playbackRate) ? playbackRate : 1
  const needed = availableMs > 0 ? estimateMs / availableMs : Infinity
  return Math.min(base * MAX_FIT_RATE, Math.max(base, needed))
}

interface Speaking {
  key: string
}

/**
 * Speaks the translated lines of one video in time with it (ADR 0007, 0032). Each line starts with
 * its cue, sped up to fit; a line that runs long delays the next one, which is dropped once it can
 * no longer end near its cue. The video is never paused and delay never builds up. Pause, seek and
 * buffering stop the voice; playback picks up from the current line.
 */
export class DubScheduler {
  readonly estimate = new SpeechEstimate()
  private voice: DubVoice | null = null
  private readonly done = new Set<string>()
  private speaking: Speaking | null = null
  private timer: number | null = null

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
    }
    this.voice = voice
    if (voice) this.tick()
    else this.clearTimer()
  }

  /** Looks for the line due now, or sets a timer for the next one. */
  tick(): void {
    this.clearTimer()
    const { voice } = this
    const { clock } = this.deps
    if (!voice || this.speaking) return
    if (clock.paused || clock.readyState < PLAYABLE) return
    const now = clock.currentTime
    for (const line of this.deps.lines(now, now + WINDOW_S)) {
      if (this.done.has(line.key) || line.end <= now) continue
      if (line.start > now + EARLY_S) {
        this.wake((line.start - EARLY_S - now) / this.rate())
        return
      }
      this.done.add(line.key)
      if (line.text.trim() === '' || !this.fits(line, now)) continue
      this.speak(line, voice, now)
      return
    }
  }

  /** The video paused or is buffering: stop the voice; the line is spoken again if it still fits. */
  pause(): void {
    this.clearTimer()
    const line = this.speaking
    this.stopLine()
    if (line) this.done.delete(line.key)
  }

  /** The video jumps: stop the voice and forget what was spoken, so rewinding speaks again. */
  seek(): void {
    this.clearTimer()
    this.stopLine()
    this.done.clear()
  }

  /** Stops the voice and every timer. */
  stop(): void {
    this.setVoice(null)
    this.done.clear()
  }

  private rate(): number {
    const rate = this.deps.clock.playbackRate
    return rate > 0 && Number.isFinite(rate) ? rate : 1
  }

  /** On time, or late but able to end within {@link MAX_OVERRUN_MS} of its cue at full speed. */
  private fits(line: DubLine, now: number): boolean {
    if (now - line.start <= ON_TIME_S) return true
    const left = ((line.end - now) * 1000) / this.rate()
    const fastest =
      this.estimate.estimate(line.text) / (MAX_FIT_RATE * this.rate())
    return fastest <= left + MAX_OVERRUN_MS
  }

  private speak(line: DubLine, voice: DubVoice, now: number): void {
    const engine = this.deps.engine()
    if (!engine) {
      this.deps.onFailure('no-voice')
      return
    }
    const available = ((line.end - now) * 1000) / this.rate()
    const rate = fitRate(
      this.estimate.estimate(line.text),
      available,
      this.rate()
    )
    const current: Speaking = { key: line.key }
    this.speaking = current
    this.deps.onSpeaking?.(true)
    engine
      .speak(line.text, { voice: voice.id, lang: voice.lang, rate })
      .then(
        (spokenMs) => {
          this.estimate.record(line.text, spokenMs, rate)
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
