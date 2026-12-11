---
id: 0031
title: System voices speak in the content script, on-device voices only
status: proposed
date: 2026-12-10
---

# 0031. System voices speak in the content script, on-device voices only

## Context

ADR 0005 picks the browser's system voices (`speechSynthesis`) for the MVP behind a
`SpeechEngine` interface. Open points were where speech runs, which voices may be used, and how
the engine reports failures to the scheduler (ADR 0007).

Facts found on 2026-12-10:

- `speechSynthesis` exists in every window, including the isolated world of a content script, in
  Chromium and Firefox. `chrome.tts` is Chromium only and needs a permission.
- Some system voices are network voices (`localService: false`): Chrome's "Google" voices and
  Edge's "Online (Natural)" voices send the text to a server.
- On Linux both browsers take their voices from Speech Dispatcher. Without it (the owner's Arch
  Linux host had none) Chromium 157 and Firefox report no voices, and Chromium fails a line with
  `synthesis-failed`.
- Chromium refuses `speak()` in a frame without user activation (`not-allowed`); the voice list
  is empty until `voiceschanged`; utterances can lose their events if nothing keeps a reference.

## Decision

- `SystemSpeechEngine` (`src/speech/system-engine.ts`) runs in the content script of the video's
  frame, next to the video clock the scheduler follows. No message hop, same code in both
  browsers, no new permission.
- Only voices with `localService: true` are listed or used. Subtitle text never leaves the
  device (ADR 0017).
- One line at a time: `speak()` stops the line in progress. It resolves with the spoken time
  (start event to end event), which the scheduler uses to calibrate its duration estimate, and
  rejects with a `SpeechError` reason: `interrupted`, `not-allowed`, `no-voice` or `failed`. A
  line without an end event is given up after 4 s plus 250 ms per character at rate 1.
- The engine waits up to 2 s for the first voice list, resumes a paused synthesis before
  speaking, keeps the utterance referenced until it settles, and ignores events of a line it has
  stopped. The chosen voice falls back to the first voice of the language when it is gone.

## Alternatives considered

- `chrome.tts` in the background: Chromium only, extra permission, and a message hop per line.
- Speech in the offscreen document: Chromium only, and timing would cross two message hops.
- Allow network voices with a warning: breaks the on-device promise of the product.

## Consequences

- The dub needs a user gesture in the frame first; the scheduler must report `not-allowed` so the
  video can say "click the video to hear the voice".
- When a language has no local voice the video shows a notice, and the documentation explains
  how to install voices (Speech Dispatcher on Linux).
- `speechSynthesis.cancel()` also stops speech the page itself started.
- Accepted once the owner's manual run with real voices (Chromium and Firefox) confirms the
  activation rule, the local voices and the end events.
