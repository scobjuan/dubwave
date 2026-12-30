import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { Pace, PACE_SHARE } from '@/shared/pace'

describe('Pace', () => {
  let now = 0

  beforeEach(() => {
    vi.useFakeTimers()
    now = 0
    vi.spyOn(performance, 'now').mockImplementation(() => now)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  const runFor = (pace: Pace, ms: number): string =>
    pace.run(() => {
      now += ms
      return 'done'
    })

  it('rests at least the minimum, then is due again', () => {
    const pace = new Pace(250, 2000)
    expect(pace.wait).toBe(0)
    expect(runFor(pace, 1)).toBe('done')
    expect(pace.wait).toBe(250)
    vi.advanceTimersByTime(300)
    expect(pace.wait).toBe(0)
  })

  it('rests in proportion to slow work, up to the maximum', () => {
    const pace = new Pace(250, 2000)
    runFor(pace, 10)
    expect(pace.wait).toBe(10 * PACE_SHARE)
    runFor(pace, 100)
    expect(pace.wait).toBe(2000)
  })

  it('rests after work that fails too', () => {
    const pace = new Pace(250, 2000)
    expect(() =>
      pace.run(() => {
        throw new Error('broken page')
      })
    ).toThrow('broken page')
    expect(pace.wait).toBe(250)
  })
})
