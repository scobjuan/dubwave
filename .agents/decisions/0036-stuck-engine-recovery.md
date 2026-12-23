---
id: 0036
title: Time limits and recovery for stuck translators and voices
status: accepted
date: 2026-12-15
---

# 0036. Time limits and recovery for stuck translators and voices

## Context

On 2026-12-15 the owner ran Dubwave on another computer (Windows, Chrome, YouTube). It worked
until the video was paused and played again; from then on nothing was translated or dubbed, and
reloading the page or turning Dubwave off and on did not help. Nothing in the pipeline had a time
limit:

- The translation host awaited the engine with no limit. The browser engine kept one translator
  promise per pair and the Bergamot engine ran batches in a promise chain, so one batch that never
  answered blocked every later batch for that pair. The host lives in the offscreen document,
  which survives page reloads and Dubwave being turned off, so only a browser restart helped.
- The content script awaited `runtime.sendMessage` with no limit, so its lookahead kept the batch
  in flight forever.
- The system speech engine gave a line up after its watchdog but left it in the browser's
  speech queue. Chromium on Windows is known to keep a cancelled utterance in its queue; every
  later line then waits behind it.

## Decision

- The host gives an engine 20 s (`ENGINE_TIMEOUT_MS`) to answer a batch, availability check
  included. On timeout the request fails and the engine is reset through an optional
  `TranslationEngine.reset()`: the browser engine forgets its translators (destroying each once
  it exists), Bergamot closes its worker (pending requests fail) and starts a new promise chain.
  The next batch starts fresh.
- The content script gives a translation request 30 s (`TRANSLATE_TIMEOUT_MS`, above the host's
  limit) and treats a timeout as `failed`, so the lookahead retries with its usual back-off.
  When the video starts playing again, a lookahead waiting to retry retries at once.
- The system speech engine cancels speech left in the browser's queue before each line, cancels
  and says a line once more when its start event has not come after 3 s (`START_TIMEOUT_MS`),
  gives it up as `failed` if the second try does not start either, and cancels the queue when a
  line is given up by the watchdog.
- Shared helper: `withTimeout(promise, ms)` in `src/shared/timeout.ts`.

## Alternatives considered

- Recreate the offscreen document after a failure: heavier, loses the translation cache handle
  and the Bergamot worker for every tab, and does not cover the speech queue.
- Ask the user to restart the browser: the failure is silent, the user cannot tell.

## Consequences

- A stuck engine costs one batch (up to 20 s of lines in the original language) instead of the
  rest of the session.
- A platform that never fires the start event would hear each line cut after 3 s and said again;
  every browser Dubwave supports fires it.
- Cancelling the queue before a line also stops speech the page itself started, as ADR 0031
  already does on pause.
