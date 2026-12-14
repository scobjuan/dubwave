import { describe, expect, it } from 'vitest'

import { Ducking, RELEASE_MS } from '@/dub/ducking'

/** A video volume with `volumechange` listeners, fired by the test like the browser does later. */
class FakeMedia {
  volume = 0.8
  readonly listeners = new Set<() => void>()

  addEventListener(_type: 'volumechange', listener: () => void): void {
    this.listeners.add(listener)
  }

  removeEventListener(_type: 'volumechange', listener: () => void): void {
    this.listeners.delete(listener)
  }

  /** The viewer or the page sets the volume. */
  set(volume: number): void {
    this.volume = volume
    this.fire()
  }

  fire(): void {
    for (const listener of [...this.listeners]) listener()
  }
}

class Timers {
  private next = 1
  readonly pending = new Map<number, () => void>()

  setTimeout = (callback: () => void, ms: number): number => {
    expect(ms).toBe(RELEASE_MS)
    const id = this.next++
    this.pending.set(id, callback)
    return id
  }

  clearTimeout = (id: number): void => {
    this.pending.delete(id)
  }

  fire(): void {
    const callbacks = [...this.pending.values()]
    this.pending.clear()
    for (const callback of callbacks) callback()
  }
}

const setup = (level = 15) => {
  const media = new FakeMedia()
  const timers = new Timers()
  return { media, timers, ducking: new Ducking(media, timers, level) }
}

describe('Ducking', () => {
  it('lowers the volume while a line is spoken and restores it after a short pause', () => {
    const { media, timers, ducking } = setup()
    ducking.speaking(true)
    expect(media.volume).toBeCloseTo(0.12)
    expect(ducking.ducked).toBe(true)
    media.fire()
    ducking.speaking(false)
    expect(media.volume).toBeCloseTo(0.12)
    timers.fire()
    expect(media.volume).toBe(0.8)
    expect(ducking.ducked).toBe(false)
    expect(media.listeners.size).toBe(0)
  })

  it('stays low between chained lines', () => {
    const { media, timers, ducking } = setup()
    ducking.speaking(true)
    ducking.speaking(false)
    ducking.speaking(false)
    expect(timers.pending.size).toBe(1)
    ducking.speaking(true)
    expect(timers.pending.size).toBe(0)
    expect(media.volume).toBeCloseTo(0.12)
    ducking.speaking(true)
    expect(media.volume).toBeCloseTo(0.12)
    ducking.speaking(false)
    timers.fire()
    expect(media.volume).toBe(0.8)
  })

  it('mutes at 0% and follows a new level at once', () => {
    const { media, ducking } = setup(0)
    ducking.speaking(true)
    expect(media.volume).toBe(0)
    ducking.setLevel(50)
    expect(media.volume).toBeCloseTo(0.4)
    ducking.setLevel(150)
    expect(media.volume).toBe(0.8)
    ducking.setLevel(-10)
    expect(media.volume).toBe(0)
    ducking.restore()
    expect(media.volume).toBe(0.8)
  })

  it('keeps a volume the viewer sets during a line', () => {
    const { media, timers, ducking } = setup()
    ducking.speaking(true)
    media.set(0.5)
    expect(ducking.ducked).toBe(false)
    ducking.speaking(false)
    timers.fire()
    ducking.restore()
    expect(media.volume).toBe(0.5)
    // The next line lowers the viewer's volume.
    ducking.speaking(true)
    expect(media.volume).toBeCloseTo(0.075)
  })

  it('restores at once when Dubwave stops, and does nothing when not lowered', () => {
    const { media, timers, ducking } = setup()
    ducking.restore()
    ducking.speaking(false)
    expect(timers.pending.size).toBe(0)
    ducking.speaking(true)
    ducking.speaking(false)
    ducking.restore()
    expect(media.volume).toBe(0.8)
    expect(timers.pending.size).toBe(0)
  })
})
