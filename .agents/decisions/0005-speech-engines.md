---
id: 0005
title: System voices by default, local neural voices later
status: accepted
date: 2026-11-30
---

# 0005. System voices by default, local neural voices later

## Context

The dub needs speech synthesis for English and Spanish at no cost. System voices are free and
instant but their quality varies by operating system; local neural voices sound natural but need a
download.

## Decision

A `SpeechEngine` interface. The MVP uses the browser `speechSynthesis` voices. A later phase adds
local neural voices (Piper, about 60-100 MB per voice) as an opt-in download.

## Alternatives considered

System voices only (robotic on some systems); neural voices only (download before first use).

## Consequences

Voice selection is per target language and stored in settings. The scheduler must not depend on a
specific engine.
