import { describe, expect, it, vi } from 'vitest'

import type { LanguagePair } from '@/translate/engine'
import {
  BATCH_LINES,
  Lookahead,
  MAX_RETRY_MS,
  RETRY_MS,
  type Timers,
  type TranslateFn
} from '@/translate/lookahead'
import { MAX_TEXT, type TranslateResponse } from '@/translate/messages'

const enEs: LanguagePair = { source: 'en', target: 'es' }
const esEn: LanguagePair = { source: 'es', target: 'en' }

/** A host whose answers the test releases one batch at a time. */
const fakeHost = () => {
  const calls: {
    pair: LanguagePair
    texts: string[]
    reply: (answer?: TranslateResponse) => void
  }[] = []
  const translate = vi.fn<TranslateFn>(
    (pair, texts) =>
      new Promise((resolve) => {
        calls.push({
          pair,
          texts: [...texts],
          reply: (answer) => {
            resolve(
              answer ?? {
                ok: true,
                engine: 'fake',
                texts: texts.map((text) => `[${pair.target}] ${text}`)
              }
            )
          }
        })
      })
  )
  return { calls, translate }
}

/** Timers the test fires by hand. */
const fakeTimers = () => {
  const pending = new Map<number, { callback: () => void; ms: number }>()
  let next = 0
  const timers: Timers = {
    set: (callback, ms) => {
      next++
      pending.set(next, { callback, ms })
      return next
    },
    clear: (handle) => {
      pending.delete(handle as number)
    }
  }
  const fire = () => {
    const [entry] = pending
    if (!entry) throw new Error('no timer')
    pending.delete(entry[0])
    entry[1].callback()
  }
  return { timers, pending, fire }
}

const flush = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 0))

const lines = (count: number, from = 1): string[] =>
  Array.from({ length: count }, (_, index) => `line ${String(from + index)}`)

