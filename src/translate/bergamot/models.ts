import type { LanguagePair } from '../engine'
import { type GemmPrecision, gemmPrecision, type ModelFiles } from './runtime'

/** How a model file is compressed at its source. */
export type Compression = 'zstd' | 'gzip'

/** What a model file holds once decompressed: the same bytes whatever the source. */
export interface ModelContent {
  /** File name in Mozilla's registry (decides the precision of a model file). */
  name: string
  /** Size once decompressed, in bytes. */
  decompressedSize: number
  /** SHA-256 once decompressed, lowercase hex. */
  decompressedSha256: string
}

/** One compressed model file at its download address. */
export interface ModelFileEntry extends ModelContent {
  /** Address of the compressed file. */
  url: string
  compression: Compression
  /** Size of the compressed file, in bytes. */
  size: number
  /** SHA-256 of the compressed file, lowercase hex. */
  sha256: string
}

/** The files of one language pair. */
export interface PairModel {
  pair: LanguagePair
  /** Model version in Mozilla's registry. */
  version: string
  files: Readonly<Record<keyof ModelFiles, ModelFileEntry>>
}

/**
 * Attachment server of Mozilla's Remote Settings (ADR 0028), used by Firefox. It answers 406 to
 * browsers that say "Chrome" in their User-Agent.
 */
export const MOZILLA_CDN =
  'https://firefox-settings-attachments.cdn.mozilla.net/'

/**
 * Mozilla's model bucket (ADR 0039), used by Chromium browsers through a host permission: it
 * sends no CORS headers.
 */
export const MOZILLA_GCS =
  'https://storage.googleapis.com/moz-fx-translations-data--303e-prod-translations-data/'

/** The decompressed files of Mozilla's `base-memory` models v3.0, checked on 2026-12-04. */
const CONTENT = {
  enEsModel: {
    name: 'model.enes.intgemm.alphas.bin',
    decompressedSize: 31561787,
    decompressedSha256:
      '3b1c399511c01c84c36fae5c0524df44096288efdc8236e182b5c97d7ad2244c'
  },
  enEsLex: {
    name: 'lex.50.50.enes.s2t.bin',
    decompressedSize: 4198436,
    decompressedSha256:
      '7d51237c0a07027dcd61643cfbbb0f8c48597d19907ef53d2cae9d6bec2cf25c'
  },
  enEsVocab: {
    name: 'vocab.enes.spm',
    decompressedSize: 816054,
    decompressedSha256:
      '5ae254fa9b15aa182e70fd2a6186b1333c63a29a48043a9224c6aa4fcac058ad'
  },
  esEnModel: {
    name: 'model.esen.intgemm.alphas.bin',
    decompressedSize: 31561787,
    decompressedSha256:
      '4aed7734152ae0045d1a69ae49c86cfda18f53c61f90e95e1d1de1c7c7c3b033'
  },
  esEnLex: {
    name: 'lex.50.50.esen.s2t.bin',
    decompressedSize: 4636248,
    decompressedSha256:
      'e2610211d3b9577d012638fe7e7e74ed7b4b708ce96b9e792e67c282a6492daa'
  },
  esEnVocab: {
    name: 'vocab.esen.spm',
    decompressedSize: 816054,
    decompressedSha256:
      '5ae254fa9b15aa182e70fd2a6186b1333c63a29a48043a9224c6aa4fcac058ad'
  }
} as const satisfies Record<string, ModelContent>

/** A zstd file of the public collection `translations-models-v2`, by attachment id. */
const cdnFile = (
  content: ModelContent,
  id: string,
  size: number,
  sha256: string
): ModelFileEntry => ({
  ...content,
  url: `${MOZILLA_CDN}main-workspace/translations-models-v2/${id}.zst`,
  compression: 'zstd',
  size,
  sha256
})

/** A gzip file of Mozilla's bucket, by its path under `models/`. */
const gcsFile = (
  content: ModelContent,
  path: string,
  size: number,
  sha256: string
): ModelFileEntry => ({
  ...content,
  url: `${MOZILLA_GCS}models/${path}/${content.name}.gz`,
  compression: 'gzip',
  size,
  sha256
})

/**
 * Pinned Bergamot models from Mozilla's attachment CDN (ADR 0028), the source of the Firefox build.
 * Update by hand from the public collection `translations-models-v2` (`add-language-pair.md`).
 * Files with the same `sha256` (the shared vocabulary) are downloaded and stored once.
 */
