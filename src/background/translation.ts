import { browser } from 'wxt/browser'

import { createHost, type TranslationHost } from '@/translate/host'
import {
  AVAILABILITY,
  type AvailabilityResponse,
  DOWNLOAD,
  type DownloadResponse,
  HOST_AVAILABILITY,
  HOST_DOWNLOAD,
  HOST_STORAGE,
  HOST_TRANSLATE,
  parseAvailabilityRequest,
  parseAvailabilityResponse,
  parseDownloadRequest,
  parseDownloadResponse,
  parseStorageRequest,
  parseStorageResponse,
  parseTranslateRequest,
  parseTranslateResponse,
  STORAGE,
  type StorageResponse,
  TRANSLATE,
  type TranslateResponse
} from '@/translate/messages'

/** Page of the offscreen document (`src/entrypoints/offscreen/`), Chromium only. */
export const OFFSCREEN_PATH = '/offscreen.html'

/** Minimal view of a runtime message sender. */
export interface MessageSender {
  id?: string | undefined
  tab?: unknown
  url?: string | undefined
}

/**
 * Tells whether a message comes from a page of this extension (popup, settings), not from a
 * content script: the sender URL is set by the browser and is the web page for content scripts.
 * @param sender - who sent the message
 * @returns true for an extension page
 */
export function fromExtensionPage(sender: MessageSender): boolean {
  return sender.url?.startsWith(browser.runtime.getURL('/')) ?? false
}

let creating: Promise<void> | undefined
let local: TranslationHost | undefined

/** Host in this background page (Firefox), created on first use. */
const localHost = (): TranslationHost => (local ??= createHost())

/**
 * Tells whether a message comes from a tab in a private window. The flag comes from the
 * browser, not from the page, so a page cannot change it.
 * @param sender - who sent the message
 * @returns true for a private window
 */
export function fromPrivateWindow(sender: MessageSender | undefined): boolean {
  const tab = sender?.tab
  return (
    typeof tab === 'object' &&
    tab !== null &&
    (tab as { incognito?: unknown }).incognito === true
  )
}

/**
 * Sends a validated request to the offscreen document, opening it first.
 * @param message - request with its host type
 * @returns the raw answer, to validate
 */
async function askOffscreen(message: object): Promise<unknown> {
  await ensureOffscreen()
  return browser.runtime.sendMessage(message)
}

/**
 * Tells whether this browser has offscreen documents. Chromium does; Firefox runs the
 * translation host in its background page instead (ADR 0027).
 * @returns true on Chromium
 */
export function hasOffscreen(): boolean {
  return (browser as { offscreen?: unknown }).offscreen !== undefined
}

/**
 * Opens the offscreen document that hosts the translation engines, once.
 * @returns a promise that settles when the document is ready
 */
export async function ensureOffscreen(): Promise<void> {
  // The browser lists the document as soon as its creation starts, before its listener runs:
  // a request then must wait for the creation, or it finds no receiving end.
  if (creating) return creating
  if (await browser.offscreen.hasDocument()) return
  creating ??= browser.offscreen
    .createDocument({
      url: OFFSCREEN_PATH,
      reasons: ['WORKERS'],
      justification: 'Runs the on-device translation engines.'
    })
    .finally(() => {
      creating = undefined
    })
  await creating
}

/**
 * Answers a translation request from a content script or an extension page: forwards it to the
 * offscreen document on Chromium, or uses a host in this background page on Firefox.
 * @param raw - untrusted message
 * @param sender - who sent it: requests from private windows are not cached (ADR 0030)
 * @returns the translations or the reason they are missing; never throws
 */
export async function routeTranslate(
  raw: unknown,
  sender?: MessageSender
): Promise<TranslateResponse> {
  const request = parseTranslateRequest(raw, TRANSLATE)
  if (!request) return { ok: false, error: 'invalid' }
  const privateWindow = fromPrivateWindow(sender)
  try {
    if (!hasOffscreen())
      return await localHost().handle(request, TRANSLATE, privateWindow)
    const answer = await askOffscreen({
      type: HOST_TRANSLATE,
      pair: request.pair,
      texts: request.texts,
      ...(privateWindow ? { privateWindow } : {})
    })
    return parseTranslateResponse(answer, request.texts.length)
  } catch {
    return { ok: false, error: 'failed' }
  }
}

/**
 * Answers an availability question the same way as {@link routeTranslate}.
 * @param raw - untrusted message
 * @returns the best availability among the engines, or the reason it is unknown; never throws
 */
export async function routeAvailability(
  raw: unknown
): Promise<AvailabilityResponse> {
  const request = parseAvailabilityRequest(raw, AVAILABILITY)
  if (!request) return { ok: false, error: 'invalid' }
  try {
    if (!hasOffscreen())
      return await localHost().availability(request, AVAILABILITY)
    const answer = await askOffscreen({
      type: HOST_AVAILABILITY,
      pair: request.pair
    })
    return parseAvailabilityResponse(answer)
  } catch {
    return { ok: false, error: 'failed' }
  }
}

/**
 * Answers a download request (start, status or cancel) the same way as {@link routeTranslate}.
 * @param raw - untrusted message
 * @returns the download status or the reason it is unknown; never throws
 */
export async function routeDownload(raw: unknown): Promise<DownloadResponse> {
  const request = parseDownloadRequest(raw, DOWNLOAD)
  if (!request) return { ok: false, error: 'invalid' }
  try {
    if (!hasOffscreen()) return await localHost().download(request, DOWNLOAD)
    const answer = await askOffscreen({
      type: HOST_DOWNLOAD,
      action: request.action,
      pair: request.pair
    })
    return parseDownloadResponse(answer)
  } catch {
    return { ok: false, error: 'failed' }
  }
}

/**
 * Answers a storage request from the settings page the same way as {@link routeTranslate}.
 * Only extension pages may ask: a content script cannot read or delete what is stored.
 * @param raw - untrusted message
 * @returns what is kept on the device, or the reason it is unknown; never throws
 */
export async function routeStorage(raw: unknown): Promise<StorageResponse> {
  const request = parseStorageRequest(raw, STORAGE)
  if (!request) return { ok: false, error: 'invalid' }
  try {
    if (!hasOffscreen()) return await localHost().storage(request, STORAGE)
    const answer = await askOffscreen({ ...request, type: HOST_STORAGE })
    return parseStorageResponse(answer)
  } catch {
    return { ok: false, error: 'failed' }
  }
}

/**
 * `runtime.onMessage` listener of the background for translation requests, availability
 * questions and download requests. Only this extension's own contexts may ask (content scripts and extension pages).
 * @param message - untrusted message
 * @param sender - who sent it
 * @param sendResponse - callback for the answer
 * @returns true when the answer will come asynchronously
 */
export function onTranslationMessage(
  message: unknown,
  sender: MessageSender,
  sendResponse: (
    response:
      | TranslateResponse
      | AvailabilityResponse
      | DownloadResponse
      | StorageResponse
  ) => void
): boolean {
  if (sender.id !== browser.runtime.id) return false
  const type =
    typeof message === 'object' && message !== null
      ? (message as { type?: unknown }).type
      : undefined
  if (type === TRANSLATE) {
    void routeTranslate(message, sender).then(sendResponse)
    return true
  }
  if (type === AVAILABILITY) {
    void routeAvailability(message).then(sendResponse)
    return true
  }
  if (type === DOWNLOAD) {
    void routeDownload(message).then(sendResponse)
    return true
  }
  if (type === STORAGE && fromExtensionPage(sender)) {
    void routeStorage(message).then(sendResponse)
    return true
  }
  return false
}
