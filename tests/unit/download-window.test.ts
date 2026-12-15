import { afterEach, describe, expect, it, vi } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import {
  DownloadWindows,
  downloadWindows,
  onDownloadWindowMessage,
  routeWindowDownload,
  WINDOW_PAGE,
  WINDOW_PARTS,
  WINDOW_SIZE,
  type WindowsApi
} from '@/background/download-window'
import {
  type DownloadResponse,
  parseWindowReport,
  WINDOW_DOWNLOAD,
  WINDOW_REPORT
} from '@/translate/messages'

const enEs = { source: 'en', target: 'es' }
const waiting = { state: 'downloading', loaded: 0, total: WINDOW_PARTS }

/** A windows API that records what it was asked and can refuse to focus a window. */
const fakeWindows = () => {
  let next = 1
  const api = {
    create: vi.fn<WindowsApi['create']>(() => Promise.resolve({ id: next++ })),
    update: vi.fn<WindowsApi['update']>(() => Promise.resolve({})),
    remove: vi.fn<WindowsApi['remove']>(() => Promise.resolve())
  }
  const windows = new DownloadWindows(
    api,
    (pair) => `page?from=${pair.source}&to=${pair.target}`
  )
  return { api, windows }
}

describe('DownloadWindows', () => {
  it('opens one small window per pair and brings it back on a second Download', async () => {
    const { api, windows } = fakeWindows()
    expect(windows.status(enEs)).toEqual({ state: 'idle' })
    expect(await windows.start(enEs)).toEqual(waiting)
    expect(api.create).toHaveBeenCalledWith({
      url: 'page?from=en&to=es',
      type: 'popup',
      ...WINDOW_SIZE,
      focused: true
    })
    windows.report(enEs, { state: 'downloading', loaded: 300, total: 1000 })
    expect(await windows.start({ ...enEs })).toEqual({
      state: 'downloading',
      loaded: 300,
      total: 1000
    })
    expect(api.create).toHaveBeenCalledOnce()
    expect(api.update).toHaveBeenCalledWith(1, { focused: true })
  })

  it('offers the open window again after a failure, and opens a new one when it is gone', async () => {
    const { api, windows } = fakeWindows()
    await windows.start(enEs)
    windows.report(enEs, { state: 'failed' })
    expect(windows.status(enEs)).toEqual({ state: 'failed' })
    expect(await windows.start(enEs)).toEqual(waiting)
    expect(api.create).toHaveBeenCalledOnce()

    // Done: the window closes by itself, a later read still says done.
    windows.report(enEs, { state: 'done' })
    expect(await windows.start(enEs)).toEqual({ state: 'done' })

    api.update.mockRejectedValueOnce(new Error('No window with id: 1'))
    expect(await windows.start(enEs)).toEqual(waiting)
    expect(api.create).toHaveBeenCalledTimes(2)
  })

  it('counts a window closed before the end as cancelled', async () => {
    const { windows } = fakeWindows()
    await windows.start(enEs)
    windows.closed(99)
    expect(windows.status(enEs)).toEqual(waiting)
    windows.closed(1)
    expect(windows.status(enEs)).toEqual({ state: 'cancelled' })

    // A finished download stays done when its window closes.
    await windows.start(enEs)
    windows.report(enEs, { state: 'done' })
    windows.closed(2)
    expect(windows.status(enEs)).toEqual({ state: 'done' })
  })

  it('closes the window on Cancel, once', async () => {
    const { api, windows } = fakeWindows()
    expect(await windows.cancel(enEs)).toEqual({ state: 'idle' })
    await windows.start(enEs)
    api.remove.mockRejectedValueOnce(new Error('gone'))
    expect(await windows.cancel(enEs)).toEqual({ state: 'cancelled' })
    expect(api.remove).toHaveBeenCalledWith(1)
    expect(await windows.cancel(enEs)).toEqual({ state: 'cancelled' })
    expect(api.remove).toHaveBeenCalledOnce()
  })

  it('keeps a report for a window it did not open (background restarted)', () => {
    const { windows } = fakeWindows()
    windows.report(enEs, { state: 'downloading', loaded: 5, total: 1000 })
    expect(windows.status(enEs)).toMatchObject({ loaded: 5 })
  })
})

