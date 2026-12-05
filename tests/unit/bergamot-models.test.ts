import { IDBFactory } from 'fake-indexeddb'
import { describe, expect, it } from 'vitest'

import { IndexedDbFileStore, MODEL_DB } from '@/translate/bergamot/file-store'
import {
  FILE_KINDS,
  findModel,
  MODEL_CDN,
  MODELS,
  precisionOf
} from '@/translate/bergamot/models'

const HEX = /^[0-9a-f]{64}$/

describe('pinned models', () => {
  it('lists English to Spanish and Spanish to English', () => {
    expect(MODELS.map((model) => model.pair)).toEqual([
      { source: 'en', target: 'es' },
      { source: 'es', target: 'en' }
    ])
  })

  it.each(MODELS)(
    'has three well-formed files for $pair.source>$pair.target',
    (model) => {
      expect(FILE_KINDS).toEqual(['model', 'lex', 'vocab'])
      for (const kind of FILE_KINDS) {
        const file = model.files[kind]
        expect(file.path).toMatch(
          /^main-workspace\/translations-models-v2\/[0-9a-f-]+\.zst$/
        )
        expect(file.sha256).toMatch(HEX)
        expect(file.decompressedSha256).toMatch(HEX)
        expect(file.size).toBeGreaterThan(0)
        expect(file.decompressedSize).toBeGreaterThan(file.size)
      }
      expect(precisionOf(model)).toBe('int8shiftAlphaAll')
    }
  )

  it('shares the vocabulary between both directions', () => {
    const [enEs, esEn] = MODELS
    expect(enEs?.files.vocab.sha256).toBe(esEn?.files.vocab.sha256)
  })

  it('finds a pair, and nothing for others', () => {
    expect(findModel({ source: 'es', target: 'en' })?.files.model.name).toBe(
      'model.esen.intgemm.alphas.bin'
    )
    expect(findModel({ source: 'en', target: 'fr' })).toBeUndefined()
    expect(findModel({ source: 'en', target: 'es' }, [])).toBeUndefined()
    expect(MODEL_CDN).toBe(
      'https://firefox-settings-attachments.cdn.mozilla.net/'
    )
  })
})

const bytes = (...values: number[]) => new Uint8Array(values).buffer

describe('IndexedDbFileStore', () => {
  it('stores, reads and deletes files by key', async () => {
    const store = new IndexedDbFileStore(new IDBFactory())
    expect(await store.has('a')).toBe(false)
    expect(await store.get('a')).toBeUndefined()
    await store.put('a', bytes(1, 2, 3))
    expect(await store.has('a')).toBe(true)
    expect([
      ...new Uint8Array((await store.get('a')) ?? new ArrayBuffer(0))
    ]).toEqual([1, 2, 3])
    await store.put('a', bytes(4))
    expect((await store.get('a'))?.byteLength).toBe(1)
    await store.delete('a')
    expect(await store.has('a')).toBe(false)
  })

  it('shares the database between instances of the same context', async () => {
    const factory = new IDBFactory()
    await new IndexedDbFileStore(factory).put('k', bytes(9))
    expect(await new IndexedDbFileStore(factory).has('k')).toBe(true)
  })

  it('ignores records it did not write', async () => {
    const factory = new IDBFactory()
    const store = new IndexedDbFileStore(factory)
    await store.put('k', bytes(1))
    const db = await new Promise<IDBDatabase>((resolve) => {
      const request = factory.open(MODEL_DB, 1)
      request.onsuccess = () => {
        resolve(request.result)
      }
    })
    await new Promise<void>((resolve) => {
      const transaction = db.transaction('files', 'readwrite')
      transaction.objectStore('files').put({ key: 'odd', data: 'text' })
      transaction.oncomplete = () => {
        resolve()
      }
    })
    db.close()
    expect(await store.get('odd')).toBeUndefined()
  })

  it('fails a request that IndexedDB refuses', async () => {
    const failing = (error: DOMException | null) => {
      const request = { error } as unknown as IDBRequest
      queueMicrotask(() => {
        request.onerror?.(new Event('error'))
      })
      return request
    }
    const db = {
      transaction: () => ({
        objectStore: () => ({
          count: () => failing(new DOMException('quota', 'QuotaExceededError')),
          put: () => failing(null)
        })
      })
    }
    const factory = {
      open: () => {
        const request = { result: db } as unknown as IDBOpenDBRequest
        queueMicrotask(() => {
          request.onsuccess?.(new Event('success'))
        })
        return request
      }
    } as unknown as IDBFactory
    const store = new IndexedDbFileStore(factory)
    await expect(store.has('a')).rejects.toThrow('quota')
    await expect(store.put('a', bytes(1))).rejects.toThrow('request failed')
  })

  it('reports a database that does not open, then tries again', async () => {
    const real = new IDBFactory()
    let refuse = true
    const factory = {
      open: (name: string, version: number) => {
        if (!refuse) return real.open(name, version)
        const request = { error: null } as unknown as IDBOpenDBRequest
        queueMicrotask(() => {
          request.onerror?.(new Event('error'))
        })
        return request
      }
    } as unknown as IDBFactory
    const store = new IndexedDbFileStore(factory)
    await expect(store.has('a')).rejects.toThrow('did not open')
    refuse = false
    expect(await store.has('a')).toBe(false)
  })
})
