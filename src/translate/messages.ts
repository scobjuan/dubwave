import type { Availability, LanguagePair } from './engine'

/** Request from a content script or an extension page to the background. */
export const TRANSLATE = 'dubwave:translate'

/** The same request, forwarded by the background to the offscreen document (Chromium). */
export const HOST_TRANSLATE = 'dubwave:host-translate'

/** Question from a content script or an extension page: can this pair be translated? */
export const AVAILABILITY = 'dubwave:availability'

/** The same question, forwarded by the background to the offscreen document (Chromium). */
export const HOST_AVAILABILITY = 'dubwave:host-availability'

/** Start, follow or cancel a model download that runs in the translation host. */
export const DOWNLOAD = 'dubwave:download'

/**
 * Content script to background: downloads a browser translator pair from a Dubwave window
 * (ADR 0034). Same actions and answers as {@link DOWNLOAD}.
 */
export const WINDOW_DOWNLOAD = 'dubwave:window-download'

/** Download window to background: how its download goes (ADR 0034). */
export const WINDOW_REPORT = 'dubwave:window-report'

/** The same request, forwarded by the background to the offscreen document (Chromium). */
export const HOST_DOWNLOAD = 'dubwave:host-download'

/** Read or free what the translation host keeps on the device: saved lines and local models. */
export const STORAGE = 'dubwave:storage'

/** The same request, forwarded by the background to the offscreen document (Chromium). */
export const HOST_STORAGE = 'dubwave:host-storage'

/** Most local models one storage answer lists (the pinned list is far shorter). */
export const MAX_MODELS = 64

/** Most lines in one request (a lookahead batch is far smaller). */
export const MAX_BATCH = 64

/** Longest accepted line, in UTF-16 code units (subtitle lines are short). */
export const MAX_TEXT = 1000

/** A validated translation request. */
export interface TranslateRequest {
  type: typeof TRANSLATE | typeof HOST_TRANSLATE
  pair: LanguagePair
  texts: string[]
  /**
   * Set by the background on a forwarded request from a private window: the host reads its
   * cache but stores nothing (ADR 0030). Pages cannot set it.
   */
  privateWindow?: true
}

/** A validated availability question. */
export interface AvailabilityRequest {
  type: typeof AVAILABILITY | typeof HOST_AVAILABILITY
  pair: LanguagePair
}

/**
 * Where a `downloadable` pair is downloaded: in the page from a click (browser Translator API,
 * ADR 0027) or in the translation host, with its size (Bergamot, ADR 0028).
 */
export type DownloadPlan = { where: 'page' } | { where: 'host'; bytes: number }

/**
 * Answer to an {@link AvailabilityRequest}: the best availability among the engines, and for a
 * `downloadable` pair how to download it.
 */
export type AvailabilityResponse =
  | { ok: true; availability: Availability; download?: DownloadPlan }
  | { ok: false; error: TranslateError }

/** A validated download request: start (or join), read the status, or cancel. */
export interface DownloadRequest {
  type: typeof DOWNLOAD | typeof HOST_DOWNLOAD | typeof WINDOW_DOWNLOAD
  action: 'start' | 'status' | 'cancel'
  pair: LanguagePair
}

/**
 * State of the host download of a pair. `waiting`: a download window is open and waits for its
 * click (before the first try, or after a failed one), ADR 0038.
 */
export type DownloadStatus =
  | { state: 'idle' }
  | { state: 'waiting' }
  | { state: 'downloading'; loaded: number; total: number }
  | { state: 'checking' }
  | { state: 'done' }
  | { state: 'failed' }
  | { state: 'cancelled' }

/** What the download window tells the background about its pair. */
export interface WindowReport {
  type: typeof WINDOW_REPORT
  pair: LanguagePair
  status: DownloadStatus
}

/** Answer to a {@link DownloadRequest}. */
export type DownloadResponse =
  { ok: true; status: DownloadStatus } | { ok: false; error: TranslateError }

/**
 * A validated storage request: read what is kept (`info`), delete the saved translations
 * (`clear`) or the local model of a pair (`remove`).
 */
export type StorageRequest =
  | { type: typeof STORAGE | typeof HOST_STORAGE; action: 'info' | 'clear' }
  | {
      type: typeof STORAGE | typeof HOST_STORAGE
      action: 'remove'
      pair: LanguagePair
    }

/** A local model kept on the device, with its compressed size in bytes. */
export interface StoredModel {
  pair: LanguagePair
  bytes: number
}

/** What the translation host keeps on the device (ADR 0030). */
export interface StorageInfo {
  /** Saved translated lines. */
  lines: number
  /** Approximate size of the saved lines, in bytes. */
  bytes: number
  models: StoredModel[]
}

/** Answer to a {@link StorageRequest}: what is kept after the action. */
export type StorageResponse =
  { ok: true; info: StorageInfo } | { ok: false; error: TranslateError }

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
  const keys =
    type === HOST_TRANSLATE
      ? ['type', 'pair', 'texts', 'privateWindow']
      : ['type', 'pair', 'texts']
  if (!hasOnlyKeys(raw, keys)) return null
  const pair = parsePair(raw.pair)
  const { texts, privateWindow } = raw
  if (!pair || !Array.isArray(texts)) return null
  if (texts.length === 0 || texts.length > MAX_BATCH) return null
  if (!texts.every(isLine)) return null
  if (privateWindow !== undefined && privateWindow !== true) return null
  return {
    type,
    pair,
    texts: [...texts],
    ...(privateWindow ? { privateWindow } : {})
  }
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

const isError = (value: unknown): value is TranslateError =>
  value === 'invalid' || value === 'unavailable' || value === 'failed'

const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

