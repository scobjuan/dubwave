import { downloadPair } from './browser-engine'
import { hostDownload } from './client'
import type { DownloadProgress, LanguagePair } from './engine'
import type { DownloadPlan } from './messages'

/**
 * Starts the download a plan names. Called synchronously inside a click handler: a page download
 * needs the click (ADR 0027). Page downloads report `loaded` as a fraction of a `total` of 1.
 */
export type DownloadFn = (
  pair: LanguagePair,
  plan: DownloadPlan,
  onProgress: (progress: DownloadProgress) => void,
  signal: AbortSignal
) => Promise<void>

/**
 * Runs the download the translation host planned: a local model downloads inside the host and
 * can be cancelled; the browser's own model downloads here, from the click (ADR 0027), and
 * reports a fraction.
 */
export const downloadByPlan: DownloadFn = (pair, plan, onProgress, signal) =>
  plan.where === 'host'
    ? hostDownload(pair, onProgress, signal)
    : downloadPair(pair, (fraction) => {
        onProgress({ phase: 'download', loaded: fraction, total: 1 })
      })
