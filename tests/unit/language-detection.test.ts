import { describe, expect, it, vi } from 'vitest'

import {
  declaredLanguage,
  type DetectFn,
  detectLanguage,
  MAX_LINES,
  MIN_LINES,
  SourceLanguage
} from '@/translate/language-detection'

const SPANISH = [
  'Uno: un pitido marca el inicio de cada línea.',
  'Dos: el número grande del video es el número de línea.',
  'Tres: este texto y el número cambian juntos.',
  'Cuatro: adelanta y retrocede para revisar la sincronía.',
  'Cinco: prueba la pantalla completa.'
]

/** Lines numbered from 1, long enough for the detector. */
const numbered = (count: number): string[] =>
  Array.from(
    { length: count },
    (_, index) => `Line number ${String(index + 1)} of the sample`
  )

const answer = (language: string, isReliable = true): ReturnType<DetectFn> =>
  Promise.resolve({
    isReliable,
    languages: [
      { language: 'gl', percentage: 10 },
      { language, percentage: 90 }
    ]
  })

const flush = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 0))

describe('declaredLanguage', () => {
  it('keeps real languages and drops tags that name none', () => {
    expect(declaredLanguage('es-419')).toBe('es')
    expect(declaredLanguage('EN_us')).toBe('en')
    expect(declaredLanguage(null)).toBeNull()
    expect(declaredLanguage('')).toBeNull()
    expect(declaredLanguage('und')).toBeNull()
    expect(declaredLanguage('zxx')).toBeNull()
    expect(declaredLanguage('mul')).toBeNull()
    expect(declaredLanguage('mis')).toBeNull()
    expect(declaredLanguage('<script>')).toBeNull()
  })
})

describe('detectLanguage', () => {
  it('asks the detector once the sample is long enough and takes the best language', async () => {
    const detect = vi.fn<DetectFn>(() => answer('es'))
    expect(await detectLanguage(SPANISH, detect)).toBe('es')
    expect(detect).toHaveBeenCalledWith(SPANISH.join('\n'))
  })

  it('never asks with too few lines or too little text', async () => {
    const detect = vi.fn<DetectFn>(() => answer('es'))
    expect(
      await detectLanguage(SPANISH.slice(0, MIN_LINES - 1), detect)
    ).toBeNull()
    expect(
      await detectLanguage(['Hi', 'Oh', 'Yes', 'No', 'Ok'], detect)
    ).toBeNull()
    expect(detect).not.toHaveBeenCalled()
  })

  it('reads at most the line limit', async () => {
    const detect = vi.fn<DetectFn>(() => answer('en'))
    await detectLanguage(numbered(MAX_LINES + 5), detect)
    expect(detect.mock.calls[0]?.[0].split('\n')).toHaveLength(MAX_LINES)
  })

  it('treats unsure, empty, unknown and failed answers as unknown', async () => {
    expect(await detectLanguage(SPANISH, () => answer('es', false))).toBeNull()
    expect(
      await detectLanguage(SPANISH, () =>
        Promise.resolve({ isReliable: true, languages: [] })
      )
    ).toBeNull()
    expect(await detectLanguage(SPANISH, () => answer('und'))).toBeNull()
    expect(
      await detectLanguage(SPANISH, () => Promise.reject(new Error('detector')))
    ).toBeNull()
  })
})

