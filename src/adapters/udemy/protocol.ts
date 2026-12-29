import { hasOnlyKeys, isPlain } from '@/translate/messages'

import { isLanguageTag } from '../language-tag'
import { isCaptionFile } from './pages'

/**
 * Messages between the Udemy page script (main world) and the Udemy source (isolated world),
 * sent with `window.postMessage` (ADR 0044). The page can read and forge them, so the receiving
 * side validates every one.
 */

/** Tag of the messages the page script sends. */
export const PAGE_TAG = 'dubwave-udemy-page'
/** Tag of the messages the extension sends to the page script. */
export const EXTENSION_TAG = 'dubwave-udemy-extension'

/** Most caption files in one list. */
export const MAX_FILES = 200
/** Longest address of a caption file (they are signed). */
export const MAX_ADDRESS = 4000

/** A caption file of the video in the player. */
export interface UdemyCaption {
  /** Language tag, such as `en-US`. */
  lang: string
  /** Signed address of the WebVTT file. */
  src: string
  /** The viewer turned it on in the player. */
  chosen: boolean
}

/** The caption files of the video now in the player. */
export interface PageMessage {
  tag: typeof PAGE_TAG
  captions: UdemyCaption[]
}

/** What the extension asks: report the caption files, or stop. */
export interface ExtensionMessage {
  tag: typeof EXTENSION_TAG
  kind: 'enable' | 'disable'
}

/**
 * Validates one caption file.
 * @param value - candidate, untrusted
 * @returns whether it is a well-formed entry on Udemy's content servers
 */
export function isCaption(value: unknown): value is UdemyCaption {
  return (
    isPlain(value) &&
    hasOnlyKeys(value, ['lang', 'src', 'chosen']) &&
    isLanguageTag(value.lang) &&
    typeof value.src === 'string' &&
    value.src.length <= MAX_ADDRESS &&
    isCaptionFile(value.src) &&
    typeof value.chosen === 'boolean'
  )
}

/**
 * Validates a message from the page script.
 * @param data - `MessageEvent.data`, untrusted
 * @returns the message, or null when it is not a valid page message
 */
export function parsePageMessage(data: unknown): PageMessage | null {
  if (!isPlain(data) || data.tag !== PAGE_TAG) return null
  if (!hasOnlyKeys(data, ['tag', 'captions'])) return null
  const captions: unknown = data.captions
  if (!Array.isArray(captions) || captions.length > MAX_FILES) return null
  return captions.every(isCaption) ? { tag: PAGE_TAG, captions } : null
}

/**
 * Validates a message from the extension, on the page side.
 * @param data - `MessageEvent.data`
 * @returns the request, or null when it is not one
 */
export function parseExtensionMessage(data: unknown): ExtensionMessage | null {
  if (!isPlain(data) || data.tag !== EXTENSION_TAG) return null
  if (!hasOnlyKeys(data, ['tag', 'kind'])) return null
  return data.kind === 'enable' || data.kind === 'disable'
    ? { tag: EXTENSION_TAG, kind: data.kind }
    : null
}
