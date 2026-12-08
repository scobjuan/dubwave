---
id: 0030
title: Translation cache in the host, keyed by a hash of pair and text
status: accepted
date: 2026-12-08
---

# 0030. Translation cache in the host, keyed by a hash of pair and text

## Context

ADR 0004 and PLAN.md section 3 ask for translations cached in IndexedDB by hash(text, pair).
The lookahead (`src/translate/lookahead.ts`) keeps translations in memory per video and pair
only, so a reload, another tab with the same video or a second viewing translates every line
again. Engines run in one host (ADR 0027): the offscreen document on Chromium and the
background page on Firefox, both in the extension's origin. Open points were where the cache
lives, how big it may grow, what it stores, and private windows, where the user expects nothing
to be written to disk.

## Decision

- The cache lives in the translation host, in front of the engines: `TranslationHost.handle`
  reads every line of a request from the cache, sends only the missing lines to the first engine
  that has the pair available, and stores the new translations. A request whose lines are all
  cached is answered even when no engine has the pair (engine name `cache`).
- IndexedDB database `dubwave-translations`, object store `lines`: key = SHA-256 of the JSON
  array `[source, target, text]`, value = the translation and the time it was written. The source
  text is not stored. The engine is not part of the key: the first engine that translates a line
  for a pair serves it from then on.
- At most 20,000 lines (about 13 feature films, a few megabytes). When a write goes over the
  limit, the oldest written lines are removed, plus 5% of the limit so pruning runs rarely.
- Requests from private windows read the cache but store nothing. The background takes the flag
  from the browser (`sender.tab.incognito`) and forwards it as `privateWindow` on the host
  message; pages cannot set it.
- A cache that fails (no IndexedDB, quota, corrupt record) never fails a translation: lines are
  translated again. Stored records are validated when read.

## Alternatives considered

- Cache in the content script (per page origin): one copy per site, readable by the site's
  storage quota, and lost on another site with the same video.
- Raw source text as the key: longer keys and subtitle text kept in plain form for nothing.
- Engine in the key: a pair would be translated twice when the preferred engine changes, for
  little gain in consistency.
- Least recently read eviction: needs a write on every hit; age of writing is close enough.

## Consequences

Reloading a page or watching a video again shows translated lines at once, without the engine.
The privacy pages already list the cache; they now say private windows are not cached. A
"clear cache" control in the settings page (promised by the privacy pages) uses
`TranslationCache.clear()` and is still to be built.
