import { browser } from 'wxt/browser'

import { withTimeout } from '@/shared/timeout'

import type { DownloadProgress, LanguagePair } from './engine'
import {
  AVAILABILITY,
  type AvailabilityResponse,
  DOWNLOAD,
  type DownloadRequest,
  type DownloadResponse,
  parseAvailabilityResponse,
  parseDownloadResponse,
  parseStorageResponse,
  parseTranslateResponse,
  STORAGE,
  type StorageRequest,
  type StorageResponse,
  TRANSLATE,
  type TranslateResponse,
  WINDOW_DOWNLOAD
} from './messages'

/**
 * Asks the translation host whether a pair can be translated (content scripts and extension
 * pages, ADR 0027).
 * @param pair - languages
 * @returns the validated answer; a failed message becomes a `failed` error
 */
export async function askAvailability(
  pair: LanguagePair
): Promise<AvailabilityResponse> {
  try {
    const answer: unknown = await browser.runtime.sendMessage({
      type: AVAILABILITY,
      pair
    })
    return parseAvailabilityResponse(answer)
  } catch {
    return { ok: false, error: 'failed' }
  }
}

/**
 * Longest wait for a batch, above the host's own engine timeout: a background that never answers
 * (service worker or offscreen document gone) must not hold the lookahead forever.
 */
export const TRANSLATE_TIMEOUT_MS = 30_000

/**
 * Asks the translation host to translate a batch of lines (content scripts, ADR 0027).
 * @param pair - languages
 * @param texts - lines to translate (untrusted text, never logged)
 * @returns the validated answer; a failed message becomes a `failed` error
 */
export async function translateLines(
  pair: LanguagePair,
  texts: readonly string[]
): Promise<TranslateResponse> {
  try {
    const answer: unknown = await withTimeout(
      browser.runtime.sendMessage({ type: TRANSLATE, pair, texts }),
      TRANSLATE_TIMEOUT_MS
    )
    return parseTranslateResponse(answer, texts.length)
  } catch {
    return { ok: false, error: 'failed' }
  }
}

/** A storage action as the settings page sends it (without the message type). */
export type StorageAction =
  { action: 'info' | 'clear' } | { action: 'remove'; pair: LanguagePair }

/**
 * Reads what the translation host keeps on the device, or frees part of it (settings page only,
 * ADR 0030).
 * @param action - read, clear the saved translations, or remove the local model of a pair
 * @returns what is kept after the action; a failed message becomes a `failed` error
 */
export async function askStorage(
  action: StorageAction
): Promise<StorageResponse> {
  try {
    const message: StorageRequest = { type: STORAGE, ...action }
    const answer: unknown = await browser.runtime.sendMessage(message)
    return parseStorageResponse(answer)
  } catch {
    return { ok: false, error: 'failed' }
  }
}

/** A download window waits for its click (ADR 0038). */
export interface WaitingProgress {
  phase: 'waiting'
}

/** What a followed download reports: bytes or parts, the check, or a window waiting. */
export type FollowProgress = DownloadProgress | WaitingProgress

/** How often the page reads the status of a host download. */
export const POLL_MS = 250

/** A host download that ended without the pair: `cancelled` after the signal, else `failed`. */
export class HostDownloadError extends Error {
  /**
   * @param reason - why it ended
   */
  constructor(readonly reason: 'failed' | 'cancelled') {
    super(`Host download ${reason}`)
    this.name = 'HostDownloadError'
  }
}

const send = async (
  type: typeof DOWNLOAD | typeof WINDOW_DOWNLOAD,
  action: DownloadRequest['action'],
  pair: LanguagePair
): Promise<DownloadResponse> => {
  try {
    const answer: unknown = await browser.runtime.sendMessage({
      type,
      action,
      pair
    })
    return parseDownloadResponse(answer)
  } catch {
    return { ok: false, error: 'failed' }
  }
}

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Starts (or joins) a download in the background and follows it until it ends.
 * @param type - where it runs: the translation host or a download window
 * @param pair - languages
 * @param onProgress - bytes or parts received, then the check
 * @param signal - cancels the download
 * @param wait - pause between status reads
 * @returns a promise that settles once the pair is available; rejects with a
 *   {@link HostDownloadError}
 */
async function followDownload(
  type: typeof DOWNLOAD | typeof WINDOW_DOWNLOAD,
  pair: LanguagePair,
  onProgress: (progress: FollowProgress) => void,
  signal: AbortSignal | undefined,
  wait: (ms: number) => Promise<void>
): Promise<void> {
  if (signal?.aborted) throw new HostDownloadError('cancelled')
  const cancel = (): void => {
    void send(type, 'cancel', pair)
  }
  signal?.addEventListener('abort', cancel, { once: true })
  try {
    let answer = await send(type, 'start', pair)
    for (;;) {
      if (!answer.ok) throw new HostDownloadError('failed')
      const { status } = answer
      if (status.state === 'done') return
      if (status.state === 'cancelled') throw new HostDownloadError('cancelled')
      if (status.state === 'failed' || status.state === 'idle')
        throw new HostDownloadError('failed')
      if (status.state === 'checking') onProgress({ phase: 'check' })
      else if (status.state === 'waiting') onProgress({ phase: 'waiting' })
      else
        onProgress({
          phase: 'download',
          loaded: status.loaded,
          total: status.total
        })
      await wait(POLL_MS)
      answer = await send(type, 'status', pair)
    }
  } finally {
    signal?.removeEventListener('abort', cancel)
  }
}

/**
 * Starts (or joins) the download of a pair in the translation host (Bergamot, ADR 0028) and
 * follows it until it ends.
 * @param pair - languages
 * @param onProgress - bytes received, then the check
 * @param signal - cancels the download in the host
 * @param wait - pause between status reads (replaced in tests)
 * @returns a promise that settles once the pair is available; rejects with a
 *   {@link HostDownloadError}
 */
export function hostDownload(
  pair: LanguagePair,
  onProgress: (progress: DownloadProgress) => void,
  signal?: AbortSignal,
  wait: (ms: number) => Promise<void> = sleep
): Promise<void> {
  return followDownload(
    DOWNLOAD,
    pair,
    (progress) => {
      // The host never waits for a click.
      if (progress.phase !== 'waiting') onProgress(progress)
    },
    signal,
    wait
  )
}

/**
 * Opens a Dubwave window that downloads the browser translator model of a pair (ADR 0034) and
 * follows it until it ends. Closing the window or cancelling rejects with `cancelled`.
 * @param pair - languages
 * @param onProgress - the downloaded part, out of a total
 * @param signal - closes the window
 * @param wait - pause between status reads (replaced in tests)
 * @returns a promise that settles once the pair is available; rejects with a
 *   {@link HostDownloadError}
 */
export function windowDownload(
  pair: LanguagePair,
  onProgress: (progress: FollowProgress) => void,
  signal?: AbortSignal,
  wait: (ms: number) => Promise<void> = sleep
): Promise<void> {
  return followDownload(WINDOW_DOWNLOAD, pair, onProgress, signal, wait)
}
