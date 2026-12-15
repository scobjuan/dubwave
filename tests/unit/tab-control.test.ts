import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import type { FrameApi } from '@/shared/frame-api'
import {
  CONTENT_SCRIPT_FILE,
  ensureInjected,
  readTabStatus,
  setTabActive,
  toggleTab
} from '@/shared/tab-control'

interface Injection {
  target: { tabId: number; allFrames?: boolean }
  func?: (...args: unknown[]) => unknown
  args?: unknown[]
  files?: string[]
  world?: string
}

/** Emulates one frame whose content script may or may not be running. */
function frame(): { api: FrameApi; active: () => boolean } {
  let active = false
  return {
    api: {
      status: () => ({ videos: 1, active }),
      setActive: (value) => {
        if (typeof value === 'boolean') active = value
      }
    },
    active: () => active
  }
}

describe('tab control', () => {
  let injected: boolean
  let refuseAllFrames: boolean
  let failInjection: boolean
  let refusePageWorld: boolean
  let calls: Injection[]
  const top = frame()

  beforeEach(() => {
    injected = true
    refuseAllFrames = false
    failInjection = false
    refusePageWorld = false
    calls = []
    vi.spyOn(fakeBrowser.scripting, 'executeScript').mockImplementation((async (
      injection: Injection
    ) => {
      calls.push(injection)
      if (refuseAllFrames && injection.target.allFrames)
        throw new Error('Cannot access frame')
      if (refusePageWorld && injection.world === 'MAIN')
        throw new Error('refused')
      if (injection.files) {
        if (failInjection) throw new Error('Cannot access page')
        injected = true
        return [{ frameId: 0, result: undefined }]
      }
      globalThis.__dubwave = injected ? top.api : undefined
      const result = injection.func?.(...(injection.args ?? []))
      globalThis.__dubwave = undefined
      return [{ frameId: 0, result }]
    }) as never)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    top.api.setActive(false)
  })

  it('reads the state of the reachable frames', async () => {
    expect(await readTabStatus(5)).toEqual({
      injected: true,
      videos: 1,
      active: false
    })
    expect(calls[0]?.target).toEqual({ tabId: 5, allFrames: true })
  })

  it('falls back to the top frame when some frames are out of reach', async () => {
    refuseAllFrames = true
    expect((await readTabStatus(5)).injected).toBe(true)
    expect(calls.map((call) => call.target.allFrames)).toEqual([true, false])
  })

  it('reports a tab it cannot reach as not injected', async () => {
    vi.mocked(fakeBrowser.scripting.executeScript).mockRejectedValue(
      new Error('chrome://')
    )
    expect(await readTabStatus(5)).toEqual({
      injected: false,
      videos: 0,
      active: false
    })
  })

  it('injects the content script only when it is not running yet', async () => {
    await ensureInjected(5)
    expect(calls.some((call) => call.files)).toBe(false)
    injected = false
    expect((await ensureInjected(5)).injected).toBe(true)
    expect(calls.find((call) => call.files)?.files).toEqual([
      CONTENT_SCRIPT_FILE
    ])
  })

  it('injects the page script of a YouTube tab first, in the page world', async () => {
    injected = false
    vi.spyOn(fakeBrowser.tabs, 'get').mockResolvedValue({
      url: 'https://www.youtube.com/watch?v=abc'
    } as never)
    expect((await ensureInjected(5)).injected).toBe(true)
    const files = calls.filter((call) => call.files)
    expect(files[0]).toEqual({
      target: { tabId: 5 },
      files: ['/content-scripts/youtube-page.js'],
      world: 'MAIN'
    })
    expect(files[1]?.files).toEqual([CONTENT_SCRIPT_FILE])
  })

  it('still injects the content script when the page script is refused', async () => {
    injected = false
    vi.spyOn(fakeBrowser.tabs, 'get').mockResolvedValue({
      url: 'https://www.youtube.com/watch?v=abc'
    } as never)
    refusePageWorld = true
    expect((await ensureInjected(5)).injected).toBe(true)
  })

  it('gives up cleanly when the page refuses injection', async () => {
    injected = false
    failInjection = true
    expect((await ensureInjected(5)).injected).toBe(false)
    expect((await setTabActive(5, true)).injected).toBe(false)
    expect((await toggleTab(5)).injected).toBe(false)
  })

  it('turns the tab on and off', async () => {
    expect((await setTabActive(5, true)).active).toBe(true)
    expect(top.active()).toBe(true)
    expect((await toggleTab(5)).active).toBe(false)
    expect((await toggleTab(5)).active).toBe(true)
  })
})
