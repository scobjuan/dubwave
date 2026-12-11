import { sha256Hex } from './bergamot/model-manager'
import type { LanguagePair } from './engine'
import { MAX_TEXT } from './messages'

/** Translated lines kept by the host, by language pair and source text (ADR 0030). */
export interface TranslationCache {
  /**
   * @param pair - languages
   * @param texts - source lines
   * @returns one stored translation per line, undefined where none is stored
   */
  getMany: (
    pair: LanguagePair,
    texts: readonly string[]
  ) => Promise<(string | undefined)[]>
  /**
   * @param pair - languages
   * @param texts - source lines
   * @param translations - one translation per source line
   */
  putMany: (
    pair: LanguagePair,
    texts: readonly string[],
    translations: readonly string[]
  ) => Promise<void>
  /** Deletes every stored translation. */
  clear: () => Promise<void>
  /**
   * @returns how many lines are stored and about how many bytes they take
   */
  stats: () => Promise<{ lines: number; bytes: number }>
}

/** Bytes a stored line takes besides its text: the hexadecimal key and the time. */
const RECORD_OVERHEAD = 64 + 8

/** IndexedDB database of the translation cache (one per extension, shared by its contexts). */
export const CACHE_DB = 'dubwave-translations'

/** Most lines kept, about 13 feature films of subtitles and a few megabytes. */
export const MAX_ENTRIES = 20_000

/** Share of the limit removed beyond the excess when the cache is full, so pruning runs rarely. */
export const PRUNE_SHARE = 0.05

const STORE = 'lines'
const BY_AGE = 'at'

/** A stored line: the translation under the hash of its pair and source text, and when. */
interface LineRecord {
  key: string
  text: string
  at: number
}

const done = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => {
      resolve(request.result)
    }
    request.onerror = () => {
      reject(request.error ?? new Error('IndexedDB request failed'))
    }
  })

const finished = (transaction: IDBTransaction): Promise<void> =>
  new Promise((resolve, reject) => {
    transaction.oncomplete = () => {
      resolve()
    }
    transaction.onerror = transaction.onabort = () => {
      reject(transaction.error ?? new Error('IndexedDB transaction failed'))
    }
  })

/** Stored data is read back as untrusted: a record must hold a plain line. */
const translationOf = (value: unknown): string | undefined => {
  if (typeof value !== 'object' || value === null) return undefined
  const { text } = value as Partial<LineRecord>
  return typeof text === 'string' && text.length <= MAX_TEXT ? text : undefined
}

/**
 * Key of a line in the cache: the SHA-256 of its pair and source text, so the stored keys are
 * short and hold no subtitle text.
 * @param pair - languages
 * @param text - source line
 * @returns the hexadecimal key
 */
export async function cacheKey(
  pair: LanguagePair,
  text: string
): Promise<string> {
  const data = new TextEncoder().encode(
    JSON.stringify([pair.source, pair.target, text])
  )
  return sha256Hex(data)
}

/** {@link TranslationCache} in the extension's IndexedDB; the oldest lines go first when full. */
export class IndexedDbTranslationCache implements TranslationCache {
  private opening: Promise<IDBDatabase> | null = null

  /**
   * @param factory - IndexedDB of this context (replaced in tests)
   * @param now - clock in milliseconds (replaced in tests)
   * @param limit - most lines kept
   */
  constructor(
    private readonly factory: IDBFactory | undefined = globalThis.indexedDB,
    private readonly now: () => number = Date.now,
    private readonly limit = MAX_ENTRIES
  ) {}

  async getMany(
    pair: LanguagePair,
    texts: readonly string[]
  ): Promise<(string | undefined)[]> {
    const keys = await Promise.all(texts.map((text) => cacheKey(pair, text)))
    const store = (await this.open())
      .transaction(STORE, 'readonly')
      .objectStore(STORE)
    const values = await Promise.all(keys.map((key) => done(store.get(key))))
    return values.map(translationOf)
  }

  async putMany(
    pair: LanguagePair,
    texts: readonly string[],
    translations: readonly string[]
  ): Promise<void> {
    const keys = await Promise.all(texts.map((text) => cacheKey(pair, text)))
    const transaction = (await this.open()).transaction(STORE, 'readwrite')
    const store = transaction.objectStore(STORE)
    const at = this.now()
    keys.forEach((key, index) => {
      const text = translations[index]
      if (text !== undefined && text.length <= MAX_TEXT) {
        const record: LineRecord = { key, text, at }
        store.put(record)
      }
    })
    this.prune(store)
    await finished(transaction)
  }

  async clear(): Promise<void> {
    const transaction = (await this.open()).transaction(STORE, 'readwrite')
    transaction.objectStore(STORE).clear()
    await finished(transaction)
  }

  async stats(): Promise<{ lines: number; bytes: number }> {
    const store = (await this.open())
      .transaction(STORE, 'readonly')
      .objectStore(STORE)
    let lines = 0
    let bytes = 0
    const cursor = store.openCursor()
    await new Promise<void>((resolve, reject) => {
      cursor.onsuccess = () => {
        const current = cursor.result
        if (!current) {
          resolve()
          return
        }
        lines += 1
        // UTF-16 text, as the browser keeps strings.
        bytes +=
          RECORD_OVERHEAD + (translationOf(current.value)?.length ?? 0) * 2
        current.continue()
      }
      cursor.onerror = () => {
        reject(cursor.error ?? new Error('IndexedDB cursor failed'))
      }
    })
    return { lines, bytes }
  }

  /**
   * Removes the oldest lines once the store holds more than its limit, in the transaction that
   * just wrote (requests run in order, so the count includes the new lines).
   */
  private prune(store: IDBObjectStore): void {
    const counting = store.count()
    counting.onsuccess = () => {
      if (counting.result <= this.limit) return
      let excess =
        counting.result - this.limit + Math.floor(this.limit * PRUNE_SHARE)
      const cursor = store.index(BY_AGE).openCursor()
      cursor.onsuccess = () => {
        const current = cursor.result
        if (!current || excess <= 0) return
        current.delete()
        excess -= 1
        current.continue()
      }
    }
  }

  private open(): Promise<IDBDatabase> {
    this.opening ??= new Promise<IDBDatabase>((resolve, reject) => {
      if (!this.factory) {
        reject(new Error('No IndexedDB in this context'))
        return
      }
      const request = this.factory.open(CACHE_DB, 1)
      request.onupgradeneeded = () => {
        request.result
          .createObjectStore(STORE, { keyPath: 'key' })
          .createIndex(BY_AGE, 'at')
      }
      request.onsuccess = () => {
        resolve(request.result)
      }
      request.onerror = () => {
        reject(request.error ?? new Error('IndexedDB did not open'))
      }
    }).catch((error: unknown) => {
      // Let the next call try again.
      this.opening = null
      throw error
    })
    return this.opening
  }
}
