/** A file of the Bergamot engine shipped inside the extension (ADR 0028). */
export interface EngineFile {
  /** Path inside the extension package. */
  path: string
  /** SHA-256 of the file as published by Mozilla, lowercase hex. */
  sha256: string
}

/**
 * Bergamot engine build shipped byte for byte in `public/bergamot/` (ADR 0028): the Emscripten
 * glue of `mozilla/translations` v0.6.0 (revision eea6e5a8) as vendored by Firefox, and the
 * matching WASM, record `bergamot-translator` 4.0 of Mozilla's `translations-wasm-v2` collection
 * (decompressed; the hash is the record's `decompressedHash`). MPL-2.0, see
 * `public/licenses/bergamot-translator-MPL-2.0.txt`. A unit test checks the shipped files
 * against these hashes.
 */
export const ENGINE_FILES = {
  glue: {
    path: '/bergamot/bergamot-translator.js',
    sha256: 'faff1ef6285b0d26f01787776fd49299dfb756ecb9688aa990c250e66797b47d'
  },
  wasm: {
    path: '/bergamot/bergamot-translator.wasm',
    sha256: 'f38ef807636a7c994afedaab7ff8ffe0d590d21897f05139f747b80fd7bbe926'
  }
} as const satisfies Record<string, EngineFile>

/** Worker script that runs the engine (`src/entrypoints/bergamot-worker.ts`). */
export const WORKER_PATH = '/bergamot-worker.js'
