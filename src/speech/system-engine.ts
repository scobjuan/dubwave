import { primaryLanguage } from '@/shared/languages'
import {
  type SpeakOptions,
  type SpeechEngine,
  SpeechError,
  type SpeechFailure,
  type VoiceInfo
} from '@/speech/engine'
import { compareVoices } from '@/speech/voice-groups'

/** The part of a system voice the engine reads (`SpeechSynthesisVoice`). */
export interface SystemVoice {
  readonly voiceURI: string
  readonly name: string
  readonly lang: string
  readonly default: boolean
  readonly localService: boolean
}

/** The part of an utterance the engine sets and listens to (`SpeechSynthesisUtterance`). */
export interface SystemUtterance {
  voice: SystemVoice | null
  lang: string
  rate: number
  onstart: (() => void) | null
  onend: (() => void) | null
  onerror: ((event: { error: string }) => void) | null
}

/** The part of `speechSynthesis` the engine uses. */
export interface SystemSynthesis {
  readonly paused: boolean
  readonly speaking: boolean
  readonly pending: boolean
  getVoices: () => SystemVoice[]
  speak: (utterance: SystemUtterance) => void
  cancel: () => void
  resume: () => void
  addEventListener: (type: 'voiceschanged', listener: () => void) => void
  removeEventListener: (type: 'voiceschanged', listener: () => void) => void
}

/** What the engine needs from the window it speaks in. */
export interface SystemSpeechDeps {
  synth: SystemSynthesis
  utterance: (text: string) => SystemUtterance
  now: () => number
  setTimeout: (callback: () => void, ms: number) => number
  clearTimeout: (id: number) => void
}

/**
 * Longest wait for the first voice list: Chromium fills it after `voiceschanged`, and with Speech
 * Dispatcher on Linux that came 2.3 to 3 s after the page loaded (ADR 0032). The wait ends as soon
 * as the list arrives; only a system without voices waits it out.
 */
export const VOICES_WAIT_MS = 10_000

/**
 * A line whose start event has not come by then is said once more after clearing the browser's
 * queue, then given up as `failed`: Chromium on Windows can keep a cancelled line in its queue,
 * and nothing after it ever starts until the browser restarts (owner's report 2026-12-15).
 */
export const START_TIMEOUT_MS = 3000

/** Watchdog base: a line with no end event by then is given up as `failed`. */
export const WATCHDOG_BASE_MS = 4000

/** Watchdog time per character at rate 1 (about four times a slow speaker). */
export const WATCHDOG_MS_PER_CHAR = 250

/** Lowest and highest rate passed to the system (the Web Speech API range). */
export const MIN_RATE = 0.1
export const MAX_RATE = 10

/**
 * Browser error codes mapped to the engine's reasons. `canceled` and `interrupted` also come
 * from a page calling `speechSynthesis.cancel()`; Dubwave's own cancels never reach here.
 */
const FAILURES: Record<string, SpeechFailure> = {
  canceled: 'interrupted',
  interrupted: 'interrupted',
  'not-allowed': 'not-allowed',
  'language-unavailable': 'no-voice',
  'voice-unavailable': 'no-voice'
}

/** Prefix of Firefox's platform voices (Speech Dispatcher, SAPI, macOS): all on the device. */
export const FIREFOX_VOICE_PREFIX = 'urn:moz-tts:'

/**
 * Tells whether a voice runs on the device. Firefox reports its Speech Dispatcher voices with
 * `localService: false`, although Firefox has no network voices (ADR 0031).
 * @param voice - system voice
 * @returns true when speaking with it sends nothing over the network
 */
export function isOnDevice(voice: SystemVoice): boolean {
  return voice.localService || voice.voiceURI.startsWith(FIREFOX_VOICE_PREFIX)
}

interface Line {
  utterance: SystemUtterance | null
  started: number | null
  watchdog: number
  startTimer: number
  settle: (failure: SpeechFailure | null) => void
}

const detach = (utterance: SystemUtterance | null): void => {
  if (!utterance) return
  utterance.onstart = null
  utterance.onend = null
  utterance.onerror = null
}

const clampRate = (rate: number): number =>
  Number.isFinite(rate) ? Math.min(MAX_RATE, Math.max(MIN_RATE, rate)) : 1

/**
 * Speech with the system voices of the browser (`speechSynthesis`, ADR 0031). It runs in the
 * content script of the video's frame. Only voices that run on the device are used: network
 * voices would send subtitle text to a server.
 */
export class SystemSpeechEngine implements SpeechEngine {
  readonly id = 'system'
  private current: Line | null = null
  /** Counts calls to {@link speak}, so a line that waited for voices knows it was replaced. */
  private calls = 0

  /**
   * @param deps - the window's synthesis and timers
   */
  constructor(private readonly deps: SystemSpeechDeps) {}

  /**
   * Lists the device voices of a language.
   * @param language - BCP 47 tag
   * @returns local voices in {@link compareVoices} order
   */
  async voices(language: string): Promise<VoiceInfo[]> {
    const wanted = primaryLanguage(language)
    if (wanted === null) return []
    const all = await this.systemVoices()
    return all
      .filter(
        (voice) => isOnDevice(voice) && primaryLanguage(voice.lang) === wanted
      )
      .map((voice) => ({
        id: voice.voiceURI,
        name: voice.name,
        lang: voice.lang,
        isDefault: voice.default
      }))
      .sort(compareVoices)
  }

