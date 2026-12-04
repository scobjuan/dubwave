import { browser } from 'wxt/browser'

import type { TranslationHost } from './host'
import { HOST_TRANSLATE, type TranslateResponse } from './messages'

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
  sendResponse: (response: TranslateResponse) => void
) => boolean {
  return (message, sender, sendResponse) => {
    if (
      typeof message !== 'object' ||
      message === null ||
      (message as { type?: unknown }).type !== HOST_TRANSLATE ||
      sender.id !== browser.runtime.id ||
      sender.tab !== undefined
    )
      return false
    void host.handle(message, HOST_TRANSLATE).then(sendResponse)
    return true
  }
}
