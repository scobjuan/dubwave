import { afterEach, describe, expect, it, vi } from 'vitest'

import { SpeechError } from '@/speech/engine'
import {
  FIREFOX_VOICE_PREFIX,
  isOnDevice,
  lazySystemSpeechEngine,
  MAX_RATE,
  MIN_RATE,
  START_TIMEOUT_MS,
  SystemSpeechEngine,
  systemSpeechEngine,
  type SystemSynthesis,
  type SystemUtterance,
  type SystemVoice,
  VOICES_WAIT_MS,
  WATCHDOG_BASE_MS,
  WATCHDOG_MS_PER_CHAR
} from '@/speech/system-engine'

const voice = (
  name: string,
  lang: string,
  options: Partial<SystemVoice> = {}
): SystemVoice => ({
  voiceURI: `uri:${name}`,
  name,
  lang,
  default: false,
  localService: true,
  ...options
})

const VOICES = [
  voice('Paulina', 'es-MX'),
  voice('Jorge', 'es_ES', { default: true }),
  voice('Google español', 'es-ES', { localService: false }),
  voice('Samantha', 'en-US')
]

interface Spoken extends SystemUtterance {
  text: string
}

/** A `speechSynthesis` double that records what it is asked to say. */
class FakeSynthesis implements SystemSynthesis {
  paused = false
  speaking = false
  pending = false
  spoken: Spoken[] = []
  cancels = 0
  resumes = 0
  /** Times the whole list was read. */
  reads = 0
  private listeners = new Set<() => void>()

  constructor(public list: SystemVoice[]) {}

  getVoices(): SystemVoice[] {
    this.reads++
    return this.list
  }

  speak(utterance: SystemUtterance): void {
    this.spoken.push(utterance as Spoken)
  }

  cancel(): void {
    this.cancels++
  }

  resume(): void {
    this.resumes++
  }

  addEventListener(_type: 'voiceschanged', listener: () => void): void {
    this.listeners.add(listener)
  }

  removeEventListener(_type: 'voiceschanged', listener: () => void): void {
    this.listeners.delete(listener)
  }

  fireVoicesChanged(list: SystemVoice[]): void {
    this.list = list
    for (const listener of [...this.listeners]) listener()
  }

  get listening(): number {
    return this.listeners.size
  }

  get last(): Spoken {
    const utterance = this.spoken.at(-1)
    if (!utterance) throw new Error('nothing spoken')
    return utterance
  }
}

let clock = 0

const setup = (list: SystemVoice[] = VOICES) => {
  vi.useFakeTimers()
  clock = 0
  const synth = new FakeSynthesis(list)
  const engine = new SystemSpeechEngine({
    synth,
    utterance: (text) => ({
      text,
      voice: null,
      lang: '',
      rate: 1,
      onstart: null,
      onend: null,
      onerror: null
    }),
    now: () => clock,
    setTimeout: (callback, ms) => setTimeout(callback, ms) as unknown as number,
    clearTimeout: (id) => {
      clearTimeout(id)
    }
  })
  return { synth, engine }
}

/** Lets pending promise callbacks run. */
const settle = async (): Promise<void> => {
  await vi.advanceTimersByTimeAsync(0)
}

const reason = async (promise: Promise<unknown>): Promise<string> => {
  try {
    await promise
    return 'resolved'
  } catch (error) {
    return error instanceof SpeechError ? error.reason : 'other'
  }
}

afterEach(() => {
  vi.useRealTimers()
})

