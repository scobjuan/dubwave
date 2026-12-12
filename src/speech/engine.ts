/** A voice an engine can speak with, described for the voice picker. */
export interface VoiceInfo {
  /** Stable identifier, stored in the settings. */
  id: string
  /** Name shown to the user, as the system gives it. */
  name: string
  /** BCP 47 tag of the voice ("es-MX"). */
  lang: string
  /** The system's default voice for its language. */
  isDefault: boolean
}

/** How one line is spoken. */
export interface SpeakOptions {
  /** Voice id from {@link SpeechEngine.voices}, or null for the system choice. */
  voice: string | null
  /** Language of the text, used when no voice is given or the voice is gone. */
  lang: string
  /** Speed multiplier, 1 is the voice's normal pace. */
  rate: number
}

/** Why a line was not spoken to the end. */
export type SpeechFailure =
  /** {@link SpeechEngine.cancel} or a newer line stopped it. */
  | 'interrupted'
  /** The browser refused to speak: no user activation in the frame yet (Chromium). */
  | 'not-allowed'
  /** The system has no voice for the language, or speech is not supported. */
  | 'no-voice'
  /** Any other synthesis error, or no end event within the watchdog time. */
  | 'failed'

/** Rejection of {@link SpeechEngine.speak}. */
export class SpeechError extends Error {
  /**
   * @param reason - why the line was not spoken
   */
  constructor(readonly reason: SpeechFailure) {
    super(`speech ${reason}`)
    this.name = 'SpeechError'
  }
}

/**
 * A speech engine (ADR 0005): system voices now, local neural voices later. The scheduler
 * depends only on this interface. One line at a time: a new line replaces the current one.
 */
export interface SpeechEngine {
  /** Short stable name. */
  readonly id: string
  /**
   * Lists the voices on the device for a language.
   * @param language - BCP 47 tag; only its primary language is compared
   * @returns voices, the default first, then by voice with its variants after it
   */
  voices: (language: string) => Promise<VoiceInfo[]>
  /**
   * Speaks one line, stopping the line in progress.
   * @param text - line to speak (untrusted text, never logged)
   * @param options - voice, language and speed
   * @returns milliseconds from the start of speech to its end
   */
  speak: (text: string, options: SpeakOptions) => Promise<number>
  /** Stops the line in progress; its promise rejects as `interrupted`. */
  cancel: () => void
}
