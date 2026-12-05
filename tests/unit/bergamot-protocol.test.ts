import { describe, expect, it } from 'vitest'

import {
  MAX_MODEL_FILE,
  parseWorkerRequest,
  parseWorkerResponse
} from '@/translate/bergamot/protocol'
import { MAX_BATCH, MAX_TEXT } from '@/translate/messages'

import { fakeFiles } from './support/bergamot'

const pair = { source: 'en', target: 'es' }

describe('parseWorkerRequest', () => {
  it('accepts the three requests', () => {
    expect(parseWorkerRequest({ id: 0, kind: 'init' })).toEqual({
      id: 0,
      kind: 'init'
    })
    const files = fakeFiles()
    expect(
      parseWorkerRequest({
        id: 1,
        kind: 'load',
        pair,
        precision: 'int8shiftAll',
        files
      })
    ).toEqual({ id: 1, kind: 'load', pair, precision: 'int8shiftAll', files })
    const texts = ['Hello']
    const request = parseWorkerRequest({
      id: 2,
      kind: 'translate',
      pair,
      texts
    })
    expect(request).toEqual({ id: 2, kind: 'translate', pair, texts })
    // The lines are copied, not shared.
    expect(request && 'texts' in request && request.texts).not.toBe(texts)
  })

  it.each([
    ['not an object', 'init'],
    ['no id', { kind: 'init' }],
    ['negative id', { id: -1, kind: 'init' }],
    ['fractional id', { id: 1.5, kind: 'init' }],
    ['unknown kind', { id: 1, kind: 'reset' }],
    ['extra key on init', { id: 1, kind: 'init', more: true }],
    [
      'extra key on load',
      {
        id: 1,
        kind: 'load',
        pair,
        precision: 'int8shiftAll',
        files: fakeFiles(),
        x: 1
      }
    ],
    [
      'bad pair on load',
      {
        id: 1,
        kind: 'load',
        pair: { source: 'EN' },
        precision: 'int8shiftAll',
        files: fakeFiles()
      }
    ],
    [
      'bad precision',
      { id: 1, kind: 'load', pair, precision: 'fp32', files: fakeFiles() }
    ],
    [
      'files not an object',
      { id: 1, kind: 'load', pair, precision: 'int8shiftAll', files: [] }
    ],
    [
      'extra file',
      {
        id: 1,
        kind: 'load',
        pair,
        precision: 'int8shiftAll',
        files: { ...fakeFiles(), quality: new ArrayBuffer(1) }
      }
    ],
    [
      'empty file',
      {
        id: 1,
        kind: 'load',
        pair,
        precision: 'int8shiftAll',
        files: { ...fakeFiles(), lex: new ArrayBuffer(0) }
      }
    ],
    [
      'file not a buffer',
      {
        id: 1,
        kind: 'load',
        pair,
        precision: 'int8shiftAll',
        files: { ...fakeFiles(), vocab: 'abc' }
      }
    ],
    [
      'extra key on translate',
      { id: 1, kind: 'translate', pair, texts: ['a'], x: 1 }
    ],
    [
      'bad pair on translate',
      { id: 1, kind: 'translate', pair: null, texts: ['a'] }
    ],
    ['texts not an array', { id: 1, kind: 'translate', pair, texts: 'a' }],
    ['no texts', { id: 1, kind: 'translate', pair, texts: [] }],
    [
      'too many texts',
      {
        id: 1,
        kind: 'translate',
        pair,
        texts: Array<string>(MAX_BATCH + 1).fill('a')
      }
    ],
    [
      'line too long',
      { id: 1, kind: 'translate', pair, texts: ['a'.repeat(MAX_TEXT + 1)] }
    ],
    ['line not a string', { id: 1, kind: 'translate', pair, texts: [1] }]
  ])('rejects %s', (_name, raw) => {
    expect(parseWorkerRequest(raw)).toBeNull()
  })

  it('rejects a model file larger than the limit', () => {
    const large = { byteLength: MAX_MODEL_FILE + 1 }
    Object.setPrototypeOf(large, ArrayBuffer.prototype)
    expect(
      parseWorkerRequest({
        id: 1,
        kind: 'load',
        pair,
        precision: 'int8shiftAll',
        files: { ...fakeFiles(), model: large }
      })
    ).toBeNull()
  })
})

describe('parseWorkerResponse', () => {
  it('accepts answers with and without lines, and errors', () => {
    expect(parseWorkerResponse({ id: 3, ok: true })).toEqual({
      id: 3,
      ok: true
    })
    expect(parseWorkerResponse({ id: 3, ok: true, texts: ['Hola'] })).toEqual({
      id: 3,
      ok: true,
      texts: ['Hola']
    })
    for (const error of ['invalid', 'not-loaded', 'failed'])
      expect(parseWorkerResponse({ id: 4, ok: false, error })).toEqual({
        id: 4,
        ok: false,
        error
      })
  })

  it.each([
    ['not an object', null],
    ['no id', { ok: true }],
    ['unknown error', { id: 1, ok: false, error: 'boom' }],
    ['extra key on error', { id: 1, ok: false, error: 'failed', texts: [] }],
    ['ok missing', { id: 1 }],
    ['extra key on success', { id: 1, ok: true, engine: 'x' }],
    ['texts not an array', { id: 1, ok: true, texts: 'Hola' }],
    ['line not a string', { id: 1, ok: true, texts: [1] }]
  ])('rejects %s', (_name, raw) => {
    expect(parseWorkerResponse(raw)).toBeNull()
  })
})