const parsePlan = (raw: unknown): DownloadPlan | null => {
  if (!isPlain(raw)) return null
  if (raw.where === 'page')
    return hasOnlyKeys(raw, ['where']) ? { where: 'page' } : null
  return raw.where === 'host' &&
    hasOnlyKeys(raw, ['where', 'bytes']) &&
    isCount(raw.bytes)
    ? { where: 'host', bytes: raw.bytes }
    : null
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
    return hasOnlyKeys(raw, ['ok', 'error']) && isError(error)
      ? { ok: false, error }
      : failed
  }
  const { availability } = raw
  if (
    raw.ok !== true ||
    !hasOnlyKeys(raw, ['ok', 'availability', 'download']) ||
    (availability !== 'available' &&
      availability !== 'downloadable' &&
      availability !== 'unavailable')
  )
    return failed
  if (raw.download === undefined) return { ok: true, availability }
  const download = parsePlan(raw.download)
  return download && availability === 'downloadable'
    ? { ok: true, availability, download }
    : failed
}

/**
 * Validates a runtime message as a download request of one type (trust boundary).
 * @param raw - untrusted message
 * @param type - expected message type
 * @returns the request, or null when it is not one
 */
export function parseDownloadRequest(
  raw: unknown,
  type: DownloadRequest['type']
): DownloadRequest | null {
  if (!isPlain(raw) || raw.type !== type) return null
  if (!hasOnlyKeys(raw, ['type', 'action', 'pair'])) return null
  const { action } = raw
  const pair = parsePair(raw.pair)
  return pair &&
    (action === 'start' || action === 'status' || action === 'cancel')
    ? { type, action, pair }
    : null
}

const parseStatus = (raw: unknown): DownloadStatus | null => {
  if (!isPlain(raw)) return null
  const { state } = raw
  if (state === 'downloading') {
    const { loaded, total } = raw
    return hasOnlyKeys(raw, ['state', 'loaded', 'total']) &&
      isCount(loaded) &&
      isCount(total) &&
      loaded <= total
      ? { state, loaded, total }
      : null
  }
  return (state === 'idle' ||
    state === 'waiting' ||
    state === 'checking' ||
    state === 'done' ||
    state === 'failed' ||
    state === 'cancelled') &&
    hasOnlyKeys(raw, ['state'])
    ? { state }
    : null
}

/**
 * Validates a report of the download window (trust boundary).
 * @param raw - untrusted message
 * @returns the report, or null when it is not one
 */
export function parseWindowReport(raw: unknown): WindowReport | null {
  if (!isPlain(raw) || raw.type !== WINDOW_REPORT) return null
  if (!hasOnlyKeys(raw, ['type', 'pair', 'status'])) return null
  const pair = parsePair(raw.pair)
  const status = parseStatus(raw.status)
  return pair && status ? { type: WINDOW_REPORT, pair, status } : null
}

/**
 * Validates a download answer (trust boundary: it crosses contexts).
 * @param raw - untrusted value
 * @returns the answer; anything malformed becomes a `failed` error
 */
export function parseDownloadResponse(raw: unknown): DownloadResponse {
  const failed: DownloadResponse = { ok: false, error: 'failed' }
  if (!isPlain(raw)) return failed
  if (raw.ok === false) {
    const { error } = raw
    return hasOnlyKeys(raw, ['ok', 'error']) && isError(error)
      ? { ok: false, error }
      : failed
  }
  if (raw.ok !== true || !hasOnlyKeys(raw, ['ok', 'status'])) return failed
  const status = parseStatus(raw.status)
  return status ? { ok: true, status } : failed
}

/**
 * Validates a runtime message as a storage request of one type (trust boundary).
 * @param raw - untrusted message
 * @param type - expected message type
 * @returns the request, or null when it is not one
 */
export function parseStorageRequest(
  raw: unknown,
  type: StorageRequest['type']
): StorageRequest | null {
  if (!isPlain(raw) || raw.type !== type) return null
  const { action } = raw
  if (action === 'info' || action === 'clear')
    return hasOnlyKeys(raw, ['type', 'action']) ? { type, action } : null
  if (action !== 'remove' || !hasOnlyKeys(raw, ['type', 'action', 'pair']))
    return null
  const pair = parsePair(raw.pair)
  return pair ? { type, action, pair } : null
}

const parseModel = (raw: unknown): StoredModel | null => {
  if (!isPlain(raw) || !hasOnlyKeys(raw, ['pair', 'bytes'])) return null
  const pair = parsePair(raw.pair)
  return pair && isCount(raw.bytes) ? { pair, bytes: raw.bytes } : null
}

const parseInfo = (raw: unknown): StorageInfo | null => {
  if (!isPlain(raw) || !hasOnlyKeys(raw, ['lines', 'bytes', 'models']))
    return null
  const { lines, bytes, models } = raw
  if (!isCount(lines) || !isCount(bytes) || !Array.isArray(models)) return null
  if (models.length > MAX_MODELS) return null
  const parsed = models.map(parseModel)
  return parsed.every((model) => model !== null)
    ? { lines, bytes, models: parsed }
    : null
}

/**
 * Validates a storage answer (trust boundary: it crosses contexts).
 * @param raw - untrusted value
 * @returns the answer; anything malformed becomes a `failed` error
 */
export function parseStorageResponse(raw: unknown): StorageResponse {
  const failed: StorageResponse = { ok: false, error: 'failed' }
  if (!isPlain(raw)) return failed
  if (raw.ok === false) {
    const { error } = raw
    return hasOnlyKeys(raw, ['ok', 'error']) && isError(error)
      ? { ok: false, error }
      : failed
  }
  if (raw.ok !== true || !hasOnlyKeys(raw, ['ok', 'info'])) return failed
  const info = parseInfo(raw.info)
  return info ? { ok: true, info } : failed
}
