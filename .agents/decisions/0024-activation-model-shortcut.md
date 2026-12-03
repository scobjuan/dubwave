---
id: 0024
title: Floating button, per-site rules, popup and the Alt+Shift+U shortcut
status: accepted
date: 2026-12-02
---

# 0024. Floating button, per-site rules, popup and the Alt+Shift+U shortcut

## Context

ADR 0010 chose Alt+Shift+D as the default shortcut. During the Phase 2 manual check the owner
found that Dark Reader, a popular extension, uses the same keys; Chromium then leaves the second
extension without a shortcut. Dubwave is unreleased, so changing the default breaks no user.

## Decision

Supersedes ADR 0010, keeping everything except the shortcut:

- When a video is detected, a small Dubwave button appears over the player; one click turns
  Dubwave on for that page. The button is keyboard reachable and hides in fullscreen when idle.
- The user can mark a site as always on (per-site rules live in settings).
- The popup and a keyboard shortcut toggle it too. The default shortcut is Alt+Shift+U
  (U for subtitles), remappable in the browser shortcut settings, which the settings page links.

## Alternatives considered

Alt+Shift+W and Alt+Shift+Y (no clearer meaning); keeping Alt+Shift+D (conflicts with Dark
Reader).

## Consequences

When another extension already holds the keys, the browser leaves the command unassigned; the
popup then hides the shortcut and the settings page shows "Not set" with a button to change it.
After 0.1.0, changing the default again is a breaking change (RULES.md section 2).
