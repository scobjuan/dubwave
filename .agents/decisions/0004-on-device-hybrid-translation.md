---
id: 0004
title: Hybrid on-device translation
status: accepted
date: 2026-11-30
---

# 0004. Hybrid on-device translation

## Context

Translation must be free and private. Chromium ships a local Translator API; Firefox does not expose
an equivalent to extensions. Free web endpoints break terms of use, rate limit or require keys.

## Decision

A `TranslationEngine` interface with two implementations: the browser Translator API when it is
available for the language pair, and Bergamot (Firefox Translations models compiled to WASM) as
fallback, with a one-time model download per pair (about 15-30 MB), integrity check and local
storage. No cloud APIs. Translations are cached in IndexedDB by hash of text and pair.

## Alternatives considered

One WASM engine everywhere (always downloads models); a free cloud endpoint (fragile, sends text to
third parties).

## Consequences

The engine is chosen per pair at runtime. Phase 3 confirms with a spike where the Translator API is
reachable (offscreen document, extension pages) and the model source and license (MPL-2.0 is GPL
compatible), and records the results here or in a follow-up ADR.
