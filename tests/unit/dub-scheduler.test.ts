import { describe, expect, it, vi } from 'vitest'

import {
  CALIBRATION_WEIGHT,
  type DubLine,
  DubScheduler,
  type DubSchedulerDeps,
  EARLY_S,
  ESTIMATE_BASE_MS,
  ESTIMATE_PER_CHAR_MS,
  fitRate,
  MAX_CATCHUP_RATE,
  MAX_FIT_RATE,
  MAX_LAG_S,
  MAX_PER_CHAR_MS,
  MIN_PER_CHAR_MS,
  SpeechEstimate
} from '@/dub/scheduler'
import {
  type SpeakOptions,
  type SpeechEngine,
  SpeechError
} from '@/speech/engine'

interface Spoken {
  text: string
  options: SpeakOptions
  resolve: (ms: number) => void
  reject: (error: unknown) => void
}

/** An engine whose lines end when the test says so; `cancel` rejects the current one. */
class FakeEngine implements SpeechEngine {
  readonly id = 'fake'
  readonly spoken: Spoken[] = []
  cancels = 0
  voices = vi.fn(async () => [])

  speak(text: string, options: SpeakOptions): Promise<number> {
    return new Promise((resolve, reject) => {
      this.spoken.push({ text, options, resolve, reject })
    })
  }

  cancel(): void {
    this.cancels++
    this.spoken.at(-1)?.reject(new SpeechError('interrupted'))
  }

  get last(): Spoken | undefined {
    return this.spoken.at(-1)
  }
}

/** Timers driven by the test. */
class Timers {
  private next = 1
  readonly pending = new Map<number, { callback: () => void; ms: number }>()

  setTimeout = (callback: () => void, ms: number): number => {
    const id = this.next++
    this.pending.set(id, { callback, ms })
    return id
  }

  clearTimeout = (id: number): void => {
    this.pending.delete(id)
  }

  get delays(): number[] {
    return [...this.pending.values()].map((timer) => timer.ms)
  }

  fire(): void {
    const timers = [...this.pending.values()]
    this.pending.clear()
    for (const timer of timers) timer.callback()
  }
}

const line = (start: number, end: number, text: string): DubLine => ({
  key: `${String(start)}-${text}`,
  start,
  end,
  text
})