describe('SystemSpeechEngine.voices', () => {
  it('lists local voices of the language, default first, then by name', async () => {
    const { engine } = setup()
    expect(await engine.voices('es-419')).toEqual([
      { id: 'uri:Jorge', name: 'Jorge', lang: 'es_ES', isDefault: true },
      { id: 'uri:Paulina', name: 'Paulina', lang: 'es-MX', isDefault: false }
    ])
    expect((await engine.voices('en')).map((v) => v.name)).toEqual(['Samantha'])
    expect(await engine.voices('fr')).toEqual([])
  })

  it('never lists network voices', async () => {
    const { engine } = setup([
      voice('Online', 'es-ES', { localService: false })
    ])
    expect(await engine.voices('es')).toEqual([])
  })

  it('keeps Firefox platform voices, which report no local service', async () => {
    const { engine } = setup([
      voice('Spanish (Spain)+victor', 'es', {
        localService: false,
        voiceURI: `${FIREFOX_VOICE_PREFIX}speechd:Spanish%20(Spain)+victor?es`
      })
    ])
    expect((await engine.voices('es')).map((v) => v.name)).toEqual([
      'Spanish (Spain)+victor'
    ])
  })

  it('answers nothing for a malformed language', async () => {
    const { engine } = setup()
    expect(await engine.voices('')).toEqual([])
  })

  it('waits for the voice list when it starts empty', async () => {
    const { synth, engine } = setup([])
    const pending = engine.voices('es')
    await settle()
    expect(synth.listening).toBe(1)
    synth.fireVoicesChanged(VOICES)
    expect((await pending).length).toBe(2)
    // Only the listener that notices later changes is left.
    expect(synth.listening).toBe(1)
  })

  it('waits for Speech Dispatcher, which lists its voices after about 3 s in Chromium', async () => {
    const { synth, engine } = setup([])
    const pending = engine.voices('es')
    await vi.advanceTimersByTimeAsync(3000)
    synth.fireVoicesChanged(VOICES)
    expect((await pending).length).toBe(2)
  })

  it('gives up waiting when the system has no voices', async () => {
    const { synth, engine } = setup([])
    const pending = engine.voices('es')
    await vi.advanceTimersByTimeAsync(VOICES_WAIT_MS)
    expect(await pending).toEqual([])
    expect(synth.listening).toBe(0)
  })
})

