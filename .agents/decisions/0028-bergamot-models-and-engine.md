---
id: 0028
title: Bergamot model source, license, size and engine build
status: superseded-by 0039 (only the model source of Chromium builds)
date: 2026-12-03
---

# 0028. Bergamot model source, license, size and engine build

## Context

ADR 0004 asked a spike to confirm the Bergamot model source, size and license. Findings on
2026-12-03, from Mozilla's public Remote Settings server
(`firefox.settings.services.mozilla.com`, bucket `main`) and its attachment CDN
(`firefox-settings-attachments.cdn.mozilla.net`):

- Firefox's own translation models are listed in the public collections `translations-models`
  (uncompressed) and `translations-models-v2` (zstd). Each record has the language pair, file
  type (`model`, `lex`, `vocab`), version, size and the SHA-256 of the attachment (`hash`), plus
  `decompressedHash` in v2. Old versions stay listed.
- English to Spanish, v3.0 (`base-memory`): 24.1 MB compressed, 36.6 MB decompressed. Spanish
  to English: 25.1 MB compressed. The decompressed v3.0 files are byte-identical to the
  uncompressed collection's en-es v2.1 and es-en v2.0. Downloaded files matched their hashes.
- Neither Chromium 157 nor Firefox 159 has `DecompressionStream('zstd')`.
- License: MPL-2.0 for the models (`mozilla/firefox-translations-models`, now archived in favor
  of `mozilla/translations`) and for the engine build. MPL-2.0 is compatible with GPL-3.0.
- Engine: Firefox ships `bergamot-translator.js` (Emscripten glue, MPL-2.0, from
  `mozilla/translations` v0.6.0, revision `eea6e5a8`) and loads `bergamot-translator.wasm`
  (4.96 MB, `translations-wasm` collection) at run time. The store rules and ADR 0017 forbid
  remotely loaded code, so the WASM must ship inside the extension.
- Verified with the owner's approval: this engine build, run once in Node (scratchpad only, the
  glue in a `vm` context without network, file or process access), translated with the en-es
  v3.0 files and Firefox's worker options. Five subtitle lines came out right (for example "I
  think we should leave before it gets dark." as "Creo que deberíamos irnos antes de que
  anochezca."); engine start 94 ms, model load 277 ms, the five lines 1.3 s on one thread.

## Decision

Approved by the owner on 2026-12-03.

- Models are data downloaded on demand from Mozilla's CDN after a click (approved download card),
  from a pinned list in the extension (pair, file type, URL, size, SHA-256), verified before use
  and stored in IndexedDB. The zstd files are downloaded and decompressed by a small bundled
  JavaScript decoder (MIT), so a pair costs about 25 MB instead of 37 MB.
- The engine (`bergamot-translator.js` and `.wasm`, pinned by SHA-256, with its MPL-2.0 license
  and provenance) ships in the extension and runs in a worker of the translation host (ADR 0027).
- A mirror (for example the project's GitHub release assets) is added only if Mozilla's URLs stop
  working; the pinned hashes make both sources interchangeable.

## Alternatives considered

- Uncompressed collection: no decoder, but about 12 MB more per pair.
- The archived npm package `@browsermt/bergamot-translator` 0.4.9: older engine, unknown support
  for current models.
- Building the engine from source in CI: reproducible, but needs an Emscripten toolchain.
- Hosting every model ourselves from the start: needs a remote and storage the project does not
  have yet.

## Consequences

The extension package grows by about 5 MB uncompressed for the engine. Clicking Download sends a
request to Mozilla's CDN: the privacy pages must say so. The pinned list must be updated by hand
when Mozilla publishes better models; the add-language-pair playbook covers it.
