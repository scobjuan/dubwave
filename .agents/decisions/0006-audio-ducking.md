---
id: 0006
title: Duck the original audio while the dub speaks
status: accepted
date: 2026-11-30
---

# 0006. Duck the original audio while the dub speaks

## Context

Playing the dub over the original audio at full volume is hard to understand; muting it loses music
and effects.

## Decision

While a dubbed line is spoken, the video volume is lowered to 15% of its value and restored between
lines. The level and a full mute are configurable. Ducking uses `HTMLMediaElement.volume`, never Web
Audio routing (cross-origin media would be silenced).

## Alternatives considered

Always mute; leave the original untouched.

## Consequences

Players that reset the volume (YouTube is suspected) need adapter hooks; confirmed in Phase 4 or 5.