describe('SystemSpeechEngine.speak', () => {
  it('speaks with the chosen voice and reports the spoken time', async () => {
    const { synth, engine } = setup()
    const pending = engine.speak('hola', {
      voice: 'uri:Paulina',
      lang: 'es',
      rate: 1.25
    })
    await settle()
    const line = synth.last
    expect(line.text).toBe('hola')
    expect(line.voice?.name).toBe('Paulina')
    expect(line.lang).toBe('es-MX')
    expect(line.rate).toBe(1.25)
    clock = 100
    line.onstart?.()
    clock = 1300
    line.onend?.()
    expect(await pending).toBe(1200)
    expect(line.onend).toBeNull()
  })

  it('falls back to the first voice when the chosen one is gone', async () => {
    const { synth, engine } = setup()
    const pending = engine.speak('hola', {
      voice: 'uri:Removed',
      lang: 'es',
      rate: 1
    })
    await settle()
    expect(synth.last.voice?.name).toBe('Jorge')
    synth.last.onend?.()
    expect(await pending).toBe(0)
  })

  it('reads the voices once for many lines: a list can hold 14,805 of them', async () => {
    const { synth, engine } = setup()
    for (const text of ['uno', 'dos', 'tres']) {
      const pending = engine.speak(text, { voice: null, lang: 'es', rate: 1 })
      await settle()
      expect(synth.last.voice?.name).toBe('Jorge')
      synth.last.onend?.()
      await pending
    }
    expect(synth.reads).toBe(1)
    await engine.voices('en')
    await engine.voices('en-GB')
    expect(synth.reads).toBe(2)
    expect(synth.listening).toBe(1)
  })

  it('reads the voices again after the system changes them', async () => {
    const { synth, engine } = setup()
    await engine.voices('es')
    synth.fireVoicesChanged([voice('Mónica', 'es-ES')])
    expect(synth.listening).toBe(0)
    const pending = engine.speak('hola', { voice: null, lang: 'es', rate: 1 })
    await settle()
    expect(synth.last.voice?.name).toBe('Mónica')
    synth.last.onend?.()
    await pending
  })

  it('reads the voices again after a line fails, but not after a cancelled one', async () => {
    const { synth, engine } = setup()
    const say = async (end: () => void): Promise<string> => {
      const pending = engine.speak('a', { voice: null, lang: 'es', rate: 1 })
      const result = reason(pending)
      await settle()
      end()
      return result
    }
    expect(
      await say(() => {
        engine.cancel()
      })
    ).toBe('interrupted')
    expect(
      await say(() => synth.last.onerror?.({ error: 'voice-unavailable' }))
    ).toBe('no-voice')
    expect(synth.reads).toBe(1)
    await say(() => synth.last.onend?.())
    expect(synth.reads).toBe(2)
    expect(synth.listening).toBe(1)
  })

  it('rejects as no-voice when the language has no local voice', async () => {
    const { synth, engine } = setup()
    expect(
      await reason(
        engine.speak('bonjour', { voice: null, lang: 'fr', rate: 1 })
      )
    ).toBe('no-voice')
    expect(synth.spoken).toEqual([])
  })

  it('clamps the rate to the Web Speech range', async () => {
    const { synth, engine } = setup()
    void engine.speak('a', { voice: null, lang: 'es', rate: 50 }).catch(() => 0)
    await settle()
    expect(synth.last.rate).toBe(MAX_RATE)
    void engine.speak('a', { voice: null, lang: 'es', rate: 0 }).catch(() => 0)
    await settle()
    expect(synth.last.rate).toBe(MIN_RATE)
    void engine
      .speak('a', { voice: null, lang: 'es', rate: Number.NaN })
      .catch(() => 0)
    await settle()
    expect(synth.last.rate).toBe(1)
  })

  it('resumes a paused synthesis before speaking', async () => {
    const { synth, engine } = setup()
    synth.paused = true
    void engine.speak('a', { voice: null, lang: 'es', rate: 1 })
    await settle()
    expect(synth.resumes).toBe(1)
  })

  it.each([
    ['not-allowed', 'not-allowed'],
    ['language-unavailable', 'no-voice'],
    ['voice-unavailable', 'no-voice'],
    ['interrupted', 'interrupted'],
    ['canceled', 'interrupted'],
    ['synthesis-failed', 'failed'],
    ['audio-busy', 'failed']
  ])('maps the browser error %s to %s', async (error, expected) => {
    const { synth, engine } = setup()
    const pending = engine.speak('a', { voice: null, lang: 'es', rate: 1 })
    await settle()
    synth.last.onerror?.({ error })
    expect(await reason(pending)).toBe(expected)
  })

  it('gives up as failed when no end event comes, clearing the browser queue', async () => {
    const { synth, engine } = setup()
    const text = 'una línea'
    const pending = engine.speak(text, { voice: null, lang: 'es', rate: 2 })
    const result = reason(pending)
    await settle()
    synth.last.onstart?.()
    await vi.advanceTimersByTimeAsync(
      WATCHDOG_BASE_MS + (text.length * WATCHDOG_MS_PER_CHAR) / 2
    )
    expect(await result).toBe('failed')
    expect(synth.cancels).toBe(1)
  })

  it('clears a stuck browser queue and says the line again when it does not start', async () => {
    // Chromium on Windows can keep a cancelled line in its queue: nothing after it starts.
    const { synth, engine } = setup()
    const pending = engine.speak('hola', { voice: null, lang: 'es', rate: 1 })
    await settle()
    const stuck = synth.last
    await vi.advanceTimersByTimeAsync(START_TIMEOUT_MS)
    expect(synth.cancels).toBe(1)
    expect(synth.spoken).toHaveLength(2)
    expect(synth.last.text).toBe('hola')
    stuck.onerror?.({ error: 'canceled' })
    clock = 50
    synth.last.onstart?.()
    clock = 850
    synth.last.onend?.()
    expect(await pending).toBe(800)
  })

  it('gives up when the line does not start the second time either', async () => {
    const { synth, engine } = setup()
    // Long enough for the watchdog to come later.
    const text = 'una línea bastante larga'
    const result = reason(
      engine.speak(text, { voice: null, lang: 'es', rate: 1 })
    )
    expect(
      WATCHDOG_BASE_MS + text.length * WATCHDOG_MS_PER_CHAR
    ).toBeGreaterThan(2 * START_TIMEOUT_MS)
    await vi.advanceTimersByTimeAsync(2 * START_TIMEOUT_MS)
    expect(await result).toBe('failed')
    expect(synth.cancels).toBe(2)
    expect(synth.spoken).toHaveLength(2)
  })

  it('clears speech left in the browser queue before a line', async () => {
    const { synth, engine } = setup()
    synth.pending = true
    void engine.speak('a', { voice: null, lang: 'es', rate: 1 }).catch(() => 0)
    await settle()
    expect(synth.cancels).toBe(1)
    synth.pending = false
    synth.speaking = true
    void engine.speak('b', { voice: null, lang: 'es', rate: 1 }).catch(() => 0)
    await settle()
    // The line in progress (cancelled) and what was left in the queue.
    expect(synth.cancels).toBe(3)
  })

  it('stops the line in progress when a new one starts', async () => {
    const { synth, engine } = setup()
    const first = engine.speak('uno', { voice: null, lang: 'es', rate: 1 })
    await settle()
    const firstLine = synth.last
    const second = engine.speak('dos', { voice: null, lang: 'es', rate: 1 })
    expect(await reason(first)).toBe('interrupted')
    expect(synth.cancels).toBe(1)
    firstLine.onend?.()
    await settle()
    synth.last.onend?.()
    expect(await second).toBe(0)
  })

  it('drops a line that was replaced while it waited for voices', async () => {
    const { synth, engine } = setup([])
    const first = engine.speak('uno', { voice: null, lang: 'es', rate: 1 })
    const firstResult = reason(first)
    const second = engine.speak('dos', { voice: null, lang: 'es', rate: 1 })
    synth.fireVoicesChanged(VOICES)
    expect(await firstResult).toBe('interrupted')
    await settle()
    expect(synth.spoken.map((line) => line.text)).toEqual(['dos'])
    synth.last.onend?.()
    await second
  })

  it('cancel rejects the line once and ignores its late events', async () => {
    const { synth, engine } = setup()
    const pending = engine.speak('a', { voice: null, lang: 'es', rate: 1 })
    await settle()
    const line = synth.last
    const onError = line.onerror
    engine.cancel()
    onError?.({ error: 'interrupted' })
    expect(await reason(pending)).toBe('interrupted')
    expect(synth.cancels).toBe(1)
    engine.cancel()
    expect(synth.cancels).toBe(1)
  })
})

