import type {
  AlignedMemory,
  BergamotModule,
  BlockingService,
  ResponseOptions,
  TranslationResponse,
  WasmObject,
  WasmVector
} from '@/translate/bergamot/runtime'

/** Everything the fake module saw, for assertions. */
export interface FakeBergamotLog {
  /** Aligned blocks: size, alignment and the bytes copied into them. */
  memory: { size: number; alignment: number; view: Uint8Array }[]
  /** Constructed models with their arguments; `deleted` turns true when freed. */
  models: {
    source: string
    target: string
    config: string
    lex: AlignedMemory | null
    vocabs: number
    deleted: boolean
  }[]
  /** Batches given to the service. */
  batches: string[][]
  /** Wasm objects freed with `delete()` (vectors and responses). */
  freed: number
}

class FakeVector<T> implements WasmVector<T> {
  readonly items: T[] = []
  constructor(private readonly log: FakeBergamotLog) {}
  push_back(value: T): void {
    this.items.push(value)
  }
  size(): number {
    return this.items.length
  }
  get(index: number): T {
    const item = this.items[index]
    if (item === undefined) throw new Error('out of range')
    return item
  }
  delete(): void {
    this.log.freed++
  }
}

/**
 * A fake Bergamot module: models "translate" each line as `<target>(line)`.
 * @param options - `drop` makes the service return one response less than asked
 * @returns the module and the log of what it saw
 */
export function fakeBergamot(options: { drop?: boolean } = {}): {
  module: BergamotModule
  log: FakeBergamotLog
} {
  const log: FakeBergamotLog = { memory: [], models: [], batches: [], freed: 0 }

  class Memory implements AlignedMemory {
    private readonly view: Uint8Array
    constructor(size: number, alignment: number) {
      this.view = new Uint8Array(size)
      log.memory.push({ size, alignment, view: this.view })
    }
    getByteArrayView(): Uint8Array {
      return this.view
    }
    delete(): void {
      log.freed++
    }
  }

  class Model implements WasmObject {
    readonly entry: FakeBergamotLog['models'][number]
    constructor(
      source: string,
      target: string,
      config: string,
      _model: AlignedMemory,
      lex: AlignedMemory | null,
      vocabs: WasmVector<AlignedMemory>
    ) {
      this.entry = {
        source,
        target,
        config,
        lex,
        vocabs: vocabs.size(),
        deleted: false
      }
      log.models.push(this.entry)
    }
    delete(): void {
      this.entry.deleted = true
    }
  }

  class Service implements BlockingService {
    translate(
      model: WasmObject,
      messages: WasmVector<string>
    ): WasmVector<TranslationResponse> {
      if (!(model instanceof Model)) throw new Error('not a model')
      const { target } = model.entry
      const lines: string[] = []
      for (let index = 0; index < messages.size(); index++)
        lines.push(messages.get(index))
      log.batches.push(lines)
      const responses = new FakeVector<TranslationResponse>(log)
      const kept = options.drop ? lines.slice(1) : lines
      for (const line of kept)
        responses.push_back({ getTranslatedText: () => `${target}(${line})` })
      return responses
    }
    delete(): void {
      log.freed++
    }
  }

  const module: BergamotModule = {
    AlignedMemory: Memory,
    AlignedMemoryList: class extends FakeVector<AlignedMemory> {
      constructor() {
        super(log)
      }
    },
    TranslationModel: Model,
    BlockingService: Service,
    VectorString: class extends FakeVector<string> {
      constructor() {
        super(log)
      }
    },
    VectorResponseOptions: class extends FakeVector<ResponseOptions> {
      constructor() {
        super(log)
      }
    }
  }
  return { module, log }
}

/**
 * Model files with distinct small contents.
 * @returns fresh buffers
 */
export const fakeFiles = (): {
  model: ArrayBuffer
  lex: ArrayBuffer
  vocab: ArrayBuffer
} => ({
  model: new Uint8Array([1, 2, 3, 4]).buffer,
  lex: new Uint8Array([5, 6]).buffer,
  vocab: new Uint8Array([7]).buffer
})
