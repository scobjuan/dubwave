/** State of Dubwave in one frame of a tab. */
export interface FrameStatus {
  videos: number
  active: boolean
}

/** State of Dubwave in a whole tab, aggregated over its frames. */
export interface TabStatus extends FrameStatus {
  /** False when the content script is not running in the tab (no access or not injected). */
  injected: boolean
}

/**
 * API that the content script exposes in the extension's isolated world. Only the extension can
 * reach it (through `scripting.executeScript`); page scripts live in another world.
 */
export interface FrameApi {
  status: () => FrameStatus
  setActive: (active: unknown) => void
}

/** Message a frame sends when its state changes, so an open popup can refresh. */
export const FRAME_CHANGED = 'dubwave:frame-changed'

/**
 * Validates a runtime message as a frame change notice (trust boundary).
 * @param raw - untrusted message
 * @returns true for `{ type: FRAME_CHANGED }` with no other fields
 */
export function isFrameChanged(raw: unknown): boolean {
  if (typeof raw !== 'object' || raw === null) return false
  const keys = Object.keys(raw)
  return keys.length === 1 && (raw as { type?: unknown }).type === FRAME_CHANGED
}

declare global {
  var __dubwave: FrameApi | undefined
}

/**
 * Validates what a frame returned (trust boundary: results cross contexts).
 * @param raw - untrusted value
 * @returns the status, or null when it is not one
 */
export function parseFrameStatus(raw: unknown): FrameStatus | null {
  if (typeof raw !== 'object' || raw === null) return null
  const { videos, active } = raw as Record<string, unknown>
  if (typeof videos !== 'number' || !Number.isInteger(videos) || videos < 0)
    return null
  if (typeof active !== 'boolean') return null
  return { videos, active }
}

/**
 * Combines the frames of a tab: videos add up, the tab is active when any frame is.
 * @param results - raw per-frame results
 * @returns the tab status
 */
export function aggregateStatus(results: readonly unknown[]): TabStatus {
  const frames = results
    .map(parseFrameStatus)
    .filter((status): status is FrameStatus => status !== null)
  return {
    injected: frames.length > 0,
    videos: frames.reduce((sum, frame) => sum + frame.videos, 0),
    active: frames.some((frame) => frame.active)
  }
}
