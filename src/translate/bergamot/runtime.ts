import type { LanguagePair } from '../engine'

/** An object that lives in the WASM heap and must be freed by hand. */
export interface WasmObject {
  delete: () => void
}

/** An Emscripten vector bound by the engine. */
export interface WasmVector<T> extends WasmObject {
  push_back: (value: T) => void
  size: () => number
  get: (index: number) => T
}

/** A block of WASM memory with the alignment the engine needs for a model file. */
export interface AlignedMemory extends WasmObject {
  getByteArrayView: () => Uint8Array
}

/** Options of one message; Dubwave translates plain text. */
export interface ResponseOptions {
  qualityScores: boolean
  alignment: boolean
  html: boolean
}

/** The engine's answer for one message. */
export interface TranslationResponse {
  getTranslatedText: () => string
}

/** The synchronous translation service of the engine. */
export interface BlockingService extends WasmObject {
  translate: (
    model: WasmObject,
    messages: WasmVector<string>,
    options: WasmVector<ResponseOptions>
  ) => WasmVector<TranslationResponse>
}

/** The parts of the Bergamot module (`loadBergamot`) that Dubwave uses. */
export interface BergamotModule {
  AlignedMemory: new (size: number, alignment: number) => AlignedMemory
  AlignedMemoryList: new () => WasmVector<AlignedMemory>
  TranslationModel: new (
    source: string,
    target: string,
    config: string,
    model: AlignedMemory,
    lex: AlignedMemory | null,
    vocabs: WasmVector<AlignedMemory>,
    quality: null
  ) => WasmObject
  BlockingService: new (options: { cacheSize: number }) => BlockingService
  VectorString: new () => WasmVector<string>
  VectorResponseOptions: new () => WasmVector<ResponseOptions>
}

/** Files of one language pair: the model, its shortlist and the shared vocabulary. */
export interface ModelFiles {
  model: ArrayBuffer
  lex: ArrayBuffer
  vocab: ArrayBuffer
}

/**
 * Matrix multiplication precision of a model: `int8shiftAlphaAll` for `*.intgemm.alphas.bin`
 * models, `int8shiftAll` for `*.intgemm8.bin` ones (as Firefox does).
 */
export type GemmPrecision = 'int8shiftAlphaAll' | 'int8shiftAll'

/** Byte alignment of each model file in the WASM heap (Firefox's values). */
export const FILE_ALIGNMENTS: Readonly<Record<keyof ModelFiles, number>> = {
  model: 256,
  lex: 64,
  vocab: 64
}

/**
 * Picks the precision from the model file name.
 * @param fileName - name of the model file in Mozilla's registry
 * @returns the precision the engine needs for it
 */
export function gemmPrecision(fileName: string): GemmPrecision {
  return fileName.endsWith('intgemm8.bin')
    ? 'int8shiftAll'
    : 'int8shiftAlphaAll'
}

/**
 * Builds the Marian configuration of a model. The engine needs this exact layout: each key on
 * its own indented line. Values follow Firefox's worker: greedy search, one thread, no quality
 * model.
 * @param precision - matrix multiplication precision of the model
 * @returns the configuration text
 */
export function modelConfig(precision: GemmPrecision): string {
  const options: Record<string, string> = {
    'beam-size': '1',
    normalize: '1.0',
    'word-penalty': '0',
    'max-length-break': '128',
    'mini-batch-words': '1024',
    workspace: '128',
    'max-length-factor': '2.0',
    'skip-cost': 'true',
    'cpu-threads': '0',
    quiet: 'true',
    'quiet-translation': 'true',
    'gemm-precision': precision,
    alignment: 'soft'
  }
  const indent = ' '.repeat(12)
  const lines = Object.entries(options).map(
    ([key, value]) => `${indent}${key}: ${value}\n`
  )
  return `\n${lines.join('')}${indent}`
}

/** A line split into leading space, content and trailing space (the engine trims them). */
interface Parts {
  before: string
  core: string
  after: string
}

const split = (text: string): Parts => {
  const core = text.trim()
  const before = text.slice(0, text.length - text.trimStart().length)
  return { before, core, after: text.slice(before.length + core.length) }
}

const keyOf = (pair: LanguagePair): string => `${pair.source}>${pair.target}`

/**
 * One Bergamot engine instance with at most one language pair loaded at a time, to keep memory
 * low. Runs inside the engine worker. Every method is synchronous and may throw.
 */
export class BergamotRuntime {
  private service: BlockingService | null = null
  private loaded: { key: string; model: WasmObject } | null = null

  /**
   * @param module - the initialized Bergamot module
   */
  constructor(private readonly module: BergamotModule) {}

  /**
   * Tells whether a pair is the one loaded.
   * @param pair - languages
   * @returns true when {@link translate} can run for it
   */
  has(pair: LanguagePair): boolean {
    return this.loaded?.key === keyOf(pair)
  }

  /**
   * Loads the model of a pair, replacing (and freeing) the one loaded before.
   * @param pair - languages
   * @param files - model, shortlist and vocabulary bytes
   * @param precision - matrix multiplication precision of the model
   */
  load(pair: LanguagePair, files: ModelFiles, precision: GemmPrecision): void {
    this.unload()
    const memory = (kind: keyof ModelFiles): AlignedMemory => {
      const bytes = new Uint8Array(files[kind])
      const aligned = new this.module.AlignedMemory(
        bytes.byteLength,
        FILE_ALIGNMENTS[kind]
      )
      aligned.getByteArrayView().set(bytes)
      return aligned
    }
    const vocabs = new this.module.AlignedMemoryList()
    vocabs.push_back(memory('vocab'))
    // The model takes ownership of the aligned memory blocks.
    const model = new this.module.TranslationModel(
      pair.source,
      pair.target,
      modelConfig(precision),
      memory('model'),
      memory('lex'),
      vocabs,
      null
    )
    this.loaded = { key: keyOf(pair), model }
  }

  /**
   * Translates lines with the loaded pair, keeping their order, their leading and trailing space,
   * and blank lines as they are.
   * @param pair - languages; must be the loaded pair
   * @param texts - lines (untrusted text)
   * @returns one translation per line
   */
  translate(pair: LanguagePair, texts: readonly string[]): string[] {
    const loaded = this.loaded
    if (loaded?.key !== keyOf(pair)) throw new Error('Language pair not loaded')
    // Blank lines are kept as they are: an empty message breaks the engine.
    const wanted = texts
      .map((text, index) => ({ index, ...split(text) }))
      .filter((line) => line.core.length > 0)
    const results = [...texts]
    if (wanted.length === 0) return results
    this.service ??= new this.module.BlockingService({ cacheSize: 0 })
    const messages = new this.module.VectorString()
    const options = new this.module.VectorResponseOptions()
    let responses: WasmVector<TranslationResponse> | null = null
    try {
      for (const line of wanted) {
        messages.push_back(line.core)
        options.push_back({
          qualityScores: false,
          alignment: false,
          html: false
        })
      }
      responses = this.service.translate(loaded.model, messages, options)
      if (responses.size() !== wanted.length)
        throw new Error('Engine returned a different number of lines')
      for (const [position, line] of wanted.entries()) {
        const text = responses.get(position).getTranslatedText()
        results[line.index] = `${line.before}${text}${line.after}`
      }
      return results
    } finally {
      messages.delete()
      options.delete()
      responses?.delete()
    }
  }

  /** Frees the loaded model, if any. */
  unload(): void {
    this.loaded?.model.delete()
    this.loaded = null
  }
}