describe('routeWindowDownload', () => {
  it('starts, reads and cancels, and refuses malformed requests', async () => {
    const { windows } = fakeWindows()
    const ask = (action: string, pair: unknown = enEs) =>
      routeWindowDownload({ type: WINDOW_DOWNLOAD, action, pair }, windows)
    expect(await ask('start')).toEqual({ ok: true, status: waiting })
    expect(await ask('status')).toEqual({ ok: true, status: waiting })
    expect(await ask('cancel')).toEqual({
      ok: true,
      status: { state: 'cancelled' }
    })
    expect(await ask('start', { source: 'en' })).toEqual({
      ok: false,
      error: 'invalid'
    })
    vi.spyOn(windows, 'start').mockRejectedValueOnce(new Error('no windows'))
    expect(await ask('start')).toEqual({ ok: false, error: 'failed' })
  })
})

describe('onDownloadWindowMessage', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  const extension = (path: string) => ({
    id: fakeBrowser.runtime.id,
    url: fakeBrowser.runtime.getURL(path)
  })

  it('answers content script requests and takes reports only from the window page', async () => {
    const { windows } = fakeWindows()
    const answers: DownloadResponse[] = []
    const answered = new Promise<void>((resolve) => {
      const kept = onDownloadWindowMessage(
        { type: WINDOW_DOWNLOAD, action: 'status', pair: enEs },
        {
          id: fakeBrowser.runtime.id,
          tab: {},
          url: 'https://www.youtube.com/'
        },
        (response) => {
          answers.push(response)
          resolve()
        },
        windows
      )
      expect(kept).toBe(true)
    })
    await answered
    expect(answers).toEqual([{ ok: true, status: { state: 'idle' } }])

    const report = {
      type: WINDOW_REPORT,
      pair: enEs,
      status: { state: 'done' }
    }
    // A web page (content script sender) cannot report a finished download.
    expect(
      onDownloadWindowMessage(
        report,
        { id: fakeBrowser.runtime.id, tab: {}, url: 'https://example.com/' },
        () => undefined,
        windows
      )
    ).toBe(false)
    expect(windows.status(enEs)).toEqual({ state: 'idle' })
    onDownloadWindowMessage(
      report,
      extension('/download.html'),
      () => undefined,
      windows
    )
    expect(windows.status(enEs)).toEqual({ state: 'done' })
  })

  it('ignores other extensions, other messages and malformed reports', () => {
    const { windows } = fakeWindows()
    const respond = vi.fn()
    expect(
      onDownloadWindowMessage(
        { type: WINDOW_DOWNLOAD, action: 'start', pair: enEs },
        { id: 'another-extension' },
        respond,
        windows
      )
    ).toBe(false)
    expect(
      onDownloadWindowMessage('hello', extension('/x'), respond, windows)
    ).toBe(false)
    expect(
      onDownloadWindowMessage(null, extension('/x'), respond, windows)
    ).toBe(false)
    onDownloadWindowMessage(
      { type: WINDOW_REPORT, pair: enEs, status: { state: 'sideways' } },
      extension('/download.html'),
      respond,
      windows
    )
    expect(windows.status(enEs)).toEqual({ state: 'idle' })
    expect(respond).not.toHaveBeenCalled()
  })

  it('uses one shared set of windows on the extension page URL', async () => {
    const create = vi
      .spyOn(fakeBrowser.windows, 'create')
      .mockResolvedValue({ id: 7 } as never)
    const shared = downloadWindows()
    expect(downloadWindows()).toBe(shared)
    await shared.start(enEs)
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        url: fakeBrowser.runtime.getURL(
          `${WINDOW_PAGE}?from=en&to=es` as '/download.html'
        )
      })
    )
    shared.closed(7)
  })
})

describe('parseWindowReport', () => {
  it('accepts only a pair and a download status', () => {
    const status = { state: 'downloading', loaded: 1, total: 2 }
    expect(
      parseWindowReport({ type: WINDOW_REPORT, pair: enEs, status })
    ).toEqual({ type: WINDOW_REPORT, pair: enEs, status })
    for (const bad of [
      null,
      { type: 'other', pair: enEs, status },
      { type: WINDOW_REPORT, pair: enEs, status, extra: 1 },
      { type: WINDOW_REPORT, pair: { source: 'en' }, status },
      { type: WINDOW_REPORT, pair: enEs, status: { state: 'downloading' } }
    ])
      expect(parseWindowReport(bad)).toBeNull()
  })
})
