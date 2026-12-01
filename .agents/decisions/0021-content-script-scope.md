---
id: 0021
title: Content script on every site, permissions kept minimal
status: proposed
date: 2026-11-30
---

# 0021. Content script on every site, permissions kept minimal

## Context

The floating button must appear on any page with a video, which requires a content script on all
sites (`<all_urls>`). Broad host access lengthens store review and alarms some users.

## Decision

Proposed for Phase 2: register the content script on `<all_urls>` in all frames, with a lightweight
detector that does nothing until a video appears, and justify it in the store listings. Alternative
to evaluate in the same phase: optional host permissions granted per site from the popup.

## Alternatives considered

Optional per-site permissions only (no automatic button); `activeTab` only (works only after a click
and not in iframes).

## Consequences

Decided at the start of Phase 2; the privacy page and store texts follow the decision.
