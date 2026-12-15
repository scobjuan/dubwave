---
id: 0034
title: Browser translator models download from a Dubwave window
status: accepted
date: 2026-12-14
---

# 0034. Browser translator models download from a Dubwave window

## Context

ADR 0027 let the download card start a browser Translator download from the click in the page
(content script). The ADR 0027 spike found that once a pair was downloaded, every context could
translate. That spike ran in Playwright-launched Chromium. The owner's manual YouTube run on
2026-12-14, in Chromium 157 launched normally, showed otherwise:

- Availability is per origin. After the card's download in `www.youtube.com`, the page sees
  English to Spanish as `available`, while the extension origin, where the translation host runs
  (offscreen document), still sees `downloadable`. `create()` there fails with `NotAllowedError`
  (it needs a user gesture), so the card offers the download again on every reload.
- A click in an extension page (the settings page "Download") makes the pair `available` for the
  host, and translation works.
- Extension pages opened as startup tabs (command line, restored session) have no `Translator`
  global, and reloading them does not help. The service worker and an offscreen document created
  on demand have it, even a few seconds after start, and closing and recreating the offscreen
  document keeps it. The host is always created on demand, so it needs no workaround.

## Decision

Supersedes ADR 0027 only in how a browser Translator pair is downloaded from the video. The host,
the messages and the Bergamot path stay as ADR 0027 and ADR 0028 decided.

- The card's Download (or Try again) for a browser Translator pair asks the background to open a
  small Dubwave window (`download.html?from=..&to=..`, a popup-type window, Chromium only). That
  window names the pair and has its own Download button. The click there downloads the model in
  the extension origin, so the host can use it.
- The background keeps the state of each window download (waiting, downloading with its
  fraction, done, failed, closed) from validated messages of the window page. The content script
  polls that state like a host download, and the card shows the progress and Cancel as before.
  Cancel closes the window. Closing the window before the download ends offers the download
  again, and a failure shows Try again.
- A second Download for the same pair focuses the open window instead of opening another one.
- When the download ends, the window says the pair is ready and closes by itself.
- The settings page keeps its own Download, which already runs in the extension origin.

## Alternatives considered

- Translate in the content script with the page's own Translator: needs a click on every site
  (availability is per origin), is subject to each page's permissions policy, and gives up the
  single host and its cache (ADR 0027).
- An extension iframe inside the layer: needs `web_accessible_resources` (sites could detect
  Dubwave), and a cross-origin iframe gets the Translator API only if the page's permissions
  policy allows it.
- Open the toolbar popup: `action.openPopup()` needs a focused window and the popup closes as
  soon as it loses focus.

## Consequences

- A browser model now takes two clicks: Download on the video, then Download in the window.
- The window is a new extension page (axe-checked in e2e) with two new strings in English and
  Spanish.
- Manual checks of real models must use a normally launched browser: Playwright's launch hides
  the per-origin behavior.