describe('SourceLanguage', () => {
  it('uses the declared language without asking the detector', () => {
    const detect = vi.fn<DetectFn>(() => answer('en'))
    const onChange = vi.fn()
    const language = new SourceLanguage(detect, onChange)
    const sample = vi.fn(() => SPANISH)
    language.update('es-MX', sample)
    language.update('es', sample)
    expect(language.language).toBe('es')
    expect(onChange).toHaveBeenCalledExactlyOnceWith('es')
    expect(sample).not.toHaveBeenCalled()
    expect(detect).not.toHaveBeenCalled()
  })

  it('detects an undeclared language once enough lines are loaded', async () => {
    const detect = vi.fn<DetectFn>(() => answer('es'))
    const onChange = vi.fn()
    const language = new SourceLanguage(detect, onChange)
    let lines = SPANISH.slice(0, 2)
    const sample = vi.fn((limit: number) => lines.slice(0, limit))

    language.update(null, sample)
    expect(sample).toHaveBeenCalledWith(MAX_LINES)
    expect(detect).not.toHaveBeenCalled()

    lines = SPANISH
    language.update('und', sample)
    // A second update while the detector runs does not ask again.
    language.update(null, sample)
    expect(detect).toHaveBeenCalledOnce()
    await flush()
    expect(language.language).toBe('es')
    expect(onChange).toHaveBeenCalledExactlyOnceWith('es')

    language.update(null, sample)
    expect(detect).toHaveBeenCalledOnce()
  })

  it('tries again with twice as many lines, then gives up at the limit', async () => {
    const detect = vi.fn<DetectFn>(() => answer('en', false))
    const onChange = vi.fn()
    const language = new SourceLanguage(detect, onChange)
    let lines = numbered(MIN_LINES)
    const sample = (limit: number) => lines.slice(0, limit)

    language.update(null, sample)
    await flush()
    expect(detect).toHaveBeenCalledTimes(1)

    lines = numbered(MIN_LINES * 2 - 1)
    language.update(null, sample)
    expect(detect).toHaveBeenCalledTimes(1)

    lines = numbered(MIN_LINES * 2)
    language.update(null, sample)
    await flush()
    expect(detect).toHaveBeenCalledTimes(2)

    expect(language.gaveUp).toBe(false)
    lines = numbered(MAX_LINES + 10)
    language.update(null, sample)
    await flush()
    expect(detect).toHaveBeenCalledTimes(3)
    // Giving up is reported, for the "language unknown" notice.
    expect(language.gaveUp).toBe(true)
    expect(onChange).toHaveBeenLastCalledWith(null)
    language.update(null, sample)
    await flush()
    expect(detect).toHaveBeenCalledTimes(3)
    expect(language.language).toBeNull()

    // Another track starts over.
    language.reset()
    expect(language.gaveUp).toBe(false)
    language.update(null, sample)
    expect(detect).toHaveBeenCalledTimes(4)
  })

  it('lets a declaration win over a running detection, and forgets it on reset', async () => {
    let finish: (language: string) => void = () => undefined
    const detect = vi.fn<DetectFn>(
      () =>
        new Promise((resolve) => {
          finish = (language) => {
            resolve({
              isReliable: true,
              languages: [{ language, percentage: 99 }]
            })
          }
        })
    )
    const onChange = vi.fn()
    const language = new SourceLanguage(detect, onChange)
    const sample = () => SPANISH

    language.update(null, sample)
    language.update('fr', sample)
    finish('es')
    await flush()
    expect(language.language).toBe('fr')

    // The page removes the declaration: detection takes over.
    language.update(null, sample)
    expect(language.language).toBeNull()
    finish('es')
    await flush()
    expect(language.language).toBe('es')

    language.update(null, sample)
    language.reset()
    expect(language.language).toBeNull()
    expect(onChange.mock.calls.map(([value]) => value as unknown)).toEqual([
      'fr',
      null,
      'es',
      null
    ])
  })

  it('drops a detection that ends after a reset', async () => {
    let finish: () => void = () => undefined
    const detect = vi.fn<DetectFn>(
      () =>
        new Promise((resolve) => {
          finish = () => {
            resolve({
              isReliable: true,
              languages: [{ language: 'es', percentage: 99 }]
            })
          }
        })
    )
    const language = new SourceLanguage(detect, vi.fn())
    language.update(null, () => SPANISH)
    language.reset()
    finish()
    await flush()
    expect(language.language).toBeNull()
  })
})
