import type { LanguagePair } from '../engine'
import { hasOnlyKeys, isLine, isPlain, MAX_BATCH, parsePair } from '../messages'
import type { GemmPrecision, ModelFiles } from './runtime'

/** Largest model file the worker accepts (current models are about 32 MB). */
export const MAX_MODEL_FILE = 128 * 1024 * 1024

/** Request from the translation host to the engine worker. */
export type WorkerRequest =
  | { id: number; kind: 'init' }
  | {
      id: number
      kind: 'load'
      pair: LanguagePair
      precision: GemmPrecision
      files: ModelFiles
    }
  | { id: number; kind: 'translate'; pair: LanguagePair; texts: string[] }

/** Why the worker could not do what it was asked. */
export type WorkerError = 'invalid' | 'not-loaded' | 'failed'

/** Answer of the engine worker, matched to its request by `id`. */
export type WorkerResponse =
  | { id: number; ok: true; texts?: string[] }
  | { id: number; ok: false; error: WorkerError }

const isId = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

const isPrecision = (value: unknown): value is GemmPrecision =>
  value === 'int8shiftAlphaAll' || value === 'int8shiftAll'

const isModelFile = (value: unknown): value is ArrayBuffer =>
  value instanceof ArrayBuffer &&
  value.byteLength > 0 &&
  value.byteLength <= MAX_MODEL_FILE

const parseFiles = (raw: unknown): ModelFiles | null => {
  if (!isPlain(raw) || !hasOnlyKeys(raw, ['model', 'lex', 'vocab'])) return null
  const { model, lex, vocab } = raw
  return isModelFile(model) && isModelFile(lex) && isModelFile(vocab)
    ? { model, lex, vocab }
    : null
}

/**
 * Validates a message received by the engine worker.
 * @param raw - untrusted message
 * @returns the request, or null when it is not one
 */
export function parseWorkerRequest(raw: unknown): WorkerRequest | null {
  if (!isPlain(raw) || !isId(raw.id)) return null
  const { id } = raw
  if (raw.kind === 'init')
    return hasOnlyKeys(raw, ['id', 'kind']) ? { id, kind: 'init' } : null
  if (raw.kind === 'load') {
    if (!hasOnlyKeys(raw, ['id', 'kind', 'pair', 'precision', 'files']))
      return null
    const pair = parsePair(raw.pair)
    const files = parseFiles(raw.files)
    const { precision } = raw
    return pair && files && isPrecision(precision)
      ? { id, kind: 'load', pair, precision, files }
      : null
  }
  if (raw.kind === 'translate') {
    if (!hasOnlyKeys(raw, ['id', 'kind', 'pair', 'texts'])) return null
    const pair = parsePair(raw.pair)
    const { texts } = raw
    if (!pair || !Array.isArray(texts)) return null
    if (texts.length === 0 || texts.length > MAX_BATCH) return null
    return texts.every(isLine)
      ? { id, kind: 'translate', pair, texts: [...texts] }
      : null
  }
  return null
}

/**
 * Validates a message received from the engine worker.
 * @param raw - untrusted message
 * @returns the response, or null when it is not one
 */
export function parseWorkerResponse(raw: unknown): WorkerResponse | null {
  if (!isPlain(raw) || !isId(raw.id)) return null
  const { id } = raw
  if (raw.ok === false) {
    const { error } = raw
    return hasOnlyKeys(raw, ['id', 'ok', 'error']) &&
      (error === 'invalid' || error === 'not-loaded' || error === 'failed')
      ? { id, ok: false, error }
      : null
  }
  if (raw.ok !== true || !hasOnlyKeys(raw, ['id', 'ok', 'texts'])) return null
  const { texts } = raw
  if (texts === undefined) return { id, ok: true }
  return Array.isArray(texts) &&
    texts.every((text): text is string => typeof text === 'string')
    ? { id, ok: true, texts }
    : null
}
