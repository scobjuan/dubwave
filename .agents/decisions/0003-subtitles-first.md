---
id: 0003
title: Work from existing subtitles first; speech recognition later
status: accepted
date: 2026-11-30
---

# 0003. Work from existing subtitles first; speech recognition later

## Context

Many videos have no subtitles. Transcribing them in the browser needs a speech recognition model
(40-250 MB download, WebGPU) and adds a few seconds of delay.

## Decision

The MVP supports videos that expose subtitles (HTML5 text tracks and site adapters), which allows
near perfect sync. On-device speech recognition for videos without subtitles and live streams comes
in a later phase as an opt-in download.

## Alternatives considered

Speech recognition from the start (bigger, slower MVP; the dub lags the speaker); never (excludes
many videos).

## Consequences

The adapter interface produces cues from any source, so a recognition-based source plugs in later
without changing the pipeline.
