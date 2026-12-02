---
id: 0021
title: Site access granted by the user, with one-click access to all sites
status: accepted
date: 2026-12-02
---

# 0021. Site access granted by the user, with one-click access to all sites

## Context

The floating button must appear on pages with a video, which needs a content script on those
sites. Declaring it on `<all_urls>` in the manifest shows the "read and change all your data on
all websites" warning at install and lengthens store review. The owner chose a hybrid model on
2026-12-02.

## Decision

- The manifest requests `storage`, `scripting` and `activeTab`, and declares
  `optional_host_permissions: ['<all_urls>']`. No host permission is granted at install, so the
  install prompt shows no site access warning.
- The user grants access either to all sites with one click (onboarding and settings) or to one
  site at a time from the popup. Revoking is possible from settings or the browser.
- The content script is not in the manifest (WXT `registration: 'runtime'`, empty `matches`).
  The background registers it with `scripting.registerContentScripts` for exactly the granted
  origins, in all frames, and re-syncs on install, startup and `permissions.onAdded/onRemoved`.
- Without site access, the popup and the shortcut still work on the current tab through
  `activeTab`: they inject the content script into that tab only for that visit.
- The content script stays idle until a video appears, exposes its state only to the extension
  (isolated world) and never runs on pages the user did not grant or activate.
- E2E builds (`--mode e2e`) add a host permission for the local fixture server only.

## Alternatives considered

- Content script on `<all_urls>` from install: simplest, but the broad warning and slower review.
- Per-site access only: most private, but no automatic button on new sites.
- `activeTab` only: works only after a click and not in cross-origin iframes.

## Consequences

The privacy pages and store texts describe the access model. Cross-origin iframes (embedded
players) are covered only when their origin is granted, which "all sites" does. Onboarding
(Phase 7) offers the one-click grant; until then it lives in settings.
