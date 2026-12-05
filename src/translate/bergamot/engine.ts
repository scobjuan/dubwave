import type { Availability, LanguagePair, TranslationEngine } from '../engine'
import type { WorkerResponse } from './protocol'
import type { GemmPrecision, ModelFiles } from './runtime'
import type { OutgoingRequest } from './worker-client'

/** Where the engine finds model files (the model manager, ADR 0028). */
export interface ModelSource {
  /**
   * @param pair - languages
   * @returns true when the pinned model list has the pair
   */
  supports: (pair: LanguagePair) => boolean
  /**
   * @param pair - languages
   * @returns true when the pair's files are downloaded and verified
   */
  isStored: (pair: LanguagePair) => Promise<boolean>
  /**
   * @param pair - languages
   * @returns the stored files (fresh buffers: they are moved to the worker) and their precision
   */
  read: (
    pair: LanguagePair
  ) => Promise<{ files: ModelFiles; precision: GemmPrecision }>
}

/** The part of {@link EngineWorkerClient} the engine uses. */
export interface EngineChannel {
  request: (
    request: OutgoingRequest,
    transfer?: Transferable[]
  ) => Promise<WorkerResponse>
}

const keyOf = (pair: LanguagePair): string => `${pair.source}>${pair.target}`

/**
 * Engine backed by Bergamot running in a worker of the translation host (ADR 0004, ADR 0028).
 * It never downloads: a pair is `downloadable` until the model manager has stored its files.
 * Batches run one at a time; the worker keeps one pair loaded and is reloaded on a pair change.
 */
export class BergamotEngine implements TranslationEngine {
  readonly id = 'bergamot'
  private loaded: string | null = null
  private queue: Promise<unknown> = Promise.resolve()

  /**
   * @param models - stored model files
   * @param worker - channel to the engine worker
   */
  constructor(
    private readonly models: ModelSource,
    private readonly worker: EngineChannel
  ) {}

  /**
   * @param pair - languages
   * @returns `available` when stored, `downloadable` when listed, else `unavailable`
   */
  async availability(pair: LanguagePair): Promise<Availability> {
    if (!this.models.supports(pair)) return 'unavailable'
    try {
      return (await this.models.isStored(pair)) ? 'available' : 'downloadable'
    } catch {
      return 'unavailable'
    }
  }

  /**
   * Translates a batch, loading the pair into the worker first when needed.
   * @param pair - languages
   * @param texts - lines
   * @returns one translation per line
   */
  translate(pair: LanguagePair, texts: readonly string[]): Promise<string[]> {
    const next = this.queue.then(() => this.run(pair, texts))
    // A failed batch must not block the ones after it.
    this.queue = next.catch(() => undefined)
    return next
  }

  private async run(
    pair: LanguagePair,
    texts: readonly string[]
  ): Promise<string[]> {
    // Second attempt only after a restarted worker lost the loaded pair.
    for (let attempt = 0; attempt < 2; attempt++) {
      if (this.loaded !== keyOf(pair)) await this.load(pair)
      const answer = await this.worker.request({
        kind: 'translate',
        pair,
        texts: [...texts]
      })
      if (answer.ok) {
        if (answer.texts?.length !== texts.length)
          throw new Error('Engine returned a different number of lines')
        return answer.texts
      }
      if (answer.error !== 'not-loaded') throw new Error('Translation failed')
      this.loaded = null
    }
    throw new Error('Engine lost the language pair')
  }

  private async load(pair: LanguagePair): Promise<void> {
    this.loaded = null
    const { files, precision } = await this.models.read(pair)
    const buffers = new Set([files.model, files.lex, files.vocab])
    const answer = await this.worker.request(
      { kind: 'load', pair, precision, files },
      [...buffers]
    )
    if (!answer.ok) throw new Error('Model did not load')
    this.loaded = keyOf(pair)
  }
}
