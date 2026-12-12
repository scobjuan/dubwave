---
id: 0031
title: System voices speak in the content script, on-device voices only
status: accepted
date: 2026-12-10
---

# 0031. System voices speak in the content script, on-device voices only

## Context

ADR 0005 picks the browser's system voices (`speechSynthesis`) for the MVP behind a
`SpeechEngine` interface. Open points were where speech runs, which voices may be used, and how
the engine reports failures to the scheduler (ADR 0007).

Facts measured on 2026-12-10 on the owner's Arch Linux host (Chromium 157 with Speech
Dispatcher 0.12 and espeak-ng 1.52; Playwright's Firefox build for Firefox):

- `speechSynthesis` exists in every window, including the isolated world of a content script, in
  Chromium and Firefox. `chrome.tts` is Chromium only and needs a permission.
- Some system voices are network voices (`localService: false`): Chrome's "Google" voices and
  Edge's "Online (Natural)" voices send the text to a server.
- On Linux both browsers take their voices from Speech Dispatcher. Without it they list no
  voices and Chromium fails a line with `synthesis-failed`. Chromium also needs the
  `--enable-speech-dispatcher` switch, or it lists none even with Speech Dispatcher installed.
- espeak-ng exposes 14,805 voices (every language times about 70 variants), 210 of them Spanish.
  Chromium marks them `localService: true` and names a default (Afrikaans); Firefox marks all of
  them `localService: false` (its platform voices have `voiceURI` `urn:moz-tts:...`; Firefox
  has no network voices) and names no default.
- Chromium refuses `speak()` in a frame without user activation: `not-allowed` (checked with a
  plain Chromium run; Playwright grants activation, so it cannot show this).
- `speechSynthesis.cancel()` ends a line with error `interrupted` in Chromium and with `end` in
  Firefox. Start comes about 100 ms after `speak()` in Chromium, about 5 ms in Firefox.
- espeak-ng Spanish at rate 1: about 430 ms plus 60 ms per character (18 to 80 characters took
  1.5 to 5.5 s); at rate 1.5 about 40 ms per character. Both browsers agree within 10%.

## Decision

- `SystemSpeechEngine` (`src/speech/system-engine.ts`) runs in the content script of the video's
  frame, next to the video clock the scheduler follows. No message hop, same code in both
  browsers, no new permission.
- Only voices that run on the device are listed or used: `localService: true`, or a Firefox
  platform voice (`voiceURI` starting with `urn:moz-tts:`). Subtitle text never leaves the device
  (ADR 0017).
- One line at a time: `speak()` stops the line in progress. It resolves with the spoken time
  (start event to end event), which the scheduler uses to calibrate its duration estimate, and
  rejects with a `SpeechError` reason: `interrupted`, `not-allowed`, `no-voice` or `failed`. A
  line without an end event is given up after 4 s plus 250 ms per character at rate 1.
- The engine waits up to 2 s (10 s since ADR 0032) for the first voice list, resumes a paused synthesis before
  speaking, keeps the utterance referenced until it settles, and ignores events of a line it has
  stopped. The chosen voice falls back to the first voice of the language when it is gone.

## Alternatives considered

- `chrome.tts` in the background: Chromium only, extra permission, and a message hop per line.
- Speech in the offscreen document: Chromium only, and timing would cross two message hops.
- Allow network voices with a warning: breaks the on-device promise of the product.

## Consequences

- The dub needs a user gesture in the frame first; the scheduler must report `not-allowed` so the
  video can say "click the video to hear the voice".
- When a language has no local voice the video shows a notice, and the user documentation
  explains how to get voices on Linux (Speech Dispatcher and a voice such as espeak-ng; Chromium
  started with `--enable-speech-dispatcher`, on Arch through `~/.config/chromium-flags.conf`).
- The voice picker must cope with hundreds of voices per language (group or filter variants).
- The scheduler starts from the measured estimate (430 ms plus 60 ms per character at rate 1)
  and calibrates it with the spoken times the engine reports.
- `speechSynthesis.cancel()` also stops speech the page itself started.
