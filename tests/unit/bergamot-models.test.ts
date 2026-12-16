import { IDBFactory } from 'fake-indexeddb'
import { describe, expect, it } from 'vitest'

import { isModelHostPattern, MODEL_HOST } from '@/shared/sites'
import { IndexedDbFileStore, MODEL_DB } from '@/translate/bergamot/file-store'
import {
  CDN_MODELS,
  FILE_KINDS,
  findModel,
  GCS_MODELS,
  MODELS,
  modelsFor,
  MOZILLA_CDN,
  MOZILLA_GCS,
  type PairModel,
  precisionOf
} from '@/translate/bergamot/models'

import { MODEL_BUCKET } from '../../wxt.config'

const HEX = /^[0-9a-f]{64}$/

const SOURCES: { name: string; models: readonly PairModel[]; url: RegExp }[] = [
  {
    name: 'CDN',
    models: CDN_MODELS,
    url: /^https:\/\/firefox-settings-attachments\.cdn\.mozilla\.net\/main-workspace\/translations-models-v2\/[0-9a-f-]+\.zst$/
  },
  {
    name: 'bucket',
    models: GCS_MODELS,
    url: /^https:\/\/storage\.googleapis\.com\/moz-fx-translations-data--303e-prod-translations-data\/models\/[a-z]{2}-[a-z]{2}\/[\w-]+\/exported\/[\w.]+\.gz$/
  }
]

describe('pinned models', () => {
  it("takes Mozilla's CDN in Firefox and its bucket in Chromium browsers", () => {
    expect(modelsFor(true)).toBe(CDN_MODELS)
    expect(modelsFor(false)).toBe(GCS_MODELS)
    // Unit tests build for Chromium.
    expect(MODELS).toBe(GCS_MODELS)
    expect(MOZILLA_CDN).toBe(
      'https://firefox-settings-attachments.cdn.mozilla.net/'
    )
    expect(MOZILLA_GCS).toBe(
      'https://storage.googleapis.com/moz-fx-translations-data--303e-prod-translations-data/'
    )
  })

  it('holds the Chromium permission for exactly the bucket it downloads from', () => {
    expect(MODEL_BUCKET).toBe(`${MOZILLA_GCS}*`)
    expect(MOZILLA_GCS.startsWith(MODEL_HOST)).toBe(true)
    expect(isModelHostPattern(MODEL_BUCKET)).toBe(true)
    expect(isModelHostPattern(MOZILLA_CDN)).toBe(false)
  })

  it.each(SOURCES)(
    'lists English to Spanish and Spanish to English from the $name',
    ({ models }) => {
      expect(models.map((model) => model.pair)).toEqual([
        { source: 'en', target: 'es' },
        { source: 'es', target: 'en' }
      ])
    }
  )

  it.each(SOURCES)(
    'has three well-formed files per pair from the $name',
    ({ models, url }) => {
      expect(FILE_KINDS).toEqual(['model', 'lex', 'vocab'])
      for (const model of models) {
        for (const kind of FILE_KINDS) {
          const file = model.files[kind]
          expect(file.url).toMatch(url)
          expect(file.compression).toBe(
            url.source.endsWith('zst$') ? 'zstd' : 'gzip'
          )
          expect(file.sha256).toMatch(HEX)
          expect(file.decompressedSha256).toMatch(HEX)
          expect(file.size).toBeGreaterThan(0)
          expect(file.decompressedSize).toBeGreaterThan(file.size)
        }
        expect(precisionOf(model)).toBe('int8shiftAlphaAll')
      }
    }
  )

  it('gets the same decompressed files from both sources', () => {
    const content = (models: readonly PairModel[]) =>
      models.map((model) =>
        FILE_KINDS.map((kind) => ({
          name: model.files[kind].name,
          size: model.files[kind].decompressedSize,
          sha256: model.files[kind].decompressedSha256
        }))
      )
    expect(content(GCS_MODELS)).toEqual(content(CDN_MODELS))
    for (const kind of FILE_KINDS)
      expect(GCS_MODELS[0]?.files[kind].url).toContain(
        `/${String(GCS_MODELS[0]?.files[kind].name)}.gz`
      )
  })

  it('shares the vocabulary between both directions', () => {
    const [enEs, esEn] = CDN_MODELS
    expect(enEs?.files.vocab.sha256).toBe(esEn?.files.vocab.sha256)
    const [gcsEnEs, gcsEsEn] = GCS_MODELS
    expect(gcsEnEs?.files.vocab.decompressedSha256).toBe(
      gcsEsEn?.files.vocab.decompressedSha256
    )
  })

  it('finds a pair, and nothing for others', () => {
    expect(findModel({ source: 'es', target: 'en' })?.files.model.name).toBe(
      'model.esen.intgemm.alphas.bin'
    )
    expect(findModel({ source: 'en', target: 'fr' })).toBeUndefined()
    expect(findModel({ source: 'en', target: 'es' }, [])).toBeUndefined()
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
