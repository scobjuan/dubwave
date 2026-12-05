import { describe, expect, it } from 'vitest'

import {
  BergamotRuntime,
  FILE_ALIGNMENTS,
  gemmPrecision,
  modelConfig
} from '@/translate/bergamot/runtime'

import { fakeBergamot, fakeFiles } from './support/bergamot'

const enEs = { source: 'en', target: 'es' }
const esEn = { source: 'es', target: 'en' }

describe('gemmPrecision', () => {
  it('follows the model file name like Firefox', () => {
    expect(gemmPrecision('model.enes.intgemm.alphas.bin')).toBe(
      'int8shiftAlphaAll'
    )
    expect(gemmPrecision('model.enfr.intgemm8.bin')).toBe('int8shiftAll')
  })
})

describe('modelConfig', () => {
  it('puts each option on its own indented line', () => {
    const config = modelConfig('int8shiftAll')
    const indent = ' '.repeat(12)
    expect(config.startsWith(`\n${indent}beam-size: 1\n`)).toBe(true)
    expect(config).toContain(`${indent}gemm-precision: int8shiftAll\n`)
    expect(config).toContain(`${indent}cpu-threads: 0\n`)
    expect(config).toContain(`${indent}skip-cost: true\n`)
    expect(config.endsWith(`\n${indent}`)).toBe(true)
  })
})

describe('BergamotRuntime', () => {
  it('copies each file into memory with its alignment', () => {
    const { module, log } = fakeBergamot()
    const runtime = new BergamotRuntime(module)
    runtime.load(enEs, fakeFiles(), 'int8shiftAlphaAll')
    expect(log.memory.map(({ size, alignment }) => [size, alignment])).toEqual([
      [1, FILE_ALIGNMENTS.vocab],
      [4, FILE_ALIGNMENTS.model],
      [2, FILE_ALIGNMENTS.lex]
    ])
    expect([...(log.memory[1]?.view ?? [])]).toEqual([1, 2, 3, 4])
    expect(log.models).toHaveLength(1)
    expect(log.models[0]).toMatchObject({
      source: 'en',
      target: 'es',
      vocabs: 1,
      deleted: false
    })
    expect(log.models[0]?.config).toContain('int8shiftAlphaAll')
    expect(log.models[0]?.lex).not.toBeNull()
    expect(runtime.has(enEs)).toBe(true)
    expect(runtime.has(esEn)).toBe(false)
  })

  it('keeps one pair loaded and frees the previous one', () => {
    const { module, log } = fakeBergamot()
    const runtime = new BergamotRuntime(module)
    runtime.load(enEs, fakeFiles(), 'int8shiftAlphaAll')
    runtime.load(esEn, fakeFiles(), 'int8shiftAlphaAll')
    expect(log.models.map((model) => model.deleted)).toEqual([true, false])
    expect(runtime.has(enEs)).toBe(false)
    expect(runtime.has(esEn)).toBe(true)
    runtime.unload()
    expect(log.models[1]?.deleted).toBe(true)
    expect(runtime.has(esEn)).toBe(false)
    runtime.unload()
  })

  it('translates in one batch, keeping order, edges and blank lines', () => {
    const { module, log } = fakeBergamot()
    const runtime = new BergamotRuntime(module)
    runtime.load(enEs, fakeFiles(), 'int8shiftAlphaAll')
    const texts = ['Hello', '', '  Bye now \n', '   ', 'Again']
    expect(runtime.translate(enEs, texts)).toEqual([
      'es(Hello)',
      '',
      '  es(Bye now) \n',
      '   ',
      'es(Again)'
    ])
    expect(log.batches).toEqual([['Hello', 'Bye now', 'Again']])
    // Messages, options and responses are freed.
    expect(log.freed).toBe(3)
  })

  it('does not call the engine when every line is blank', () => {
    const { module, log } = fakeBergamot()
    const runtime = new BergamotRuntime(module)
    runtime.load(enEs, fakeFiles(), 'int8shiftAlphaAll')
    expect(runtime.translate(enEs, ['', ' '])).toEqual(['', ' '])
    expect(log.batches).toEqual([])
  })

  it('refuses a pair that is not loaded', () => {
    const { module } = fakeBergamot()
    const runtime = new BergamotRuntime(module)
    expect(() => runtime.translate(enEs, ['Hello'])).toThrow('not loaded')
    runtime.load(enEs, fakeFiles(), 'int8shiftAlphaAll')
    expect(() => runtime.translate(esEn, ['Hola'])).toThrow('not loaded')
  })

  it('fails when the engine answers a different number of lines, still freeing memory', () => {
    const { module, log } = fakeBergamot({ drop: true })
    const runtime = new BergamotRuntime(module)
    runtime.load(enEs, fakeFiles(), 'int8shiftAlphaAll')
    expect(() => runtime.translate(enEs, ['One', 'Two'])).toThrow(
      'different number'
    )
    expect(log.freed).toBe(3)
  })
})
