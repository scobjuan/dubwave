import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { LanguagePair } from '@/translate/engine'
import type {
  AvailabilityResponse,
  StorageInfo,
  StorageResponse
} from '@/translate/messages'
import {
  describeRow,
  PairList,
  type PairListDeps,
  type PairRow,
  pairsOf,
  rowOf
} from '@/ui/pair-list'

import { mockI18n } from './support/i18n'

const enEs = { source: 'en', target: 'es' }
const esEn = { source: 'es', target: 'en' }
const host = { where: 'host', bytes: 26_000_000 } as const
const page = { where: 'page' } as const
const empty: StorageInfo = { lines: 0, bytes: 0, models: [] }

/** Flushes pending promise callbacks. */
const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('pairsOf', () => {
  it('lists every ordered pair of the target languages', () => {
    expect(pairsOf()).toEqual([enEs, esEn])
    expect(pairsOf(['en', 'es', 'fr'])).toHaveLength(6)
  })
})

describe('rowOf', () => {
  it('reads the availability and the stored models', () => {
    const info = { ...empty, models: [{ pair: esEn, bytes: 10 }] }
    expect(rowOf({ ok: false, error: 'failed' }, info, enEs)).toEqual({
      kind: 'unavailable'
    })
    expect(
      rowOf({ ok: true, availability: 'unavailable' }, info, enEs)
    ).toEqual({ kind: 'unavailable' })
    expect(
      rowOf(
        { ok: true, availability: 'downloadable', download: host },
        info,
        enEs
      )
    ).toEqual({ kind: 'download', plan: host })
    expect(
      rowOf({ ok: true, availability: 'downloadable' }, null, enEs)
    ).toEqual({ kind: 'download', plan: page })
    expect(rowOf({ ok: true, availability: 'available' }, info, enEs)).toEqual({
      kind: 'ready',
      localBytes: null
    })
    expect(rowOf({ ok: true, availability: 'available' }, info, esEn)).toEqual({
      kind: 'ready',
      localBytes: 10
    })
  })
})

