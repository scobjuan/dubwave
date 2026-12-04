import { browser } from 'wxt/browser'

import { defaultEngines, TranslationHost } from '@/translate/host'
import {
  HOST_TRANSLATE,
  parseTranslateRequest,
  parseTranslateResponse,
  TRANSLATE,
  type TranslateResponse
} from '@/translate/messages'

/** Page of the offscreen document (`src/entrypoints/offscreen/`), Chromium only. */
export const OFFSCREEN_PATH = '/offscreen.html'

/** Minimal view of a runtime message sender. */
export interface MessageSender {
  id?: string | undefined
  tab?: unknown
}

let creating: Promise<void> | undefined
let local: TranslationHost | undefined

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
 * @returns the translations or the reason they are missing; never throws
 */
export async function routeTranslate(raw: unknown): Promise<TranslateResponse> {
  const request = parseTranslateRequest(raw, TRANSLATE)
  if (!request) return { ok: false, error: 'invalid' }
  try {
    if (!hasOffscreen()) {
      local ??= new TranslationHost(defaultEngines())
      return await local.handle(request, TRANSLATE)
    }
    await ensureOffscreen()
    const answer: unknown = await browser.runtime.sendMessage({
      type: HOST_TRANSLATE,
      pair: request.pair,
      texts: request.texts
    })
    return parseTranslateResponse(answer, request.texts.length)
  } catch {
    return { ok: false, error: 'failed' }
  }
}

/**
 * `runtime.onMessage` listener of the background for translation requests. Only this
 * extension's own contexts may ask (content scripts and extension pages).
 * @param message - untrusted message
 * @param sender - who sent it
 * @param sendResponse - callback for the answer
 * @returns true when the answer will come asynchronously
 */
export function onTranslateMessage(
  message: unknown,
  sender: MessageSender,
  sendResponse: (response: TranslateResponse) => void
): boolean {
  if (
    typeof message !== 'object' ||
    message === null ||
    (message as { type?: unknown }).type !== TRANSLATE ||
    sender.id !== browser.runtime.id
  )
    return false
  void routeTranslate(message).then(sendResponse)
  return true
}
