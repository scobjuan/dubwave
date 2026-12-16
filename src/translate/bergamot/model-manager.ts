import { decompress as zstdDecompress } from 'fzstd'

import { withTimeout } from '@/shared/timeout'

import type { DownloadProgress, LanguagePair } from '../engine'
import type { ModelSource } from './engine'
import type { FileStore } from './file-store'
import {
  type Compression,
  FILE_KINDS,
  findModel,
  modelBytes,
  type ModelFileEntry,
  MODELS,
  type PairModel,
  precisionOf
} from './models'
import type { GemmPrecision, ModelFiles } from './runtime'

/**
 * A download that receives nothing for this long fails as `network`, so it never sits at the same
 * byte count forever (ADR 0038).
 */
export const STALL_MS = 60_000

/** The parts of a fetch `Response` the download reads. */
export interface DownloadResponse {
  ok: boolean
  body: { getReader: () => ReadableStreamDefaultReader<Uint8Array> } | null
}

/** What the manager needs from the platform (replaced in tests). */
export interface ManagerDeps {
  fetch: (
    url: string,
    init: { signal?: AbortSignal }
  ) => Promise<DownloadResponse>
  /** SHA-256 of some bytes, lowercase hex. */
  sha256: (data: Uint8Array) => Promise<string>
  /** Decompression (output sized by the decoder, so a short file shows). */
  decompress: (
    data: Uint8Array,
    compression: Compression
  ) => Promise<Uint8Array>
}

/**
 * Hashes bytes with Web Crypto.
 * @param data - bytes
 * @returns the SHA-256, lowercase hex
 */
export async function sha256Hex(data: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    data as Uint8Array<ArrayBuffer>
  )
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

/**
 * Decompresses gzip with the browser's own decoder.
 * @param data - a gzip file
 * @returns its content; rejects when the file is damaged or cut short
 */
