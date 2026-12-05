---
title: Add a language pair
when: The owner asks to support a new source or target language.
---

# Add a language pair

1. Check translation availability for the pair: browser Translator API and a local model
   (source, size, license). Record the result in KNOWLEDGE.
2. Add the pair to the language pair data; no pipeline code should change. For Bergamot, add
   its entry to `MODELS` in `src/translate/bergamot/models.ts` from Mozilla's public
   `translations-models-v2` records (`sourceLanguage`, `targetLanguage`, `fileType`,
   `attachment.location`, `attachment.size`, `attachment.hash`, `decompressedSize`,
   `decompressedHash`); download each file once and check both hashes before pinning them.
3. Check system voices for the target language on Windows, macOS and Linux, and a neural
   voice if that phase is done.
4. Add language detection tests with short and long samples.
5. Update `docs/reference/languages.md`.
6. If the interface language is added too, follow `add-ui-string.md` for every key.
7. Verify: `make check`, `make e2e` with a fixture in the new language.
