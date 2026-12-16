---
title: Add a language pair
when: The owner asks to support a new source or target language.
---

# Add a language pair

1. Check translation availability for the pair: browser Translator API and a local model
   (source, size, license). Record the result in KNOWLEDGE.
2. Add the pair to the language pair data; no pipeline code should change. For Bergamot, add
   its entry to both lists in `src/translate/bergamot/models.ts` (ADR 0039). `CDN_MODELS`
   (Firefox): Mozilla's public `translations-models-v2` records (`sourceLanguage`,
   `targetLanguage`, `fileType`, `attachment.location`, `attachment.size`, `attachment.hash`,
   `decompressedSize`, `decompressedHash`). `GCS_MODELS` (Chromium): the same model in the
   bucket's `db/models.json` (`files.*.path` under `baseUrl`, gzip). Download each file once and
   check both hashes before pinning them; both lists must decompress to the same files (a unit
   test checks it).
3. Check system voices for the target language on Windows, macOS and Linux, and a neural
   voice if that phase is done.
4. Add language detection tests with short and long samples.
5. Update `docs/reference/languages.md`.
6. If the interface language is added too, follow `add-ui-string.md` for every key.
7. Verify: `make check`, `make e2e` with a fixture in the new language.
