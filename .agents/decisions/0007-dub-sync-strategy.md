---
id: 0007
title: Fit speech to the cue by speeding up, never pause the video
status: accepted
date: 2026-11-30
---

# 0007. Fit speech to the cue by speeding up, never pause the video

## Context

Translated lines are often longer than the original (Spanish is about 20% longer than English), so
speech can overrun the cue.

## Decision

The scheduler speeds the voice up to 1.5x to fit the cue duration (scaled by the video playback
rate). If a line still does not fit, it chains into the next line without pausing the video; delay
never accumulates and stale lines are dropped. Seek, pause and buffering cancel and resynchronize
speech.

## Alternatives considered

Pause the video until speech ends (choppy playback); let speech drift (delay accumulates).

## Consequences

Requires an estimate of speech duration per engine, calibrated in Phase 4.
