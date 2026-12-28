/**
 * Messages between the YouTube page script (main world) and the YouTube source (isolated world),
 * sent with `window.postMessage` (ADR 0033). The page can read and forge them, so the receiving
 * side validates every one.
 */

/** Tag of the messages the page script sends. */
export const PAGE_TAG = 'dubwave-youtube-page'
/** Tag of the messages the extension sends to the page script. */
export const EXTENSION_TAG = 'dubwave-youtube-extension'

/** Largest timed text body forwarded, in characters. */
export const MAX_BODY = 4_000_000

/** A timed text payload the player received. */
export interface CaptionsMessage {
  tag: typeof PAGE_TAG
  kind: 'captions'
  videoId: string
  lang: string
  /** Language spoken in the video, null when the player does not say. */
  spoken: string | null
  body: string
}

/** The video now in the player, null when unknown. */
export interface VideoMessage {
  tag: typeof PAGE_TAG
  kind: 'video'
  videoId: string | null
}

/** What the page script sends. */
export type PageMessage = CaptionsMessage | VideoMessage

/** What the extension asks: read captions (turning them on) or stop. */
export interface ExtensionMessage {
  tag: typeof EXTENSION_TAG
  kind: 'enable' | 'disable'
}

const VIDEO_ID = /^[\w-]{1,64}$/
const LANGUAGE = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{1,8}){0,3}$/

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const hasKeys = (value: Record<string, unknown>, keys: string[]): boolean => {
  const own = Object.keys(value)
  return own.length === keys.length && own.every((key) => keys.includes(key))
}

/**
 * True for a valid video id.
 * @param value - candidate
 * @returns whether it looks like a YouTube video id
 */
export const isVideoId = (value: unknown): value is string =>
  typeof value === 'string' && VIDEO_ID.test(value)

/**
 * True for a valid language tag.
 * @param value - candidate
 * @returns whether it looks like a BCP 47 language tag
 */
export const isLanguageTag = (value: unknown): value is string =>
  typeof value === 'string' && LANGUAGE.test(value)

/**
 * Validates a message from the page script.
 * @param data - `MessageEvent.data`, untrusted
 * @returns the message, or null when it is not a valid page message
 */
export function parsePageMessage(data: unknown): PageMessage | null {
  if (!isRecord(data) || data.tag !== PAGE_TAG) return null
  if (data.kind === 'video') {
    if (!hasKeys(data, ['tag', 'kind', 'videoId'])) return null
    if (data.videoId !== null && !isVideoId(data.videoId)) return null
    return { tag: PAGE_TAG, kind: 'video', videoId: data.videoId }
  }
  if (data.kind !== 'captions') return null
  if (!hasKeys(data, ['tag', 'kind', 'videoId', 'lang', 'spoken', 'body']))
    return null
  const { videoId, lang, spoken, body } = data
  if (!isVideoId(videoId) || !isLanguageTag(lang)) return null
  if (spoken !== null && !isLanguageTag(spoken)) return null
  if (typeof body !== 'string' || body.length > MAX_BODY) return null
  return { tag: PAGE_TAG, kind: 'captions', videoId, lang, spoken, body }
}

/**
 * Validates a message from the extension, on the page side.
 * @param data - `MessageEvent.data`
 * @returns the request, or null when it is not one
 */
export function parseExtensionMessage(data: unknown): ExtensionMessage | null {
  if (!isRecord(data) || data.tag !== EXTENSION_TAG) return null
  if (!hasKeys(data, ['tag', 'kind'])) return null
  return data.kind === 'enable' || data.kind === 'disable'
    ? { tag: EXTENSION_TAG, kind: data.kind }
    : null
}
