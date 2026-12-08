import { browser } from 'wxt/browser'

import type { TranslationHost } from './host'
import {
  type AvailabilityResponse,
  type DownloadResponse,
  HOST_AVAILABILITY,
  HOST_DOWNLOAD,
  HOST_STORAGE,
  HOST_TRANSLATE,
  type StorageResponse,
  type TranslateResponse
} from './messages'

/** Minimal view of a runtime message sender. */
interface Sender {
  id?: string | undefined
  tab?: unknown
}

/**
 * Builds the `runtime.onMessage` listener of the offscreen document (Chromium). It answers only
 * requests forwarded by this extension's background, never messages from tabs.
 * @param host - translation host of the document
 * @returns the listener
 */
export function hostListener(
  host: TranslationHost
): (
  message: unknown,
  sender: Sender,
  sendResponse: (
    response:
      | TranslateResponse
      | AvailabilityResponse
      | DownloadResponse
      | StorageResponse
  ) => void
) => boolean {
  return (message, sender, sendResponse) => {
    if (sender.id !== browser.runtime.id || sender.tab !== undefined)
      return false
    const type =
      typeof message === 'object' && message !== null
        ? (message as { type?: unknown }).type
        : undefined
    if (type === HOST_TRANSLATE) {
      void host.handle(message, HOST_TRANSLATE).then(sendResponse)
      return true
    }
    if (type === HOST_AVAILABILITY) {
      void host.availability(message, HOST_AVAILABILITY).then(sendResponse)
      return true
    }
    if (type === HOST_DOWNLOAD) {
      void host.download(message, HOST_DOWNLOAD).then(sendResponse)
      return true
    }
    if (type === HOST_STORAGE) {
      void host.storage(message, HOST_STORAGE).then(sendResponse)
      return true
    }
    return false
  }
}