const setup = (lines: DubLine[], deps: Partial<DubSchedulerDeps> = {}) => {
  const engine = new FakeEngine()
  const timers = new Timers()
  const clock = {
    currentTime: 0,
    paused: false,
    playbackRate: 1,
    readyState: 4
  }
  const onFailure = vi.fn()
  const onSpeaking = vi.fn()
  const scheduler = new DubScheduler({
    clock,
    engine: () => engine,
    lines: (from, to) =>
      lines.filter((item) => item.end > from && item.start < to),
    timers,
    onFailure,
    onSpeaking,
    ...deps
  })
  return { scheduler, engine, timers, clock, onFailure, onSpeaking }
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

const VOICE = { id: 'voice-es', lang: 'es' }

describe('fitRate', () => {
  it('keeps the playback rate when the line fits', () => {
    expect(fitRate(1000, 2000, 1)).toBe(1)
    expect(fitRate(1000, 2000, 2)).toBe(2)
  })

  it('speeds up to fit, at most 1.5 times the playback rate', () => {
    expect(fitRate(3000, 2500, 1)).toBeCloseTo(1.2)
    expect(fitRate(9000, 2000, 1)).toBe(MAX_FIT_RATE)
    expect(fitRate(9000, 2000, 2)).toBe(3)
    expect(fitRate(1000, 0, 1)).toBe(MAX_FIT_RATE)
    expect(fitRate(9000, 2000, 1, MAX_CATCHUP_RATE)).toBe(MAX_CATCHUP_RATE)
  })

  it('treats a broken playback rate as normal speed', () => {
    expect(fitRate(1000, 2000, 0)).toBe(1)
    expect(fitRate(1000, 2000, Number.NaN)).toBe(1)
  })
})

describe('SpeechEstimate', () => {
  it('starts from the measured espeak-ng times', () => {
    const estimate = new SpeechEstimate()
    expect(estimate.estimate('x'.repeat(10))).toBe(
      ESTIMATE_BASE_MS + 10 * ESTIMATE_PER_CHAR_MS
    )
  })

  it('calibrates the time per character from spoken lines, within bounds', () => {
    const estimate = new SpeechEstimate()
    const text = 'x'.repeat(20)
    // 20 characters at rate 2 took 1000 ms: 2000 ms at rate 1, (2000 - 430) / 20 = 78.5 per char.
    estimate.record(text, 1000, 2)
    expect(estimate.perCharMs).toBeCloseTo(
      ESTIMATE_PER_CHAR_MS + CALIBRATION_WEIGHT * (78.5 - ESTIMATE_PER_CHAR_MS)
    )
    for (let i = 0; i < 50; i++) estimate.record(text, 100_000, 1)
    expect(estimate.perCharMs).toBeCloseTo(MAX_PER_CHAR_MS)
    for (let i = 0; i < 50; i++) estimate.record(text, 1, 1)
    expect(estimate.perCharMs).toBeCloseTo(MIN_PER_CHAR_MS)
    estimate.reset()
    expect(estimate.perCharMs).toBe(ESTIMATE_PER_CHAR_MS)
  })

  it('ignores short lines and broken measurements', () => {
    const estimate = new SpeechEstimate()
    estimate.record('short', 9000, 1)
    estimate.record('x'.repeat(20), 0, 1)
    estimate.record('x'.repeat(20), 1000, 0)
    estimate.record('x'.repeat(20), Number.NaN, 1)
    expect(estimate.perCharMs).toBe(ESTIMATE_PER_CHAR_MS)
  })
})

describe('DubScheduler', () => {
  it('waits for the cue start, then speaks the line with the chosen voice', async () => {
    const { scheduler, engine, timers, clock, onSpeaking } = setup([
      line(2, 6, 'Hola a todos')
    ])
    scheduler.setVoice(VOICE)
    expect(engine.spoken).toHaveLength(0)
    expect(timers.delays).toEqual([(2 - EARLY_S) * 1000])
    clock.currentTime = 1.9
    timers.fire()
    expect(engine.last?.text).toBe('Hola a todos')
    expect(engine.last?.options).toEqual({
      voice: 'voice-es',
      lang: 'es',
      rate: 1
    })
    expect(scheduler.isSpeaking).toBe(true)
    expect(onSpeaking).toHaveBeenLastCalledWith(true)
    engine.last?.resolve(1200)
    await settle()
    expect(scheduler.isSpeaking).toBe(false)
    expect(onSpeaking).toHaveBeenLastCalledWith(false)
    scheduler.tick()
    expect(engine.spoken).toHaveLength(1)
  })

  it('schedules with the playback rate and speeds the voice with it', () => {
    const { scheduler, engine, timers, clock } = setup([
      line(4, 10, 'Una línea')
    ])
    clock.playbackRate = 2
    scheduler.setVoice(VOICE)
    expect(timers.delays).toEqual([((4 - EARLY_S) * 1000) / 2])
    clock.currentTime = 4
    timers.fire()
    expect(engine.last?.options.rate).toBe(2)
  })

  it('speeds a long line up to fit its cue', () => {
    const text = 'x'.repeat(60)
    const { scheduler, engine, clock } = setup([line(0, 3, text)])
    clock.currentTime = 0
    scheduler.setVoice(VOICE)
    // 430 + 60 * 60 = 4030 ms in 3000 ms.
    expect(engine.last?.options.rate).toBeCloseTo(4030 / 3000)
  })

  it('chains a line that starts while another is spoken', async () => {
    const { scheduler, engine, timers, clock } = setup([
      line(0, 2, 'Primera'),
      line(2, 5, 'Segunda')
    ])
    scheduler.setVoice(VOICE)
    clock.currentTime = 2.2
    timers.fire()
    expect(engine.spoken).toHaveLength(1)
    engine.last?.resolve(2200)
    await settle()
    expect(engine.spoken.map((item) => item.text)).toEqual([
      'Primera',
      'Segunda'
    ])
  })

  it('speaks every line of dense dialogue with a slow voice', async () => {
    // Automatic captions: short cues back to back. The voice is slower than estimated, so each
    // line ends after the next cue started (owner's report: one line in two was lost).
    const text = (n: string) =>
      `${n} línea traducida de un subtítulo automático`
    const lines = [0, 2, 4, 6, 8].map((start) =>
      line(start, start + 2, text(String(start)))
    )
    const { scheduler, engine, clock } = setup(lines)
    for (let i = 0; i < 20; i++) scheduler.estimate.record(text('0'), 5000, 1)
    scheduler.setVoice(VOICE)
    for (const at of [2.9, 4.8, 6.8, 8.8, 10.8]) {
      clock.currentTime = at
      engine.last?.resolve(2900)
      await settle()
    }
    const spoken = engine.spoken.map((item) => item.text).join(' ')
    for (const item of lines) expect(spoken).toContain(item.text)
  })

  it('speaks a late line faster instead of dropping it', async () => {
    const { scheduler, engine, clock } = setup([
      line(0, 2, 'Primera'),
      line(2, 3, 'Segunda línea bastante larga para el poco tiempo'),
      line(3.6, 6, 'Tercera')
    ])
    scheduler.setVoice(VOICE)
    clock.currentTime = 2.8
    engine.last?.resolve(2800)
    await settle()
    expect(engine.last?.text).toBe(
      'Segunda línea bastante larga para el poco tiempo'
    )
    expect(engine.last?.options.rate).toBe(MAX_CATCHUP_RATE)
    clock.currentTime = 3.7
    engine.last?.resolve(900)
    await settle()
    expect(engine.spoken.map((item) => item.text)).toEqual([
      'Primera',
      'Segunda línea bastante larga para el poco tiempo',
      'Tercera'
    ])
  })

  it('joins the lines the voice fell behind on into one utterance', async () => {
    const { scheduler, engine, clock, timers } = setup([
      line(0, 2, 'Uno'),
      line(2, 3, 'Dos'),
      line(3, 4, ' Tres '),
      line(4, 5, 'Cuatro'),
      line(5, 6, 'Cinco'),
      line(6, 7, 'Seis'),
      line(20, 22, 'Siete')
    ])
    scheduler.setVoice(VOICE)
    clock.currentTime = 6.5
    engine.last?.resolve(6500)
    await settle()
    expect(engine.last?.text).toBe('Dos Tres Cuatro Cinco')
    expect(engine.last?.options.rate).toBe(MAX_CATCHUP_RATE)
    clock.currentTime = 6.9
    engine.last?.resolve(400)
    await settle()
    expect(engine.last?.text).toBe('Seis')
    engine.last?.resolve(300)
    await settle()
    expect(engine.spoken).toHaveLength(3)
    expect(timers.delays).toEqual([(20 - EARLY_S - 6.9) * 1000])
  })

  it('gives up lines that ended too long ago, after a stalled voice', async () => {
    const { scheduler, engine, clock } = setup([
      line(0, 2, 'Uno'),
      line(2, 3, 'Dos'),
      line(18, 21, 'Tres')
    ])
    scheduler.setVoice(VOICE)
    clock.currentTime = 3 + MAX_LAG_S + 0.5
    engine.last?.resolve(18_500)
    await settle()
    expect(engine.spoken.map((item) => item.text)).toEqual(['Uno', 'Tres'])
  })

  it('keeps the order: a line translated after later ones were spoken stays unsaid', async () => {
    const lines = [line(0, 2, 'Uno'), line(4, 6, 'Tres')]
    const { scheduler, engine, clock } = setup([], {
      lines: (from, to) =>
        lines
          .filter((item) => item.end > from && item.start < to)
          .sort((a, b) => a.start - b.start)
    })
    scheduler.setVoice(VOICE)
    clock.currentTime = 4.1
    engine.last?.resolve(4100)
    await settle()
    expect(engine.last?.text).toBe('Tres')
    lines.push(line(2, 4, 'Dos'))
    engine.last?.resolve(1000)
    await settle()
    expect(engine.spoken.map((item) => item.text)).toEqual(['Uno', 'Tres'])
  })

  it('speaks joined lines again after a pause', async () => {
    const { scheduler, engine, clock } = setup([
      line(0, 2, 'Uno'),
      line(2, 3, 'Dos'),
      line(3, 6, 'Tres')
    ])
    scheduler.setVoice(VOICE)
    clock.currentTime = 3.2
    engine.last?.resolve(3200)
    await settle()
    expect(engine.last?.text).toBe('Dos Tres')
    clock.paused = true
    scheduler.pause()
    await settle()
    clock.paused = false
    scheduler.tick()
    expect(engine.last?.text).toBe('Dos Tres')
  })

  it('still speaks a late line that fits at full speed', async () => {
    const { scheduler, engine, clock } = setup([
      line(0, 2, 'Primera'),
      line(2, 5, 'Corta')
    ])
    scheduler.setVoice(VOICE)
    clock.currentTime = 4.5
    engine.last?.resolve(4500)
    await settle()
    expect(engine.last?.text).toBe('Corta')
    // 430 + 60 * 5 = 730 ms in the 500 ms left.
    expect(engine.last?.options.rate).toBeCloseTo(730 / 500)
  })

  it('says a line already running at the start only if it still fits', () => {
    const { scheduler, engine, clock } = setup([
      line(0, 4, 'x'.repeat(60)),
      line(2.5, 6, 'Corta')
    ])
    clock.currentTime = 3
    scheduler.setVoice(VOICE)
    expect(engine.spoken.map((item) => item.text)).toEqual(['Corta'])
  })

  it('skips lines that ended and empty lines', () => {
    const { scheduler, engine, clock } = setup([
      line(0, 1, 'Pasada'),
      line(1, 4, '  '),
      line(1.5, 4, 'Actual')
    ])
    clock.currentTime = 1.6
    scheduler.setVoice(VOICE)
    expect(engine.spoken.map((item) => item.text)).toEqual(['Actual'])
  })

  it('stays silent while paused or buffering, and without a voice', () => {
    const { scheduler, engine, clock, timers } = setup([line(0, 3, 'Hola')])
    scheduler.tick()
    expect(engine.spoken).toHaveLength(0)
    clock.paused = true
    scheduler.setVoice(VOICE)
    clock.paused = false
    clock.readyState = 2
    scheduler.tick()
    expect(engine.spoken).toHaveLength(0)
    expect(timers.pending.size).toBe(0)
    clock.readyState = 4
    scheduler.tick()
    expect(engine.spoken).toHaveLength(1)
  })

  it('stops the voice on pause and speaks the line again on play if it still fits', async () => {
    const { scheduler, engine, clock, onSpeaking } = setup([line(0, 4, 'Hola')])
    scheduler.setVoice(VOICE)
    clock.paused = true
    scheduler.pause()
    expect(engine.cancels).toBe(1)
    expect(onSpeaking).toHaveBeenLastCalledWith(false)
    await settle()
    expect(scheduler.isSpeaking).toBe(false)
    clock.paused = false
    clock.currentTime = 1
    scheduler.tick()
    expect(engine.spoken).toHaveLength(2)
    scheduler.pause()
    scheduler.pause()
    expect(engine.cancels).toBe(2)
  })

  it('forgets spoken lines on seek, so going back speaks them again', async () => {
    const { scheduler, engine, clock } = setup([line(0, 3, 'Hola')])
    scheduler.setVoice(VOICE)
    engine.last?.resolve(800)
    await settle()
    clock.currentTime = 0.1
    scheduler.tick()
    expect(engine.spoken).toHaveLength(1)
    scheduler.seek()
    scheduler.tick()
    expect(engine.spoken).toHaveLength(2)
  })

  it('starts over with a new voice and forgets the calibration', () => {
    const { scheduler, engine, timers } = setup([
      line(0, 3, 'Hola'),
      line(5, 8, 'Adiós')
    ])
    scheduler.setVoice(VOICE)
    scheduler.estimate.record('x'.repeat(20), 5000, 1)
    scheduler.setVoice(VOICE)
    expect(engine.cancels).toBe(0)
    scheduler.setVoice({ id: 'other', lang: 'es' })
    expect(engine.cancels).toBe(1)
    expect(scheduler.estimate.perCharMs).toBe(ESTIMATE_PER_CHAR_MS)
    // The line in progress is said again with the new voice.
    expect(engine.last?.options.voice).toBe('other')
    scheduler.stop()
    expect(timers.pending.size).toBe(0)
    scheduler.tick()
    expect(engine.spoken).toHaveLength(2)
  })

  it('reports failures other than its own interruptions and moves on', async () => {
    const { scheduler, engine, clock, onFailure } = setup([
      line(0, 2, 'Uno'),
      line(2, 4, 'Dos'),
      line(4, 6, 'Tres')
    ])
    scheduler.setVoice(VOICE)
    engine.last?.reject(new SpeechError('not-allowed'))
    await settle()
    expect(onFailure).toHaveBeenCalledWith('not-allowed')
    clock.currentTime = 2
    scheduler.tick()
    engine.last?.reject(new Error('broken'))
    await settle()
    expect(onFailure).toHaveBeenLastCalledWith('failed')
    clock.currentTime = 4
    scheduler.tick()
    engine.last?.reject(new SpeechError('interrupted'))
    await settle()
    expect(onFailure).toHaveBeenCalledTimes(2)
  })

  it('says there is no voice when the browser has no speech synthesis', () => {
    const { scheduler, onFailure } = setup([line(0, 2, 'Hola')], {
      engine: () => null
    })
    scheduler.setVoice(VOICE)
    expect(onFailure).toHaveBeenCalledWith('no-voice')
    expect(scheduler.isSpeaking).toBe(false)
  })

  it('calibrates its estimate with the spoken times', async () => {
    const text = 'x'.repeat(30)
    const { scheduler, engine } = setup([line(0, 10, text)])
    scheduler.setVoice(VOICE)
    engine.last?.resolve(4000)
    await settle()
    expect(scheduler.estimate.perCharMs).toBeGreaterThan(ESTIMATE_PER_CHAR_MS)
  })
})
