---
id: 0038
title: Downloads show they are alive, stop when stalled, and fall back to Dubwave's model
status: accepted
date: 2026-12-15
---

# 0038. Downloads show they are alive, stop when stalled, and fall back to Dubwave's model

## Context

A colleague of the owner installed Dubwave and the card on the video stayed at 0% for good.
Reading the code (2026-12-15) found three ways to get there and no way out:

- The download window (ADR 0034) reported "downloading, 0 of 1000" both while it waited for its
  own Download click and after a failed download (so Try again stayed in the window). The card
  on the video showed 0% in both cases, with nothing telling the viewer to look at the window.
- A browser download (`Translator.create()`) had no time limit; Chrome can report no progress
  for a long time while it first fetches its translation component.
- A Bergamot download (ADR 0028) had no time limit either: a connection that stops sending kept
  the same byte count for ever.

When the browser's own download cannot succeed (Brave, ADR 0037, or a Chromium browser that
cannot get the component), there was no other way to translate from the video.

## Decision

- New download status `waiting` (message schema, validated): the download window reports it
  while it waits for its click, first and after a failure. The card shows "Continue in the
  Dubwave window", a sweeping bar and Cancel (which closes the window, as before).
- While a download has received nothing yet, the card's and the window's bars sweep (the
  approved "checking" motion, still with reduced motion) and say the download is starting.
- The window stops a browser download whose progress has not changed for 2 minutes
  (`STALL_MS`), through the `signal` option of `Translator.create()`, and shows it as failed.
  `downloadPair` stops retrying once its signal is aborted.
- The model manager gives a file request and each read 60 s (`STALL_MS`); a timeout fails the
  download as `network`, and the card offers Try again.
- After a failure, the window offers Try again and, when Dubwave has a model of the pair, "Use
  Dubwave's translator (N MB)". That downloads the Bergamot model in the translation host
  (`hostDownload`), shows megabytes and the check in the window, and reports progress to the card
  through the same window status. Once stored, Bergamot is `available` and the host uses it
  (an available engine beats a downloadable one).

## Alternatives considered

- Switch to Bergamot by itself after a failed browser download: downloads about 25 MB without
  asking, and the failure may be the network, which Try again fixes.
- An elapsed-time counter instead of a stall limit: shows time passing, not progress, and still
  never ends.
- A shorter stall limit for the browser download: Chrome's first download of its translation
  component reports nothing for a while.

## Consequences

- Five new strings in English and Spanish for the card and the window, and a second button in
  the window.
- The download window page now imports the pinned model list (data only) to show the size.
- A browser download reporting no progress for 2 minutes on a very slow line is stopped; Try
  again starts it over.
