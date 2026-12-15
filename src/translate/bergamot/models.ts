import type { LanguagePair } from '../engine'
import { type GemmPrecision, gemmPrecision, type ModelFiles } from './runtime'

/** One model file of Mozilla's `translations-models-v2` collection, zstd compressed. */
export interface ModelFileEntry {
  /** File name in Mozilla's registry (decides the precision of a model file). */
  name: string
  /** Path on {@link MODEL_CDN}. */
  path: string
  /** Size of the compressed file, in bytes. */
  size: number
  /** SHA-256 of the compressed file, lowercase hex (the record's `attachment.hash`). */
  sha256: string
  /** Size once decompressed, in bytes. */
  decompressedSize: number
  /** SHA-256 once decompressed (the record's `decompressedHash`). */
  decompressedSha256: string
}

/** The files of one language pair. */
export interface PairModel {
  pair: LanguagePair
  /** Model version in Mozilla's registry. */
  version: string
  files: Readonly<Record<keyof ModelFiles, ModelFileEntry>>
}

/** Attachment server of Mozilla's Remote Settings (ADR 0028). */
export const MODEL_CDN = 'https://firefox-settings-attachments.cdn.mozilla.net/'

/**
 * Pinned Bergamot models (ADR 0028): Mozilla's `base-memory` models v3.0, checked on 2026-12-04.
 * Update by hand from the public collection `translations-models-v2` (`add-language-pair.md`).
 * Files with the same `sha256` (the shared vocabulary) are downloaded and stored once.
 */
export const MODELS: readonly PairModel[] = [
  {
    pair: { source: 'en', target: 'es' },
    version: '3.0',
    files: {
      model: {
        name: 'model.enes.intgemm.alphas.bin',
        path: 'main-workspace/translations-models-v2/1d705201-9be0-40c4-a0b4-18d1e3973777.zst',
        size: 22085725,
        sha256:
          'ce7ba731d3352d7e595d96ed4fac513744568eaf9a271daf90b5fa8fa33b195d',
        decompressedSize: 31561787,
        decompressedSha256:
          '3b1c399511c01c84c36fae5c0524df44096288efdc8236e182b5c97d7ad2244c'
      },
      lex: {
        name: 'lex.50.50.enes.s2t.bin',
        path: 'main-workspace/translations-models-v2/51318160-1249-451f-80fb-12e61f8c1def.zst',
        size: 1687731,
        sha256:
          '0dd2945dc8a5bbccad6fb1e1dfce137d363de839f4492cab717f60f1f38c09e6',
        decompressedSize: 4198436,
        decompressedSha256:
          '7d51237c0a07027dcd61643cfbbb0f8c48597d19907ef53d2cae9d6bec2cf25c'
      },
      vocab: {
        name: 'vocab.enes.spm',
        path: 'main-workspace/translations-models-v2/b2b5907b-8759-4cc8-a721-89c283e6e45b.zst',
        size: 348996,
        sha256:
          '76b9ef220b22cec379f097852ca6312cabf065d5ddfb05149d5af31aa050ec22',
        decompressedSize: 816054,
        decompressedSha256:
          '5ae254fa9b15aa182e70fd2a6186b1333c63a29a48043a9224c6aa4fcac058ad'
      }
    }
  },
  {
    pair: { source: 'es', target: 'en' },
    version: '3.0',
    files: {
      model: {
        name: 'model.esen.intgemm.alphas.bin',
        path: 'main-workspace/translations-models-v2/fccccf6a-6d29-407d-82a5-0cf73b23d892.zst',
        size: 22849210,
        sha256:
          '7d1a512f3d3c420a0d87e52dccf6c83bf7eba7f4c54608824d3f86b757993a3e',
        decompressedSize: 31561787,
        decompressedSha256:
          '4aed7734152ae0045d1a69ae49c86cfda18f53c61f90e95e1d1de1c7c7c3b033'
      },
      lex: {
        name: 'lex.50.50.esen.s2t.bin',
        path: 'main-workspace/translations-models-v2/64f16997-3cf3-4cc8-a069-b143760b1173.zst',
        size: 1880457,
        sha256:
          '5c3aae52d8fddeb2e09098171cdecf059ea453474633edcebc77375b04cbcaee',
        decompressedSize: 4636248,
        decompressedSha256:
          'e2610211d3b9577d012638fe7e7e74ed7b4b708ce96b9e792e67c282a6492daa'
      },
      vocab: {
        name: 'vocab.esen.spm',
        path: 'main-workspace/translations-models-v2/2239f64b-dfc4-41c1-9e06-d532dce7b246.zst',
        size: 348996,
        sha256:
          '76b9ef220b22cec379f097852ca6312cabf065d5ddfb05149d5af31aa050ec22',
        decompressedSize: 816054,
        decompressedSha256:
          '5ae254fa9b15aa182e70fd2a6186b1333c63a29a48043a9224c6aa4fcac058ad'
      }
    }
  }
]

/** Kinds of model files, in download order (largest first, so progress moves early). */
export const FILE_KINDS: readonly (keyof ModelFiles)[] = [
  'model',
  'lex',
  'vocab'
]

/**
 * Finds the pinned model of a pair.
 * @param pair - languages
 * @param models - pinned list (replaced in tests)
 * @returns the model, or undefined when the pair is not listed
 */
export function findModel(
  pair: LanguagePair,
  models: readonly PairModel[] = MODELS
): PairModel | undefined {
  return models.find(
    (model) =>
      model.pair.source === pair.source && model.pair.target === pair.target
  )
}

/**
 * @param model - a pinned model
 * @returns the compressed size of its distinct files (the shared vocabulary once)
 */
export function modelBytes(model: PairModel): number {
  const seen = new Map<string, number>()
  for (const kind of FILE_KINDS)
    seen.set(model.files[kind].sha256, model.files[kind].size)
  return [...seen.values()].reduce((sum, size) => sum + size, 0)
}

/**
 * @param model - a pinned model
 * @returns the precision its model file needs
 */
export function precisionOf(model: PairModel): GemmPrecision {
  return gemmPrecision(model.files.model.name)
}
