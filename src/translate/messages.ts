import type { Availability, LanguagePair } from './engine'

/** Request from a content script or an extension page to the background. */
export const TRANSLATE = 'dubwave:translate'

/** The same request, forwarded by the background to the offscreen document (Chromium). */
export const HOST_TRANSLATE = 'dubwave:host-translate'

/** Question from a content script or an extension page: can this pair be translated? */
export const AVAILABILITY = 'dubwave:availability'

/** The same question, forwarded by the background to the offscreen document (Chromium). */
export const HOST_AVAILABILITY = 'dubwave:host-availability'

/** Most lines in one request (a lookahead batch is far smaller). */
export const MAX_BATCH = 64

/** Longest accepted line, in UTF-16 code units (subtitle lines are short). */
export const MAX_TEXT = 1000

/** A validated translation request. */
export interface TranslateRequest {
  type: typeof TRANSLATE | typeof HOST_TRANSLATE
  pair: LanguagePair
  texts: string[]
}

/** A validated availability question. */
export interface AvailabilityRequest {
  type: typeof AVAILABILITY | typeof HOST_AVAILABILITY
  pair: LanguagePair
}

/** Answer to an {@link AvailabilityRequest}: the best availability among the engines. */
export type AvailabilityResponse =
  | { ok: true; availability: Availability }
  | { ok: false; error: TranslateError }

/** Why a translation did not happen. */
export type TranslateError = 'invalid' | 'unavailable' | 'failed'

/** Answer to a {@link TranslateRequest}. */
export type TranslateResponse =
  | { ok: true; engine: string; texts: string[] }
  | { ok: false; error: TranslateError }

/** BCP 47 language tag: a primary language plus optional subtags ("en", "pt-BR", "zh-Hant"). */
const LANGUAGE_TAG = /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8}){0,3}$/

/** A plain object read from an untrusted message. */
export type Plain = Record<string, unknown>

/**
 * Tells whether a value is a plain object (not null, not an array).
 * @param value - untrusted value
 * @returns true for a plain object
 */
export const isPlain = (value: unknown): value is Plain =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/**
 * Tells whether an object has no keys besides the allowed ones (unknown fields are rejected).
 * @param value - object to check
 * @param keys - allowed keys
 * @returns true when every key is allowed
 */
export const hasOnlyKeys = (value: Plain, keys: readonly string[]): boolean =>
  Object.keys(value).every((key) => keys.includes(key))

const isTag = (value: unknown): value is string =>
  typeof value === 'string' && LANGUAGE_TAG.test(value)

/**
 * Tells whether a value is a line Dubwave accepts for translation.
 * @param value - untrusted value
 * @returns true for a string of at most {@link MAX_TEXT} code units
 */
export const isLine = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= MAX_TEXT

/**
 * Validates a language pair (trust boundary).
 * @param raw - untrusted value
 * @returns the pair, or null when it is not one
 */
export function parsePair(raw: unknown): LanguagePair | null {
  if (!isPlain(raw) || !hasOnlyKeys(raw, ['source', 'target'])) return null
  const { source, target } = raw
  return isTag(source) && isTag(target) ? { source, target } : null
}

/**
 * Validates a runtime message as a translation request of one type (trust boundary).
 * @param raw - untrusted message
 * @param type - expected message type
 * @returns the request, or null when it is not one
 */
export function parseTranslateRequest(
  raw: unknown,
  type: TranslateRequest['type']
): TranslateRequest | null {
  if (!isPlain(raw) || raw.type !== type) return null
  if (!hasOnlyKeys(raw, ['type', 'pair', 'texts'])) return null
  const pair = parsePair(raw.pair)
  const { texts } = raw
  if (!pair || !Array.isArray(texts)) return null
  if (texts.length === 0 || texts.length > MAX_BATCH) return null
  if (!texts.every(isLine)) return null
  return { type, pair, texts: [...texts] }
}

/**
 * Validates an answer from the translation host (trust boundary: it crosses contexts).
 * @param raw - untrusted value
 * @param count - number of lines that were sent
 * @returns the response; anything malformed becomes a `failed` error
 */
export function parseTranslateResponse(
  raw: unknown,
  count: number
): TranslateResponse {
  const failed: TranslateResponse = { ok: false, error: 'failed' }
  if (!isPlain(raw)) return failed
  if (raw.ok === false) {
    const { error } = raw
    return hasOnlyKeys(raw, ['ok', 'error']) &&
      (error === 'invalid' || error === 'unavailable' || error === 'failed')
      ? { ok: false, error }
      : failed
  }
  const { engine, texts } = raw
  if (raw.ok !== true || !hasOnlyKeys(raw, ['ok', 'engine', 'texts']))
    return failed
  if (typeof engine !== 'string' || !Array.isArray(texts)) return failed
  if (
    texts.length !== count ||
    !texts.every((text) => typeof text === 'string')
  )
    return failed
  return { ok: true, engine, texts }
}

/**
 * Validates a runtime message as an availability question of one type (trust boundary).
 * @param raw - untrusted message
 * @param type - expected message type
 * @returns the question, or null when it is not one
 */
export function parseAvailabilityRequest(
  raw: unknown,
  type: AvailabilityRequest['type']
): AvailabilityRequest | null {
  if (!isPlain(raw) || raw.type !== type) return null
  if (!hasOnlyKeys(raw, ['type', 'pair'])) return null
  const pair = parsePair(raw.pair)
  return pair ? { type, pair } : null
}

/**
 * Validates an availability answer (trust boundary: it crosses contexts).
 * @param raw - untrusted value
 * @returns the answer; anything malformed becomes a `failed` error
 */
export function parseAvailabilityResponse(raw: unknown): AvailabilityResponse {
  const failed: AvailabilityResponse = { ok: false, error: 'failed' }
  if (!isPlain(raw)) return failed
  if (raw.ok === false) {
    const { error } = raw
    return hasOnlyKeys(raw, ['ok', 'error']) &&
      (error === 'invalid' || error === 'unavailable' || error === 'failed')
      ? { ok: false, error }
      : failed
  }
  const { availability } = raw
  return raw.ok === true &&
    hasOnlyKeys(raw, ['ok', 'availability']) &&
    (availability === 'available' ||
      availability === 'downloadable' ||
      availability === 'unavailable')
    ? { ok: true, availability }
    : failed
}