describe('describeRow', () => {
  beforeEach(() => {
    mockI18n('en')
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  const view = (row: PairRow, pair: LanguagePair = esEn) =>
    describeRow(row, pair, 'en')

  it('names the pair and reads each state as the approved design', () => {
    expect(view({ kind: 'loading' })).toMatchObject({
      name: 'Spanish → English',
      detail: 'Checking…',
      action: null
    })
    expect(view({ kind: 'ready', localBytes: null })).toMatchObject({
      detail: 'Built-in browser translator',
      badge: 'Ready',
      action: null
    })
    expect(view({ kind: 'ready', localBytes: 26_000_000 })).toMatchObject({
      detail: 'Local model, 26 MB, stored on this device',
      badge: 'Ready',
      action: 'remove',
      actionText: 'Remove',
      actionLabel: 'Remove the Spanish → English model'
    })
    expect(view({ kind: 'download', plan: page })).toMatchObject({
      detail: 'Built-in browser translator, downloaded once by your browser',
      action: 'download',
      actionText: 'Download',
      actionLabel: 'Download Spanish → English',
      primary: true
    })
    expect(view({ kind: 'download', plan: host })).toMatchObject({
      detail: 'Local model, 26 MB to download'
    })
    expect(
      view({
        kind: 'downloading',
        plan: host,
        loaded: 16_100_000,
        total: 26_000_000
      })
    ).toMatchObject({
      detail: 'Downloading, 16.1 of 26 MB',
      progress: 62,
      action: 'cancel',
      actionLabel: 'Cancel the Spanish → English download'
    })
    expect(
      view({ kind: 'downloading', plan: page, loaded: 0.5, total: 1 })
    ).toMatchObject({ detail: 'Downloading, 50%', progress: 50, action: null })
    expect(
      view({ kind: 'downloading', plan: host, loaded: 0, total: 0 }).progress
    ).toBe(0)
    expect(view({ kind: 'checking' })).toMatchObject({
      detail: 'Checking the model',
      checking: true,
      action: null
    })
    expect(view({ kind: 'failed', plan: host })).toMatchObject({
      detail: 'Download failed. Check your connection.',
      danger: true,
      action: 'download',
      actionText: 'Try again',
      actionLabel: 'Try the Spanish → English download again'
    })
    expect(view({ kind: 'unavailable' })).toMatchObject({
      detail: 'This browser has no translator for this pair yet',
      badge: 'Not available',
      badgeOff: true
    })
  })
})

describe('PairList', () => {
  let availability: Record<string, AvailabilityResponse>
  let info: StorageInfo
  let deps: PairListDeps & {
    storage: ReturnType<typeof vi.fn>
    download: ReturnType<typeof vi.fn>
  }

  beforeEach(() => {
    availability = {
      'en>es': { ok: true, availability: 'available' },
      'es>en': { ok: true, availability: 'downloadable', download: host }
    }
    info = { lines: 3, bytes: 300, models: [] }
    deps = {
      ask: (pair) =>
        Promise.resolve(
          availability[`${pair.source}>${pair.target}`] ?? {
            ok: false,
            error: 'failed'
          }
        ),
      storage: vi.fn(
        (
          action: Parameters<PairListDeps['storage']>[0]
        ): Promise<StorageResponse> => {
          if (action.action === 'clear') info = { ...info, lines: 0, bytes: 0 }
          if (action.action === 'remove') {
            info = { ...info, models: [] }
            availability['es>en'] = {
              ok: true,
              availability: 'downloadable',
              download: host
            }
          }
          return Promise.resolve({ ok: true, info })
        }
      ),
      download: vi.fn(() => Promise.resolve())
    }
  })

  it('loads every row and what is stored', async () => {
    const onChange = vi.fn()
    const list = new PairList(deps, onChange)
    expect(list.row(enEs)).toEqual({ kind: 'loading' })
    expect(list.info).toBeNull()
    await list.refresh()
    expect(list.row(enEs)).toEqual({ kind: 'ready', localBytes: null })
    expect(list.row(esEn)).toEqual({ kind: 'download', plan: host })
    expect(list.info).toEqual(info)
    expect(onChange).toHaveBeenCalled()
  })

  it('keeps the storage unknown when the host cannot be read', async () => {
    deps.storage.mockResolvedValue({ ok: false, error: 'failed' })
    const list = new PairList(deps, () => undefined)
    await list.refresh()
    expect(list.info).toBeNull()
    await list.clear()
    expect(list.info).toBeNull()
  })

  it('downloads a pair with progress, the check, then reads it again', async () => {
    let report: Parameters<PairListDeps['download']>[2] = () => undefined
    let finish: () => void = () => undefined
    deps.download.mockImplementation(
      (_pair, _plan, onProgress: typeof report) => {
        report = onProgress
        return new Promise<void>((resolve) => {
          finish = resolve
        })
      }
    )
    const list = new PairList(deps, () => undefined)
    await list.refresh()
    list.download(enEs)
    expect(deps.download).not.toHaveBeenCalled()
    list.download(esEn)
    expect(deps.download).toHaveBeenCalledWith(
      esEn,
      host,
      expect.any(Function),
      expect.any(AbortSignal)
    )
    expect(list.row(esEn)).toEqual({
      kind: 'downloading',
      plan: host,
      loaded: 0,
      total: host.bytes
    })
    report({ phase: 'download', loaded: 10, total: host.bytes })
    expect(list.row(esEn)).toMatchObject({ kind: 'downloading', loaded: 10 })
    // A refresh while it runs keeps the download row.
    await list.refresh()
    expect(list.row(esEn)).toMatchObject({ kind: 'downloading' })
    report({ phase: 'check' })
    expect(list.row(esEn)).toEqual({ kind: 'checking' })
    availability['es>en'] = { ok: true, availability: 'available' }
    info = { ...info, models: [{ pair: esEn, bytes: host.bytes }] }
    finish()
    await flush()
    expect(list.row(esEn)).toEqual({ kind: 'ready', localBytes: host.bytes })
  })

  it('shows a failed download, and starts again from it', async () => {
    deps.download.mockRejectedValueOnce(new Error('network'))
    const list = new PairList(deps, () => undefined)
    await list.refresh()
    list.download(esEn)
    await flush()
    expect(list.row(esEn)).toEqual({ kind: 'failed', plan: host })
    list.download(esEn)
    expect(deps.download).toHaveBeenCalledTimes(2)
  })

  it('cancels a running download and reads the pair again', async () => {
    deps.download.mockImplementation(
      (
        _pair,
        _plan,
        onProgress: Parameters<PairListDeps['download']>[2],
        signal: AbortSignal
      ) =>
        new Promise<void>((_resolve, reject) => {
          signal.addEventListener('abort', () => {
            // Progress that arrives after the cancel is ignored.
            onProgress({ phase: 'check' })
            reject(new Error('cancelled'))
          })
        })
    )
    const list = new PairList(deps, () => undefined)
    await list.refresh()
    list.cancel(esEn)
    list.download(esEn)
    list.cancel(esEn)
    await flush()
    expect(list.row(esEn)).toEqual({ kind: 'download', plan: host })
  })

  it('removes a local model and clears the saved translations', async () => {
    availability['es>en'] = { ok: true, availability: 'available' }
    info = { ...info, models: [{ pair: esEn, bytes: 10 }] }
    const list = new PairList(deps, () => undefined)
    await list.refresh()
    expect(list.row(esEn)).toEqual({ kind: 'ready', localBytes: 10 })
    await list.remove(esEn)
    expect(deps.storage).toHaveBeenCalledWith({ action: 'remove', pair: esEn })
    expect(list.row(esEn)).toEqual({ kind: 'download', plan: host })
    await list.clear()
    expect(list.info).toMatchObject({ lines: 0, bytes: 0 })
  })
})
