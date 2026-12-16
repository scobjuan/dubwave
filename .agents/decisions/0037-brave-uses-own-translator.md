---
id: 0037
title: Brave translates with Dubwave's own engine, not the browser Translator API
status: accepted
date: 2026-12-15
---

# 0037. Brave translates with Dubwave's own engine, not the browser Translator API

## Context

The owner reported that Dubwave did not work in Brave. Checked on 2026-12-15 with Brave 155 and
Chromium 157 on the owner's host:

- Brave has `Translator` and answers `downloadable` for English to Spanish, like Chromium.
- `Translator.create()` from a click fails after about 4 to 7 s with `NotSupportedError`
  ("Unable to create translator"), and availability stays `downloadable`.
- The owner's Chromium profile has the `TranslateKit` component (the on-device translation
  library Chrome downloads through Google's component updater); the owner's Brave profile does
  not. Brave serves components through its own updater, which does not carry it.

The host ranks the browser engine first (ADR 0004), so in Brave the download card always offered
the browser download, which could never succeed, and Bergamot was never offered.

`navigator.brave` exists in Brave's web pages, extension pages and service worker (checked
headless the same day), and nowhere else.

## Decision

- `translatorApi()` reports no browser Translator API when `navigator.brave` is present. The
  browser engine is then `unavailable` in Brave, the host offers Bergamot (ADR 0028) with its
  size, and the model downloads inside the host as on Firefox.
- No other browser is singled out: a Chromium browser whose own download fails is handled by the
  download window (ADR 0038).

## Alternatives considered

- Try the browser download first and fall back after it fails: every Brave user would wait for
  three failing attempts and click twice before getting a working download.
- Keep the Brave behavior and document it: Dubwave would not work in a supported browser
  (ADR 0001).

## Consequences

- Brave users download about 25 MB per language pair from Mozilla's model bucket (ADR 0039)
  instead of using the browser's models.
- If Brave ever ships the translation component, this check must be revisited.