  /**
   * Speaks one line, stopping the line in progress.
   * @param text - line to speak (untrusted text, never logged)
   * @param options - voice, language and speed
   * @returns milliseconds from the start of speech to its end
   */
  async speak(text: string, options: SpeakOptions): Promise<number> {
    this.cancel()
    const call = ++this.calls
    const voices = await this.voices(options.lang)
    if (call !== this.calls) throw new SpeechError('interrupted')
    if (voices.length === 0) throw new SpeechError('no-voice')
    const voice = this.pickVoice(options.voice, voices)
    const { deps } = this
    const { synth } = deps
    const rate = clampRate(options.rate)
    // Speech left in the browser's queue (a stuck line, or the page's own) would go first.
    if (synth.speaking || synth.pending) synth.cancel()
    return new Promise<number>((resolve, reject) => {
      const giveUp = (): void => {
        line.settle('failed')
        // A line that never ended can block the browser's queue for every line after it.
        synth.cancel()
      }
      const line: Line = {
        utterance: null,
        started: null,
        watchdog: deps.setTimeout(
          giveUp,
          WATCHDOG_BASE_MS + (text.length * WATCHDOG_MS_PER_CHAR) / rate
        ),
        startTimer: 0,
        settle: (failure) => {
          if (this.current !== line) return
          this.current = null
          deps.clearTimeout(line.watchdog)
          deps.clearTimeout(line.startTimer)
          detach(line.utterance)
          if (failure) reject(new SpeechError(failure))
          else resolve(deps.now() - (line.started ?? deps.now()))
        }
      }
      const attempt = (last: boolean): void => {
        const utterance = deps.utterance(text)
        utterance.voice = voice
        utterance.lang = voice?.lang ?? options.lang
        utterance.rate = rate
        utterance.onstart = () => {
          line.started = deps.now()
          deps.clearTimeout(line.startTimer)
        }
        utterance.onend = () => {
          line.settle(null)
        }
        utterance.onerror = (event) => {
          line.settle(FAILURES[event.error] ?? 'failed')
        }
        line.utterance = utterance
        line.startTimer = deps.setTimeout(() => {
          if (last) {
            giveUp()
            return
          }
          detach(utterance)
          synth.cancel()
          attempt(true)
        }, START_TIMEOUT_MS)
        // Chromium can be left paused by another tab or the page; speech would never start.
        if (synth.paused) synth.resume()
        synth.speak(utterance)
      }
      this.current = line
      attempt(false)
    })
  }

  /** Stops the line in progress; its promise rejects as `interrupted`. */
  cancel(): void {
    this.calls++
    const line = this.current
    if (!line) return
    line.settle('interrupted')
    this.deps.synth.cancel()
  }

  private pickVoice(
    id: string | null,
    voices: readonly VoiceInfo[]
  ): SystemVoice | null {
    const chosen = voices.find((voice) => voice.id === id) ?? voices[0]
    return (
      this.deps.synth
        .getVoices()
        .find((voice) => voice.voiceURI === chosen?.id) ?? null
    )
  }

  private systemVoices(): Promise<SystemVoice[]> {
    const { synth } = this.deps
    const now = synth.getVoices()
    if (now.length > 0) return Promise.resolve(now)
    return new Promise((resolve) => {
      const done = (): void => {
        synth.removeEventListener('voiceschanged', done)
        this.deps.clearTimeout(timer)
        resolve(synth.getVoices())
      }
      const timer = this.deps.setTimeout(done, VOICES_WAIT_MS)
      synth.addEventListener('voiceschanged', done)
    })
  }
}

/**
 * The system engine of a window, or null when the browser has no speech synthesis.
 * @param win - the window of the video's frame
 * @returns the engine, or null
 */
export function systemSpeechEngine(win: Window): SystemSpeechEngine | null {
  const scope = win as unknown as Partial<typeof globalThis>
  const synth = scope.speechSynthesis
  const Utterance = scope.SpeechSynthesisUtterance
  if (!synth || !Utterance) return null
  // The DOM types declare handlers with `this` and event parameters the engine does not read.
  return new SystemSpeechEngine({
    synth: synth as unknown as SystemSynthesis,
    utterance: (text) => new Utterance(text) as unknown as SystemUtterance,
    now: () => win.performance.now(),
    setTimeout: (callback, ms) => win.setTimeout(callback, ms),
    clearTimeout: (id) => {
      win.clearTimeout(id)
    }
  })
}

/**
 * The system engine of a window, created on first use: a page can define `speechSynthesis`
 * late, and frames that never dub never create one.
 * @param win - the window of the video's frame
 * @returns a function that gives the same engine, or null, on every call
 */
export function lazySystemSpeechEngine(win: Window): () => SpeechEngine | null {
  let engine: SpeechEngine | null | undefined
  return () => (engine ??= systemSpeechEngine(win))
}