describe('isOnDevice', () => {
  it('trusts the local flag and Firefox platform voices only', () => {
    expect(isOnDevice(voice('A', 'es'))).toBe(true)
    expect(
      isOnDevice(voice('Google español', 'es', { localService: false }))
    ).toBe(false)
    expect(
      isOnDevice(
        voice('B', 'es', {
          localService: false,
          voiceURI: 'https://example.test/urn:moz-tts:'
        })
      )
    ).toBe(false)
  })
})

describe('systemSpeechEngine', () => {
  it('builds an engine on a window with speech synthesis', async () => {
    const synth = new FakeSynthesis(VOICES)
    const made: string[] = []
    const win = {
      speechSynthesis: synth,
      SpeechSynthesisUtterance: class {
        voice = null
        lang = ''
        rate = 1
        onstart = null
        onend = null
        onerror = null
        constructor(readonly text: string) {
          made.push(text)
        }
      },
      performance: { now: () => 42 },
      setTimeout: (callback: () => void, ms: number) =>
        globalThis.setTimeout(callback, ms),
      clearTimeout: (id: number) => {
        globalThis.clearTimeout(id)
      }
    } as unknown as Window
    const engine = systemSpeechEngine(win)
    expect(engine?.id).toBe('system')
    const pending = engine?.speak('hola', { voice: null, lang: 'es', rate: 1 })
    await new Promise((resolve) => globalThis.setTimeout(resolve, 0))
    expect(made).toEqual(['hola'])
    synth.last.onstart?.()
    synth.last.onend?.()
    expect(await pending).toBe(0)
  })

  it('answers null where the browser has no speech synthesis', () => {
    expect(systemSpeechEngine({} as Window)).toBeNull()
  })
})

describe('lazySystemSpeechEngine', () => {
  it('creates the engine on first use and keeps it', () => {
    const win = {} as Record<string, unknown>
    const engine = lazySystemSpeechEngine(win as unknown as Window)
    win.speechSynthesis = new FakeSynthesis(VOICES)
    win.SpeechSynthesisUtterance = vi.fn()
    const first = engine()
    expect(first).toBeInstanceOf(SystemSpeechEngine)
    expect(engine()).toBe(first)
  })

  it('keeps null where the browser has no speech synthesis', () => {
    const win = {} as Record<string, unknown>
    const engine = lazySystemSpeechEngine(win as unknown as Window)
    expect(engine()).toBeNull()
    win.speechSynthesis = new FakeSynthesis(VOICES)
    expect(engine()).toBeNull()
  })
})
