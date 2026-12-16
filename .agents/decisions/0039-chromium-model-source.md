---
id: 0039
title: Chromium builds download Bergamot models from Mozilla's bucket
status: proposed
date: 2026-12-16
---

# 0039. Chromium builds download Bergamot models from Mozilla's bucket

## Context

ADR 0028 downloads Bergamot models from Mozilla's attachment CDN
(`firefox-settings-attachments.cdn.mozilla.net`), which allows any origin, so no host permission
was needed. On 2026-12-15 the CDN answered 406 to every User-Agent that contains "Chrome"
(Chrome, Edge, Brave, Opera, Vivaldi); Firefox and Safari get the files. Bergamot could not
download in any Chromium browser, so Brave (ADR 0037) and the fallback of the download window
(ADR 0038) had no translation there. Changing the User-Agent is not an option.

Checked on 2026-12-16:

- Mozilla's current model registry
  (`storage.googleapis.com/moz-fx-translations-data--303e-prod-translations-data/db/models.json`,
  `baseUrl` plus `files.*.path`) lists the same English to Spanish and Spanish to English
  `base-memory` models as gzip files. All six decompress to the bytes of the pinned zstd files
  (same size and SHA-256).
- The bucket answers 200 to a Chrome User-Agent, stores the files without a content encoding
  (`x-goog-stored-content-encoding: identity`, so `fetch` returns the gzip bytes unchanged) and
  sends no CORS headers.
- In a Chromium 157 build with the host permission, an extension page fetches the files (200).
  Chromium grants host permissions by host and reports this one as
  `https://storage.googleapis.com/*` in `permissions.getAll()`, whatever path the manifest gives.
- Chromium 157 and Firefox decode gzip natively (`DecompressionStream('gzip')`).

The owner chose on 2026-12-16 a fixed host permission in the Chromium build only, over the same
source for both browsers, an optional permission requested at download time, or no Bergamot in
Chromium.

## Decision

This replaces the model source of ADR 0028 for Chromium builds only; Firefox is unchanged.

- Chromium builds pin the gzip files of Mozilla's bucket (`GCS_MODELS` in
  `src/translate/bergamot/models.ts`: URL, size, SHA-256 of the gzip file, decompressed size and
  SHA-256). The Firefox build keeps the zstd files of the CDN (`CDN_MODELS`). The build picks the
  list from `import.meta.env.BROWSER`.
- The Chromium manifest declares the host permission
  `https://storage.googleapis.com/moz-fx-translations-data--303e-prod-translations-data/*`.
  Firefox gets no new permission.
- Each pinned file says how it is compressed. zstd keeps the bundled decoder; gzip uses the
  browser's `DecompressionStream`. Both hashes are checked before a file is kept, as before.
- The model host is never treated as a site the user allowed: the content script is not
  registered for it (`isModelHostPattern` in `src/shared/sites.ts`).
- The privacy pages name both sources and the Chromium permission.

## Alternatives considered

- The bucket for both browsers: one list to maintain, but Firefox would gain a permission it does
  not need.
- An optional permission requested when the user clicks "Use Dubwave's translator": no install
  warning, but content scripts cannot request permissions, so the request needs the download
  window and one more step from every user.
- No Bergamot in Chromium: no new permission, but Brave stays without translation.
- A mirror of our own (ADR 0028 left it for when Mozilla's URLs stop working): needs hosting the
  project does not have.

## Consequences

- Chromium users see a permission warning at install for reading data on
  `storage.googleapis.com` (Chromium shows the host, not the bucket path). No page content or
  cookies are sent; requests carry no identifiers.
- A pair costs about 25.4 MB in Chromium (24.1 MB in Firefox). The two directions keep separate
  copies of the vocabulary in Chromium (0.4 MB), because their gzip files differ.
- Two pinned lists must be updated when Mozilla publishes better models; `add-language-pair.md`
  covers both. A unit test checks that both lists decompress to the same files.
- If the bucket path changes, Chromium downloads fail as `network` until the list and the
  manifest are updated.
