import { IDBFactory } from 'fake-indexeddb'
import { describe, expect, it } from 'vitest'

import {
  CACHE_DB,
  cacheKey,
  IndexedDbTranslationCache,
  MAX_ENTRIES
} from '@/translate/cache'
import { MAX_TEXT } from '@/translate/messages'

const enEs = { source: 'en', target: 'es' }
const enFr = { source: 'en', target: 'fr' }

/** A cache on a fresh fake IndexedDB, with a clock the test moves by hand. */
const setup = (limit?: number) => {
  const factory = new IDBFactory()
  const clock = { now: 1000 }
  const cache = new IndexedDbTranslationCache(factory, () => clock.now, limit)
  return { factory, clock, cache }
}

/** Every stored record, read straight from the database. */
const records = (factory: IDBFactory): Promise<unknown[]> =>
  new Promise((resolve, reject) => {
    const open = factory.open(CACHE_DB)
    open.onsuccess = () => {
      const request = open.result
        .transaction('lines', 'readonly')
        .objectStore('lines')
        .getAll()
      request.onsuccess = () => {
        resolve(request.result)
      }
      request.onerror = () => {
        reject(new Error('read failed'))
      }
    }
  })

describe('cacheKey', () => {
  it('depends on the pair and the text, and holds no subtitle text', async () => {
    const key = await cacheKey(enEs, 'Hello there')
    expect(key).toMatch(/^[0-9a-f]{64}$/)
    expect(await cacheKey(enEs, 'Hello there')).toBe(key)
    expect(await cacheKey(enFr, 'Hello there')).not.toBe(key)
    expect(await cacheKey(enEs, 'Hello there.')).not.toBe(key)
    expect(await cacheKey({ source: 'en', target: 'es' }, 'a')).not.toBe(
      await cacheKey({ source: 'en', target: 'e' }, 's a')
    )
  })
})

describe('IndexedDbTranslationCache', () => {
  it('keeps a large default limit', () => {
    expect(MAX_ENTRIES).toBeGreaterThanOrEqual(10_000)
  })

  it('returns stored lines by pair and text, undefined for the rest', async () => {
    const { cache } = setup()
    expect(await cache.getMany(enEs, ['Hi'])).toEqual([undefined])
    await cache.putMany(enEs, ['Hi', 'Bye'], ['Hola', 'Adiós'])
    expect(await cache.getMany(enEs, ['Bye', 'Other', 'Hi'])).toEqual([
      'Adiós',
      undefined,
      'Hola'
    ])
    expect(await cache.getMany(enFr, ['Hi'])).toEqual([undefined])
  })

  it('shares the stored lines with other contexts of the extension', async () => {
    const { factory, cache } = setup()
    await cache.putMany(enEs, ['Hi'], ['Hola'])
    const other = new IndexedDbTranslationCache(factory)
    expect(await other.getMany(enEs, ['Hi'])).toEqual(['Hola'])
  })

  it('stores keys and translations only, never the source text', async () => {
    const { factory, cache } = setup()
    await cache.putMany(enEs, ['A secret line'], ['Una línea'])
    const stored = await records(factory)
    expect(stored).toEqual([
      {
        key: await cacheKey(enEs, 'A secret line'),
        text: 'Una línea',
        at: 1000
      }
    ])
    expect(JSON.stringify(stored)).not.toContain('secret')
  })

  it('skips translations that are missing or too long, and ignores bad records', async () => {
    const { cache } = setup()
    await cache.putMany(enEs, ['a', 'b', 'c'], ['x'.repeat(MAX_TEXT + 1), 'B'])
    expect(await cache.getMany(enEs, ['a', 'b', 'c'])).toEqual([
      undefined,
      'B',
      undefined
    ])
  })

  it('reads stored records as untrusted data', async () => {
    const { factory, cache } = setup()
    await cache.putMany(enEs, ['a'], ['A'])
    const key = await cacheKey(enEs, 'a')
    const keyB = await cacheKey(enEs, 'b')
    await new Promise<void>((resolve) => {
      const open = factory.open(CACHE_DB)
      open.onsuccess = () => {
        const transaction = open.result.transaction('lines', 'readwrite')
        const store = transaction.objectStore('lines')
        store.put({ key, text: 42, at: 1 })
        store.put({ key: keyB, text: 'x'.repeat(MAX_TEXT + 1), at: 1 })
        transaction.oncomplete = () => {
          resolve()
        }
      }
    })
    expect(await cache.getMany(enEs, ['a', 'b'])).toEqual([
      undefined,
      undefined
    ])
  })

  it('drops the oldest lines once it holds more than its limit', async () => {
    const { factory, clock, cache } = setup(40)
    for (let round = 0; round < 5; round += 1) {
      clock.now += 1000
      await cache.putMany(
        enEs,
        Array.from(
          { length: 10 },
          (_, index) => `r${String(round)} ${String(index)}`
        ),
        Array.from({ length: 10 }, () => `t${String(round)}`)
      )
    }
    // 50 lines against a limit of 40: the 10 extra and 5% more (2), oldest first.
    const stored = (await records(factory)) as { text: string }[]
    expect(stored).toHaveLength(38)
    expect(stored.filter((record) => record.text === 't0')).toHaveLength(0)
    expect(stored.filter((record) => record.text === 't1')).toHaveLength(8)
    expect(await cache.getMany(enEs, ['r4 9', 'r0 0'])).toEqual([
      't4',
      undefined
    ])
  })

  it('counts the stored lines and their approximate size', async () => {
    const { cache } = setup()
    expect(await cache.stats()).toEqual({ lines: 0, bytes: 0 })
    await cache.putMany(enEs, ['Hi', 'Bye'], ['Hola', 'Adiós'])
    // 72 bytes of key and time per line, plus the text in UTF-16.
    expect(await cache.stats()).toEqual({ lines: 2, bytes: 72 * 2 + 9 * 2 })
  })

  it('clears every line', async () => {
    const { cache } = setup()
    await cache.putMany(enEs, ['Hi'], ['Hola'])
    await cache.clear()
    expect(await cache.getMany(enEs, ['Hi'])).toEqual([undefined])
  })

  it('fails without IndexedDB, and opens again on the next call', async () => {
    await expect(
      new IndexedDbTranslationCache(undefined).getMany(enEs, ['Hi'])
    ).rejects.toThrow()
    const factory = new IDBFactory()
    let refuse = true
    const flaky = {
      open: (name: string, version?: number) => {
        if (!refuse) return factory.open(name, version)
        refuse = false
        const request = { error: null } as unknown as IDBOpenDBRequest
        setTimeout(() => {
          request.onerror?.(new Event('error'))
        }, 0)
        return request
      }
    } as unknown as IDBFactory
    const cache = new IndexedDbTranslationCache(flaky)
    await expect(cache.getMany(enEs, ['Hi'])).rejects.toThrow(
      'IndexedDB did not open'
    )
    expect(await cache.getMany(enEs, ['Hi'])).toEqual([undefined])
  })
})
