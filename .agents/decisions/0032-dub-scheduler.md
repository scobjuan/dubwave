---
id: 0032
title: Dub scheduler timing, late lines, calibration and mode
status: proposed
date: 2026-12-12
---

# 0032. Dub scheduler timing, late lines, calibration and mode

## Context

ADR 0007 fixes the strategy: the voice speeds up to 1.5x to fit a cue, chains into the next line
when it does not fit, never pauses the video and never lets delay build up. ADR 0031 gives the
engine (one line at a time, spoken time reported, failures with a reason) and the measured
estimate. Open points were how a line is started on time, when a late line is dropped, how the
estimate is calibrated, what pause, seek and buffering do, and what the popup mode changes.

Facts: `timeupdate` fires about every 250 ms; Chromium starts speech about 100 ms after `speak()`;
the system rate range is 0.1 to 10.

## Decision

- `DubScheduler` (`src/dub/scheduler.ts`), one per video session, in the content script next to
  the video clock. It speaks only the translated text of a cue, never the original, and only while
  Dubwave is on, the mode includes the voice and the target language is one Dubwave dubs into.
- Start: a timer is set for the next cue start on the video clock, divided by the playback rate,
  and lines start 100 ms early. Video events (`timeupdate`, `play`, `playing`, `seeked`,
  `ratechange`, `canplay`) and arriving translations re-check the current line.
- Rate: the playback rate, sped up to fit the time left in the cue, at most 1.5 times the
  playback rate: `clamp(estimate / timeLeft, playbackRate, 1.5 * playbackRate)`.
- Chaining: a line that starts while another is spoken waits for it. A line is on time within
  300 ms of its cue start and is always spoken; a later line is spoken only if, at 1.5 times the
  playback rate, it would end at most 1 s after its cue; otherwise it is dropped. Each cue is spoken
  once per pass; empty lines and lines whose cue has ended are skipped.
- Pause and buffering (`pause`, `waiting`, or `readyState` below `HAVE_FUTURE_DATA`) stop the
  voice; the stopped line is spoken again on play if it still fits. A seek (`seeking`) stops the
  voice and forgets what was spoken, so going back speaks the lines again.
- Estimate: 430 ms plus 60 ms per character at rate 1 (ADR 0031). Each spoken line of 12
  characters or more updates the time per character with weight 0.3 (bounded to 20-200 ms); the
  calibration starts over when the voice changes.
- Mode (popup): "Subtitles" never speaks; "Dub" hides the subtitles while the voice can speak and
  shows them again when it cannot (no voice, no translation); "Both" (default) speaks and shows
  them.
- Failures: `not-allowed` shows the "Click the video to hear the voice" notice once per video;
  `no-voice` (or a browser without speech synthesis) shows "No <language> voice on this device"
  once per language and stops the dub for that language until the settings change. Other failures
  move on to the next line.
- The frame's engine is created on first use (`lazySystemSpeechEngine`).
- The engine waits up to 10 s for the first voice list, instead of the 2 s of ADR 0031: with
  Speech Dispatcher, Chromium 157 listed its 14,805 voices 2.3 to 3 s after the page loaded
  (measured 2026-12-12), so the settings page said there was no voice. The wait ends when the
  list arrives.

## Alternatives considered

- Start lines on `timeupdate` only: up to 250 ms late.
- Keep speaking a late line whatever its delay: delay builds up across dense dialogue.
- Drop every line that does not start on time: loses most lines of fast dialogue.
- Speak the original when there is no translation: the dub would switch languages unannounced.

## Consequences

- Ducking (ADR 0006) follows the scheduler's `onSpeaking` signal.
- The thresholds (100 ms early, 300 ms on time, 1 s overrun, weight 0.3) are first values; real
  videos in Phase 5 may tune them.
- `speechSynthesis.cancel()` on pause also stops speech the page itself started (ADR 0031).