export async function gunzip(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as Uint8Array<ArrayBuffer>])
    .stream()
    .pipeThrough(new DecompressionStream('gzip'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

/**
 * Platform implementations: global fetch, Web Crypto, the bundled zstd decoder (MIT) and the
 * browser's gzip decoder.
 */
export const DEFAULT_DEPS: ManagerDeps = {
  fetch: (url, init) => fetch(url, { ...init, credentials: 'omit' }),
  sha256: sha256Hex,
  decompress: (data, compression) =>
    compression === 'zstd'
      ? Promise.resolve().then(() => zstdDecompress(data))
      : gunzip(data)
}

/** Why a download stopped. */
export class ModelDownloadError extends Error {
  /**
   * @param reason - `network` (fetch failed or was refused), `integrity` (size or hash
   *   mismatch), `storage` (the store refused the file) or `aborted`
   */
  constructor(
    readonly reason: 'network' | 'integrity' | 'storage' | 'aborted'
  ) {
    super(`Model download failed: ${reason}`)
    this.name = 'ModelDownloadError'
  }
}

const keyOf = (pair: LanguagePair): string => `${pair.source}>${pair.target}`

/** Copies a view into a buffer of its own, so it can be moved to a worker. */
const ownBuffer = (view: Uint8Array): ArrayBuffer =>
  view.byteOffset === 0 && view.byteLength === view.buffer.byteLength
    ? (view.buffer as ArrayBuffer)
    : view.slice().buffer

/**
 * The Bergamot model manager (ADR 0028, ADR 0039): downloads the pinned files of a pair from
 * Mozilla's servers, checks size and SHA-256 before and after decompression, and keeps the compressed bytes in a
 * {@link FileStore}. It is the engine's {@link ModelSource}.
 */
export class ModelManager implements ModelSource {
  private readonly downloads = new Map<string, Promise<void>>()

  /**
   * @param store - where verified files are kept
   * @param deps - fetch, hashing and decompression
   * @param models - pinned model list
   */
  constructor(
    private readonly store: FileStore,
    private readonly deps: ManagerDeps = DEFAULT_DEPS,
    private readonly models: readonly PairModel[] = MODELS
  ) {}

  supports(pair: LanguagePair): boolean {
    return findModel(pair, this.models) !== undefined
  }

  async isStored(pair: LanguagePair): Promise<boolean> {
    const model = findModel(pair, this.models)
    if (!model) return false
    for (const kind of FILE_KINDS)
      if (!(await this.store.has(model.files[kind].sha256))) return false
    return true
  }

  /**
   * Reads and decompresses the stored files of a pair. A stored file with the wrong decompressed
   * size is removed, so the pair becomes downloadable again.
   * @param pair - languages
   * @returns fresh buffers and the model precision; rejects when a file is missing or damaged
   */
  async read(
    pair: LanguagePair
  ): Promise<{ files: ModelFiles; precision: GemmPrecision }> {
    const model = findModel(pair, this.models)
    if (!model) throw new Error('Language pair not supported')
    const files: Partial<ModelFiles> = {}
    for (const kind of FILE_KINDS) {
      const entry = model.files[kind]
      const stored = await this.store.get(entry.sha256)
      if (!stored) throw new Error('Model file missing')
      const bytes = await this.unpack(new Uint8Array(stored), entry)
      if (!bytes) {
        await this.store.delete(entry.sha256)
        throw new Error('Model file damaged')
      }
      files[kind] = ownBuffer(bytes)
    }
    return { files: files as ModelFiles, precision: precisionOf(model) }
  }

  /**
   * @param pair - languages
   * @returns compressed bytes still to download for the pair (0 when stored); rejects when the
   *   store cannot be read
   */
  async missingBytes(pair: LanguagePair): Promise<number> {
    const missing = await this.missing(pair)
    return missing.reduce((sum, file) => sum + file.size, 0)
  }

  /**
   * @returns the pairs whose files are all stored, with the compressed size of each pair's files
   *   (a shared vocabulary counts in both pairs)
   */
  async stored(): Promise<{ pair: LanguagePair; bytes: number }[]> {
    const stored: { pair: LanguagePair; bytes: number }[] = []
    for (const model of this.models)
      if (await this.isStored(model.pair))
        stored.push({ pair: model.pair, bytes: modelBytes(model) })
    return stored
  }

  /**
   * Deletes the stored files of a pair, keeping those another stored pair uses (the shared
   * vocabulary).
   * @param pair - languages
   */
  async remove(pair: LanguagePair): Promise<void> {
    const model = findModel(pair, this.models)
    if (!model) return
    const kept = new Set<string>()
    for (const other of this.models)
      if (other !== model && (await this.isStored(other.pair)))
        for (const kind of FILE_KINDS) kept.add(other.files[kind].sha256)
    for (const kind of FILE_KINDS) {
      const key = model.files[kind].sha256
      if (!kept.has(key)) await this.store.delete(key)
    }
  }

  /**
   * Downloads the files of a pair that are not stored yet, then checks them all and stores them.
   * A second call for the same pair while the first runs joins it (its progress goes to the first
   * caller).
   * @param pair - languages
   * @param onProgress - bytes received of the missing ones, then the check
   * @param signal - cancels the download
   * @returns a promise that settles once every file is stored; rejects with a
   *   {@link ModelDownloadError}
   */
  download(
    pair: LanguagePair,
    onProgress: (progress: DownloadProgress) => void,
    signal?: AbortSignal
  ): Promise<void> {
    const key = keyOf(pair)
    const running = this.downloads.get(key)
    if (running) return running
    const job = this.fetchMissing(pair, onProgress, signal).finally(() => {
      this.downloads.delete(key)
    })
    this.downloads.set(key, job)
    return job
  }

  private async missing(pair: LanguagePair): Promise<ModelFileEntry[]> {
    const model = findModel(pair, this.models)
    if (!model) throw new ModelDownloadError('network')
    const missing: ModelFileEntry[] = []
    for (const kind of FILE_KINDS) {
      const entry = model.files[kind]
      const seen = missing.some((file) => file.sha256 === entry.sha256)
      if (!seen && !(await this.safeHas(entry.sha256))) missing.push(entry)
    }
    return missing
  }

  private async fetchMissing(
    pair: LanguagePair,
    onProgress: (progress: DownloadProgress) => void,
    signal: AbortSignal | undefined
  ): Promise<void> {
    const missing = await this.missing(pair)
    const total = missing.reduce((sum, file) => sum + file.size, 0)
    let before = 0
    onProgress({ phase: 'download', loaded: 0, total })
    const fetched: { entry: ModelFileEntry; bytes: Uint8Array }[] = []
    for (const entry of missing) {
      const bytes = await this.fetchFile(entry, signal, (received) => {
        onProgress({ phase: 'download', loaded: before + received, total })
      })
      fetched.push({ entry, bytes })
      before += entry.size
    }
    onProgress({ phase: 'check' })
    for (const { entry, bytes } of fetched) {
      await this.verify(bytes, entry)
      if (signal?.aborted) throw new ModelDownloadError('aborted')
      try {
        await this.store.put(entry.sha256, ownBuffer(bytes))
      } catch {
        throw new ModelDownloadError('storage')
      }
    }
  }

  private async safeHas(key: string): Promise<boolean> {
    try {
      return await this.store.has(key)
    } catch {
      throw new ModelDownloadError('storage')
    }
  }

  private async fetchFile(
    entry: ModelFileEntry,
    signal: AbortSignal | undefined,
    onBytes: (received: number) => void
  ): Promise<Uint8Array> {
    const stop = (): never => {
      throw new ModelDownloadError(signal?.aborted ? 'aborted' : 'network')
    }
    if (signal?.aborted) stop()
    let response: DownloadResponse
    try {
      response = await withTimeout(
        this.deps.fetch(entry.url, signal ? { signal } : {}),
        STALL_MS
      )
    } catch {
      return stop()
    }
    if (!response.ok || !response.body) return stop()
    const reader = response.body.getReader()
    const bytes = new Uint8Array(entry.size)
    let received = 0
    try {
      for (;;) {
        if (signal?.aborted) stop()
        const { done, value } = await withTimeout(reader.read(), STALL_MS)
        if (done) break
        // More bytes than pinned: not the file we expect.
        if (received + value.byteLength > entry.size)
          throw new ModelDownloadError('integrity')
        bytes.set(value, received)
        received += value.byteLength
        onBytes(received)
      }
    } catch (error) {
      void reader.cancel().catch(() => undefined)
      if (error instanceof ModelDownloadError) throw error
      return stop()
    }
    if (received !== entry.size) throw new ModelDownloadError('integrity')
    return bytes
  }

  private async verify(
    bytes: Uint8Array,
    entry: ModelFileEntry
  ): Promise<void> {
    if ((await this.deps.sha256(bytes)) !== entry.sha256)
      throw new ModelDownloadError('integrity')
    const unpacked = await this.unpack(bytes, entry)
    if (
      !unpacked ||
      (await this.deps.sha256(unpacked)) !== entry.decompressedSha256
    )
      throw new ModelDownloadError('integrity')
  }

  private async unpack(
    bytes: Uint8Array,
    entry: ModelFileEntry
  ): Promise<Uint8Array | null> {
    try {
      const out = await this.deps.decompress(bytes, entry.compression)
      return out.byteLength === entry.decompressedSize ? out : null
    } catch {
      return null
    }
  }
}
