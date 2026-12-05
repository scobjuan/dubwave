import { ENGINE_FILES } from './engine-files'
import type { BergamotModule } from './runtime'

/** Options of the Emscripten module factory `loadBergamot` (the subset Dubwave passes). */
export interface BergamotOptions {
  INITIAL_MEMORY: number
  wasmBinary: ArrayBuffer
  print: (text: string) => void
  printErr: (text: string) => void
  onAbort: () => void
  onRuntimeInitialized: () => void
}

/** The global the engine glue defines once imported. */
export type LoadBergamot = (options: BergamotOptions) => BergamotModule

/** What starting the engine needs from the worker's global scope (replaced in tests). */
export interface EngineScope {
  importScripts: (...urls: string[]) => void
  fetch: (url: string) => Promise<Pick<Response, 'ok' | 'arrayBuffer'>>
  loadBergamot?: LoadBergamot
}

/** Initial WASM memory, as Firefox: start at 40 MiB and let it grow. */
export const INITIAL_MEMORY = 40 * 1024 * 1024

/**
 * Starts the Bergamot engine inside a worker: imports the shipped glue, reads the shipped WASM
 * and waits for the runtime. Engine output is dropped (it could echo subtitle text, RULES.md
 * section 6).
 * @param scope - the worker's global scope
 * @returns the initialized module; rejects when the engine cannot start
 */
export async function startEngine(scope: EngineScope): Promise<BergamotModule> {
  scope.importScripts(ENGINE_FILES.glue.path)
  const load = scope.loadBergamot
  if (typeof load !== 'function') throw new Error('Engine glue did not load')
  const response = await scope.fetch(ENGINE_FILES.wasm.path)
  if (!response.ok) throw new Error('Engine binary did not load')
  const wasmBinary = await response.arrayBuffer()
  return new Promise((resolve, reject) => {
    const silent = (): void => undefined
    const module = load({
      INITIAL_MEMORY,
      wasmBinary,
      print: silent,
      printErr: silent,
      onAbort: () => {
        reject(new Error('Engine aborted'))
      },
      onRuntimeInitialized: () => {
        // The factory returns after this callback in some builds: wait one microtask.
        queueMicrotask(() => {
          resolve(module)
        })
      }
    })
  })
}
