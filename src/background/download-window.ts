import { browser } from 'wxt/browser'

import { fromExtensionPage, type MessageSender } from '@/background/translation'
import type { LanguagePair } from '@/translate/engine'
import {
  type DownloadResponse,
  type DownloadStatus,
  parseDownloadRequest,
  parseWindowReport,
  WINDOW_DOWNLOAD,
  WINDOW_REPORT
} from '@/translate/messages'

/** Page of the download window (`src/entrypoints/download/`). */
export const WINDOW_PAGE = '/download.html'

/** Size of the download window, in CSS pixels. */
export const WINDOW_SIZE = { width: 440, height: 300 } as const

/** Parts a window download reports its progress in (the browser gives a fraction). */
export const WINDOW_PARTS = 1000

/** The part of the `windows` API the download windows use (replaced in tests). */
export interface WindowsApi {
  create: (options: {
    url: string
    type: 'popup'
    width: number
    height: number
    focused: boolean
  }) => Promise<{ id?: number | undefined }>
  update: (id: number, options: { focused: boolean }) => Promise<unknown>
  remove: (id: number) => Promise<void>
}

interface Entry {
  windowId: number | undefined
  status: DownloadStatus
}

const keyOf = (pair: LanguagePair): string => `${pair.source}>${pair.target}`

const ended = (status: DownloadStatus): boolean =>
  status.state === 'done' ||
  status.state === 'failed' ||
  status.state === 'cancelled'

/** Waiting for the click in the window, or downloading: nothing received yet. */
const WAITING: DownloadStatus = {
  state: 'downloading',
  loaded: 0,
  total: WINDOW_PARTS
}

/**
 * Download windows of browser translator pairs (ADR 0034): opens one per pair, keeps what each
 * reports and answers the content script's status reads. A window closed before its download
 * ended counts as cancelled.
 */
export class DownloadWindows {
  private readonly entries = new Map<string, Entry>()

  /**
   * @param windows - the browser's windows API
   * @param pageUrl - full URL of the window page for a pair
   */
  constructor(
    private readonly windows: WindowsApi,
    private readonly pageUrl: (pair: LanguagePair) => string
  ) {}

  /**
   * Opens the window of a pair, or brings its open window to the front.
   * @param pair - languages
   * @returns the status of the pair's download
   */
  async start(pair: LanguagePair): Promise<DownloadStatus> {
    const key = keyOf(pair)
    const entry = this.entries.get(key)
    if (entry?.windowId !== undefined) {
      try {
        await this.windows.update(entry.windowId, { focused: true })
        // Try again on the video after a failure: the open window offers it again.
        if (entry.status.state !== 'done' && ended(entry.status))
          entry.status = WAITING
        return entry.status
      } catch {
        // The window is gone (closed while the background slept): open a new one.
      }
    }
    const created = await this.windows.create({
      url: this.pageUrl(pair),
      type: 'popup',
      ...WINDOW_SIZE,
      focused: true
    })
    this.entries.set(key, { windowId: created.id, status: WAITING })
    return WAITING
  }

  /**
   * @param pair - languages
   * @returns the status of the pair's download; `idle` when no window was opened for it
   */
  status(pair: LanguagePair): DownloadStatus {
    return this.entries.get(keyOf(pair))?.status ?? { state: 'idle' }
  }

  /**
   * Cancel clicked on the video: closes the window of the pair.
   * @param pair - languages
   * @returns the status after cancelling
   */
  async cancel(pair: LanguagePair): Promise<DownloadStatus> {
    const entry = this.entries.get(keyOf(pair))
    if (!entry || ended(entry.status)) return this.status(pair)
    entry.status = { state: 'cancelled' }
    if (entry.windowId !== undefined)
      await this.windows.remove(entry.windowId).catch(() => undefined)
    return entry.status
  }

  /**
   * Keeps what a window reports about its pair.
   * @param pair - languages
   * @param status - how the download goes
   */
  report(pair: LanguagePair, status: DownloadStatus): void {
    const entry = this.entries.get(keyOf(pair))
    if (entry) entry.status = status
    else this.entries.set(keyOf(pair), { windowId: undefined, status })
  }

  /**
   * A window closed: a download it had not finished is cancelled.
   * @param windowId - the closed window
   */
  closed(windowId: number): void {
    for (const entry of this.entries.values()) {
      if (entry.windowId !== windowId) continue
      entry.windowId = undefined
      if (!ended(entry.status)) entry.status = { state: 'cancelled' }
    }
  }
}

let shared: DownloadWindows | undefined

/** The background's download windows, created on first use. */
export const downloadWindows = (): DownloadWindows =>
  (shared ??= new DownloadWindows(
    browser.windows as unknown as WindowsApi,
    (pair) => {
      const query = new URLSearchParams({ from: pair.source, to: pair.target })
      return browser.runtime.getURL(
        `${WINDOW_PAGE}?${query.toString()}` as '/download.html'
      )
    }
  ))

/**
 * Answers a window download request of a content script or an extension page.
 * @param raw - untrusted message
 * @param windows - the download windows
 * @returns the status of the pair's download; never throws
 */
export async function routeWindowDownload(
  raw: unknown,
  windows: DownloadWindows = downloadWindows()
): Promise<DownloadResponse> {
  const request = parseDownloadRequest(raw, WINDOW_DOWNLOAD)
  if (!request) return { ok: false, error: 'invalid' }
  try {
    const { action, pair } = request
    if (action === 'start')
      return { ok: true, status: await windows.start(pair) }
    if (action === 'cancel')
      return { ok: true, status: await windows.cancel(pair) }
    return { ok: true, status: windows.status(pair) }
  } catch {
    return { ok: false, error: 'failed' }
  }
}

/**
 * Routes the download window messages: requests from content scripts, reports only from the
 * window page itself (an extension page).
 * @param message - untrusted message
 * @param sender - who sent it
 * @param sendResponse - answers the request
 * @param windows - the download windows
 * @returns true when the answer comes later
 */
export function onDownloadWindowMessage(
  message: unknown,
  sender: MessageSender,
  sendResponse: (response: DownloadResponse) => void,
  windows: DownloadWindows = downloadWindows()
): boolean {
  if (sender.id !== browser.runtime.id) return false
  const type =
    typeof message === 'object' && message !== null
      ? (message as { type?: unknown }).type
      : undefined
  if (type === WINDOW_DOWNLOAD) {
    void routeWindowDownload(message, windows).then(sendResponse)
    return true
  }
  if (type === WINDOW_REPORT && fromExtensionPage(sender)) {
    const report = parseWindowReport(message)
    if (report) windows.report(report.pair, report.status)
  }
  return false
}
