/** Where verified model files are kept, by the SHA-256 of their compressed bytes. */
export interface FileStore {
  /**
   * @param key - SHA-256 of the file
   * @returns true when the file is stored
   */
  has: (key: string) => Promise<boolean>
  /**
   * @param key - SHA-256 of the file
   * @returns the stored bytes, or undefined
   */
  get: (key: string) => Promise<ArrayBuffer | undefined>
  /**
   * @param key - SHA-256 of the file
   * @param data - verified compressed bytes
   */
  put: (key: string, data: ArrayBuffer) => Promise<void>
  /**
   * @param key - SHA-256 of the file
   */
  delete: (key: string) => Promise<void>
}

/** IndexedDB database of the model files (one per extension, shared by its contexts). */
export const MODEL_DB = 'dubwave-models'

const STORE = 'files'

/** A stored record: the compressed bytes under their hash. */
interface FileRecord {
  key: string
  data: ArrayBuffer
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

const isRecord = (value: unknown): value is FileRecord =>
  typeof value === 'object' &&
  value !== null &&
  (value as Partial<FileRecord>).data instanceof ArrayBuffer

/** {@link FileStore} in the extension's IndexedDB (ADR 0028). */
export class IndexedDbFileStore implements FileStore {
  private opening: Promise<IDBDatabase> | null = null

  /**
   * @param factory - IndexedDB of this context (replaced in tests)
   */
  constructor(private readonly factory: IDBFactory = globalThis.indexedDB) {}

  async has(key: string): Promise<boolean> {
    return (await this.run('readonly', (store) => store.count(key))) > 0
  }

  async get(key: string): Promise<ArrayBuffer | undefined> {
    const value: unknown = await this.run('readonly', (store) => store.get(key))
    return isRecord(value) ? value.data : undefined
  }

  async put(key: string, data: ArrayBuffer): Promise<void> {
    const record: FileRecord = { key, data }
    await this.run('readwrite', (store) => store.put(record))
  }

  async delete(key: string): Promise<void> {
    await this.run('readwrite', (store) => store.delete(key))
  }

  private async run<T>(
    mode: IDBTransactionMode,
    action: (store: IDBObjectStore) => IDBRequest<T>
  ): Promise<T> {
    const db = await this.open()
    return done(action(db.transaction(STORE, mode).objectStore(STORE)))
  }

  private open(): Promise<IDBDatabase> {
    this.opening ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = this.factory.open(MODEL_DB, 1)
      request.onupgradeneeded = () => {
        request.result.createObjectStore(STORE, { keyPath: 'key' })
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
