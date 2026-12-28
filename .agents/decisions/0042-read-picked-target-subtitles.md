---
id: 0042
title: The voice reads subtitles the viewer picked in the target language
status: accepted
date: 2026-12-27
---

# 0042. The voice reads subtitles the viewer picked in the target language

## Context

ADR 0032 lets the voice speak only translated text. Subtitles already in the target language
(Spanish picked in the player's CC menu over English audio) were shown but not read. The owner
decided on 2026-12-27 that the voice must read them.

A subtitle track says its own language, not the language of the audio. Reading every track in
the target language would dub a Spanish video with Spanish captions into Spanish, over itself.

## Decision

This supersedes one point of ADR 0032, "it speaks only the translated text of a cue, never the
original"; the rest of ADR 0032 stays.

- When the track is in the target language and the viewer picked it, the voice reads its lines
  as they are, with nothing translated. Modes, voices, timing and ducking do not change.
- `SubtitleSource.picked` says whether the viewer picked the current track, by site:
  - HTML5 text tracks: the track was showing (turned on by the viewer or the page).
  - Vimeo: the track is on in the player's CC menu.
  - YouTube: the captions are not in the language spoken in the video. The page script sends that
    language (`spoken`) with the captions: the automatic captions exist only in it, else the
    default audio track says it. When the player does not say, the voice stays silent.
- A target language track that Dubwave chose by itself is shown and not read.

## Alternatives considered

- Read every track in the target language: dubs videos over their own language.
- A setting: one more choice for the viewer, who already said it by picking the subtitles.
- Detect the audio language: needs speech recognition (a later phase).

## Consequences

- Outside YouTube, someone who turns on Spanish captions on a video spoken in Spanish hears the
  voice too; the "Subtitles" mode or turning Dubwave off stops it.
- New adapters must say what `picked` means on their site.