export const CDN_MODELS: readonly PairModel[] = [
  {
    pair: { source: 'en', target: 'es' },
    version: '3.0',
    files: {
      model: cdnFile(
        CONTENT.enEsModel,
        '1d705201-9be0-40c4-a0b4-18d1e3973777',
        22085725,
        'ce7ba731d3352d7e595d96ed4fac513744568eaf9a271daf90b5fa8fa33b195d'
      ),
      lex: cdnFile(
        CONTENT.enEsLex,
        '51318160-1249-451f-80fb-12e61f8c1def',
        1687731,
        '0dd2945dc8a5bbccad6fb1e1dfce137d363de839f4492cab717f60f1f38c09e6'
      ),
      vocab: cdnFile(
        CONTENT.enEsVocab,
        'b2b5907b-8759-4cc8-a721-89c283e6e45b',
        348996,
        '76b9ef220b22cec379f097852ca6312cabf065d5ddfb05149d5af31aa050ec22'
      )
    }
  },
  {
    pair: { source: 'es', target: 'en' },
    version: '3.0',
    files: {
      model: cdnFile(
        CONTENT.esEnModel,
        'fccccf6a-6d29-407d-82a5-0cf73b23d892',
        22849210,
        '7d1a512f3d3c420a0d87e52dccf6c83bf7eba7f4c54608824d3f86b757993a3e'
      ),
      lex: cdnFile(
        CONTENT.esEnLex,
        '64f16997-3cf3-4cc8-a069-b143760b1173',
        1880457,
        '5c3aae52d8fddeb2e09098171cdecf059ea453474633edcebc77375b04cbcaee'
      ),
      vocab: cdnFile(
        CONTENT.esEnVocab,
        '2239f64b-dfc4-41c1-9e06-d532dce7b246',
        348996,
        '76b9ef220b22cec379f097852ca6312cabf065d5ddfb05149d5af31aa050ec22'
      )
    }
  }
]

/**
 * The same models from Mozilla's bucket (ADR 0039), the source of the Chromium build: gzip files
 * that decompress to the bytes of {@link CDN_MODELS}, checked on 2026-12-16. Update by hand from
 * the bucket's `db/models.json` (`add-language-pair.md`). Each direction has its own gzip copy of
 * the vocabulary.
 */
export const GCS_MODELS: readonly PairModel[] = [
  {
    pair: { source: 'en', target: 'es' },
    version: '3.0',
    files: {
      model: gcsFile(
        CONTENT.enEsModel,
        'en-es/retrain_hr_fix_names_CUAEXUHoQum_cFqh-ZAryw/exported',
        22698792,
        'fe4025fde24a4d5f80533cfb7acd53d0eb7f194dfc2d8f427f0d4563cfb6ac06'
      ),
      lex: gcsFile(
        CONTENT.enEsLex,
        'en-es/retrain_hr_fix_names_CUAEXUHoQum_cFqh-ZAryw/exported',
        2265250,
        '37a067966f28ff0ba430fddb7412bc5b07afa2cd2fd5a46d9ad74045a1a06380'
      ),
      vocab: gcsFile(
        CONTENT.enEsVocab,
        'en-es/retrain_hr_fix_names_CUAEXUHoQum_cFqh-ZAryw/exported',
        409312,
        'ae2760c04bc6eb5362b16e5c2f145c376bb04bac421c33ba3c0766805e6f03b3'
      )
    }
  },
  {
    pair: { source: 'es', target: 'en' },
    version: '3.0',
    files: {
      model: gcsFile(
        CONTENT.esEnModel,
        'es-en/retrain_hr_HbNjJ60BTwmVTbhfFxuduA/exported',
        23288494,
        '54247f1e057180bca1d404dfd5c12836f65bc96cef7af98e59e55acb8bd093b1'
      ),
      lex: gcsFile(
        CONTENT.esEnLex,
        'es-en/retrain_hr_HbNjJ60BTwmVTbhfFxuduA/exported',
        2543246,
        '3d7856bfa3b12804bdc80f12fd828fd9062c462113ab73fbf87c5c3b68420813'
      ),
      vocab: gcsFile(
        CONTENT.esEnVocab,
        'es-en/retrain_hr_HbNjJ60BTwmVTbhfFxuduA/exported',
        409312,
        '1658b529b8858cf2e1e8cef2c4e2d69654d77b5f714ac52205864b336dfeb3ee'
      )
    }
  }
]

/**
 * @param firefox - whether this is the Firefox build
 * @returns the pinned models of that build: Mozilla's CDN for Firefox, Mozilla's bucket for
 *   Chromium browsers (ADR 0039)
 */
export function modelsFor(firefox: boolean): readonly PairModel[] {
  return firefox ? CDN_MODELS : GCS_MODELS
}

/** Pinned models of this build. */
export const MODELS = modelsFor(import.meta.env.BROWSER === 'firefox')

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
