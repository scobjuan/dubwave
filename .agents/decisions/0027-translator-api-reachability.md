---
id: 0027
title: Where the browser Translator API runs and how its models are downloaded
status: superseded-by 0034 (only how a browser pair downloads from the video)
date: 2026-12-03
---

# 0027. Where the browser Translator API runs and how its models are downloaded

## Context

ADR 0004 asked a spike to confirm where the browser Translator API is reachable. The spike ran a
throwaway extension in the owner's Chromium 157 (Arch Linux) and in Playwright's Chromium 159,
headless, on 2026-12-03:

- `Translator` exists in the service worker, the offscreen document, extension pages and content
  scripts (top frame and same-origin frames). English to Spanish and Spanish to English report
  `downloadable` in a fresh profile.
- The first download of a pair needs transient user activation in a window. A click in an
  extension page or in a page (content script click handler) downloads it with progress events.
  Without a click the offscreen document gets `NotAllowedError`; the service worker gets
  `NotSupportedError`, even 20 s after start.
- Once a pair is downloaded (per browser profile), every context translates without a click,
  the service worker and the offscreen document included.
- Right after the browser starts, `Translator.create()` can fail with `NotSupportedError` for a
  few seconds even with a click, until the browser registers its translation component.
- `LanguageDetector` reports `unavailable` and cannot be created in these Chromium builds.
  `i18n.detectLanguage` (extension API, also in Firefox) needs no model: one short line is often
  wrong (Spanish read as Galician, "Hi" as Catalan), five or more lines joined are reliable.
- Playwright starts Chromium with `--disable-component-update` and
  `--disable-background-networking`, so the real models never download in e2e tests.

## Decision

- Translation runs in one extension-owned host, not in content scripts: the offscreen document on
  Chromium and the background page on Firefox. Content scripts send cue batches through typed
  messages. The host is independent of host-page permissions policies, shares engines and the
  cache across tabs, and can start the workers that Bergamot needs (a service worker cannot).
- The first download of a browser Translator pair is started by a user click, as the approved
  model download card already requires: the card's Download button in the page (content script
  calls `Translator.create` in the click handler) or in the popup. The download then serves the
  host. Without a click (shortcut, always-on sites) the layer shows the card and waits.
- `NotSupportedError` from `create()` right after a click is retried a few times before Dubwave
  falls back to Bergamot.
- Source language: the declared track language first, else `i18n.detectLanguage` on at least
  five joined lines; the `LanguageDetector` API is not used.
- E2E tests use a deterministic fake engine; real engines are checked by hand.

## Alternatives considered

- Translate in the content script: simpler messaging, but subject to each page's permissions
  policy, one engine per tab, and no place for Bergamot's workers.
- Translate in the service worker: no workers for Bergamot, and the worker is stopped when idle.
- `LanguageDetector` API: not available in the Chromium builds Dubwave must support.

## Consequences

Needs the `offscreen` permission (no install warning); the privacy pages list it when it lands.
The model download card covers both engines; the browser engine reports progress as a fraction,
not in megabytes. Edge, Brave, Opera and Vivaldi may lack the Translator API or its models:
availability is checked at runtime and Bergamot covers the rest.