describe('Lookahead', () => {
  it('translates wanted texts in small batches, one batch at a time, nearest first', async () => {
    const { calls, translate } = fakeHost()
    const onTranslated = vi.fn()
    const lookahead = new Lookahead(translate, onTranslated)
    expect(lookahead.state).toBe('idle')
    lookahead.want(lines(3))
    expect(translate).not.toHaveBeenCalled()

    lookahead.setPair(enEs)
    lookahead.want(['two\nlines', '', 'two\nlines', ...lines(BATCH_LINES)])
    expect(lookahead.state).toBe('translating')
    expect(calls).toHaveLength(1)
    // A cue's lines go to the engine as one line.
    expect(calls[0]?.texts).toEqual(['two lines', ...lines(BATCH_LINES - 1)])
    expect(lookahead.get('two\nlines')).toBeUndefined()

    calls[0]?.reply()
    await flush()
    expect(onTranslated).toHaveBeenCalledOnce()
    expect(lookahead.get('two\nlines')).toBe('[es] two lines')
    expect(lookahead.get('line 1')).toBe('[es] line 1')
    expect(calls).toHaveLength(2)
    expect(calls[1]?.texts).toEqual([`line ${String(BATCH_LINES)}`])

    calls[1]?.reply()
    await flush()
    expect(lookahead.state).toBe('idle')
    // Translated texts are never sent again.
    lookahead.want(lines(2))
    expect(calls).toHaveLength(2)
  })

  it('puts a new position first after a seek, without sending a line twice', async () => {
    const { calls, translate } = fakeHost()
    const lookahead = new Lookahead(translate, vi.fn())
    lookahead.setPair(enEs)
    lookahead.want(lines(BATCH_LINES * 2))
    lookahead.want([...lines(2, 100), 'line 1'])
    calls[0]?.reply()
    await flush()
    // Line 1 was already on its way; the queue now holds only the new position.
    expect(calls[1]?.texts).toEqual(['line 100', 'line 101'])
  })

  it('stops sending when nothing is wanted', async () => {
    const { calls, translate } = fakeHost()
    const lookahead = new Lookahead(translate, vi.fn())
    lookahead.setPair(enEs)
    lookahead.want(lines(BATCH_LINES * 2))
    lookahead.want([])
    calls[0]?.reply()
    await flush()
    expect(calls).toHaveLength(1)
  })

  it('forgets translations when the pair changes and drops late answers', async () => {
    const { calls, translate } = fakeHost()
    const onTranslated = vi.fn()
    const lookahead = new Lookahead(translate, onTranslated)
    lookahead.setPair(enEs)
    lookahead.want(['hello'])
    calls[0]?.reply()
    await flush()
    lookahead.setPair(enEs)
    expect(lookahead.get('hello')).toBe('[es] hello')

    lookahead.want(['bye'])
    lookahead.setPair(esEn)
    expect(lookahead.get('hello')).toBeUndefined()
    calls[1]?.reply()
    await flush()
    expect(lookahead.get('bye')).toBeUndefined()
    expect(onTranslated).toHaveBeenCalledOnce()

    lookahead.want(['hola'])
    expect(calls[2]?.pair).toEqual(esEn)
    lookahead.setPair(null)
    expect(lookahead.state).toBe('idle')
    lookahead.want(['más'])
    expect(calls).toHaveLength(3)
  })

  it('waits for a download when the pair is unavailable, then resumes', async () => {
    const { calls, translate } = fakeHost()
    const lookahead = new Lookahead(translate, vi.fn())
    lookahead.setPair(esEn)
    lookahead.want(['hola', 'adiós'])
    calls[0]?.reply({ ok: false, error: 'unavailable' })
    await flush()
    expect(lookahead.state).toBe('unavailable')
    lookahead.want(['hola', 'adiós', 'gracias'])
    expect(calls).toHaveLength(1)

    lookahead.resume()
    expect(calls[1]?.texts).toEqual(['hola', 'adiós', 'gracias'])
    calls[1]?.reply()
    await flush()
    expect(lookahead.get('gracias')).toBe('[en] gracias')
  })

  it('retries a failed batch later, waiting longer each time, and resets after success', async () => {
    const { calls, translate } = fakeHost()
    const { timers, pending, fire } = fakeTimers()
    const onTranslated = vi.fn()
    const lookahead = new Lookahead(translate, onTranslated, timers)
    lookahead.setPair(enEs)
    lookahead.want(['hello', 'world'])
    const waits: number[] = []
    for (let attempt = 0; attempt < 6; attempt++) {
      calls.at(-1)?.reply({ ok: false, error: 'failed' })
      await flush()
      expect(lookahead.state).toBe('retrying')
      // Each failure is counted and reported, for the "Translation paused" notice.
      expect(lookahead.failures).toBe(attempt + 1)
      expect(onTranslated).toHaveBeenCalledTimes(attempt + 1)
      waits.push([...pending.values()][0]?.ms ?? 0)
      // Nothing is sent while waiting.
      lookahead.want(['hello', 'world', 'again'])
      expect(calls).toHaveLength(attempt + 1)
      fire()
    }
    expect(waits).toEqual([
      RETRY_MS,
      RETRY_MS * 2,
      RETRY_MS * 4,
      RETRY_MS * 8,
      MAX_RETRY_MS,
      MAX_RETRY_MS
    ])
    expect(calls.at(-1)?.texts).toEqual(['hello', 'world', 'again'])
    calls.at(-1)?.reply()
    await flush()
    expect(lookahead.get('again')).toBe('[es] again')
    expect(lookahead.failures).toBe(0)

    lookahead.want(['next'])
    calls.at(-1)?.reply({ ok: false, error: 'failed' })
    await flush()
    expect([...pending.values()][0]?.ms).toBe(RETRY_MS)

    // A new pair or a resume cancels the wait.
    lookahead.resume()
    expect(pending.size).toBe(0)
    expect(calls.at(-1)?.texts).toEqual(['next'])
    lookahead.setPair(esEn)
    expect(lookahead.failures).toBe(0)
  })

  it('keeps refused and overlong lines in the original language', async () => {
    const { calls, translate } = fakeHost()
    const lookahead = new Lookahead(translate, vi.fn())
    lookahead.setPair(enEs)
    const long = 'x'.repeat(MAX_TEXT + 1)
    lookahead.want([long, 'odd'])
    expect(calls[0]?.texts).toEqual(['odd'])
    calls[0]?.reply({ ok: false, error: 'invalid' })
    await flush()
    lookahead.want([long, 'odd', 'fine'])
    expect(calls[1]?.texts).toEqual(['fine'])
    expect(lookahead.get('odd')).toBeUndefined()
  })

  it('falls back to the original when an answer is short of a line', async () => {
    const { calls, translate } = fakeHost()
    const lookahead = new Lookahead(translate, vi.fn())
    lookahead.setPair(enEs)
    lookahead.want(['a', 'b'])
    calls[0]?.reply({ ok: true, engine: 'fake', texts: ['A'] })
    await flush()
    expect(lookahead.get('a')).toBe('A')
    expect(lookahead.get('b')).toBe('b')
  })

  it('uses real timers by default', async () => {
    vi.useFakeTimers()
    try {
      const { calls, translate } = fakeHost()
      const lookahead = new Lookahead(translate, vi.fn())
      lookahead.setPair(enEs)
      lookahead.want(['hello'])
      calls[0]?.reply({ ok: false, error: 'failed' })
      await vi.advanceTimersByTimeAsync(0)
      expect(lookahead.state).toBe('retrying')
      await vi.advanceTimersByTimeAsync(RETRY_MS)
      expect(calls).toHaveLength(2)
      calls[1]?.reply({ ok: false, error: 'failed' })
      await vi.advanceTimersByTimeAsync(0)
      lookahead.setPair(esEn)
      await vi.advanceTimersByTimeAsync(RETRY_MS * 2)
      expect(calls).toHaveLength(2)
    } finally {
      vi.useRealTimers()
    }
  })
})
