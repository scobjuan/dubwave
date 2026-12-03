import { describe, expect, it } from 'vitest'

import {
  aggregateStatus,
  FRAME_CHANGED,
  isFrameChanged,
  parseFrameStatus
} from '@/shared/frame-api'

describe('frame API', () => {
  it('recognizes only the exact frame change notice', () => {
    expect(isFrameChanged({ type: FRAME_CHANGED })).toBe(true)
    expect(isFrameChanged({ type: FRAME_CHANGED, extra: 1 })).toBe(false)
    expect(isFrameChanged({ type: 'other' })).toBe(false)
    expect(isFrameChanged(FRAME_CHANGED)).toBe(false)
    expect(isFrameChanged(null)).toBe(false)
  })

  it('accepts only well-formed frame states', () => {
    expect(parseFrameStatus({ videos: 2, active: true })).toEqual({
      videos: 2,
      active: true
    })
    expect(parseFrameStatus(null)).toBeNull()
    expect(parseFrameStatus('x')).toBeNull()
    expect(parseFrameStatus({ videos: -1, active: true })).toBeNull()
    expect(parseFrameStatus({ videos: 1.5, active: true })).toBeNull()
    expect(parseFrameStatus({ videos: '1', active: true })).toBeNull()
    expect(parseFrameStatus({ videos: 1, active: 'yes' })).toBeNull()
  })

  it('adds up frames and ignores frames without Dubwave', () => {
    expect(
      aggregateStatus([
        { videos: 1, active: false },
        null,
        { videos: 2, active: true },
        'junk'
      ])
    ).toEqual({ injected: true, videos: 3, active: true })
    expect(aggregateStatus([null, undefined])).toEqual({
      injected: false,
      videos: 0,
      active: false
    })
  })
})
