---
id: 0035
title: The dub never drops a late line; it joins and speeds up to catch up
status: accepted
date: 2026-12-15
---

# 0035. The dub never drops a late line; it joins and speeds up to catch up

## Context

ADR 0032 dropped a late line when, at 1.5 times the playback rate, it could no longer end within
1 s of its cue. The owner's run on another computer (Windows, Chrome, YouTube automatic captions)
lost about one line in two. Automatic captions are short fragments back to back (about 2 s each)
and Spanish runs longer than English. Once a voice is slower than the first estimate, the
calibration raises the estimate, each line overruns its cue, the next one becomes late and is
dropped, the one after is on time again: one line in two. A unit test reproduces it. The owner
asked that every line be translated and dubbed.

## Decision

Supersedes the late-line rule of ADR 0032; the rest of ADR 0032 stays.

- A translated line is never dropped because the voice is behind. When the voice is free, the
  lines whose cue has started and that were not spoken yet are joined, in order, into one
  utterance (at most `MAX_JOIN_LINES` = 4 lines). Joining saves the per-utterance start cost
  (about 430 ms in the estimate) that short fragments pay many times.
- Rate: on time, as before, the playback rate up to 1.5 times it. Behind (the first joined line
  started more than 300 ms ago), up to `MAX_CATCHUP_RATE` = 2 times the playback rate, fitted to
  the end of the last joined cue.
- Order is kept: a line whose translation arrives after later lines were spoken is not said.
- Bound: lines whose cue ended more than `MAX_LAG_S` = 15 s ago are not said. The voice falls
  that far behind only when the translator or the system voice stalled, not in normal dialogue.
- When the dub starts, a seek ends or the voice changes, a pass starts at the current time: a
  line already running then is said only if it can still end within 1 s of its cue (ADR 0032).
  The new voice says the line in progress again.
- Pause and buffering stop the voice; the stopped utterance is said again on play.

## Alternatives considered

- Keep dropping late lines (ADR 0032): loses half of fast dialogue, the owner's complaint.
- Speak every line on its own without joining, only faster: each fragment still pays the start
  cost, and the delay keeps growing in dense dialogue.
- No bound at all: after a stalled translator the voice would read a minute of old lines.

## Consequences

- In dense dialogue the voice can trail the video by a few seconds before it catches up.
- Rates up to 2 times are less pleasant to hear; they apply only while the voice is behind.
