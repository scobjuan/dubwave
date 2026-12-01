---
id: 0016
title: WCAG 2.2 AA accessibility
status: accepted
date: 2026-11-30
---

# 0016. WCAG 2.2 AA accessibility

## Context

The extension must be friendly and accessible on every site.

## Decision

Popup, settings, onboarding and the in-page layer meet WCAG 2.2 AA: full keyboard use, visible
focus, AA contrast, `prefers-reduced-motion`, ARIA labels, configurable shortcut, and an optional
live-region announcement of subtitles for screen readers. Every UI surface is scanned with axe in
e2e.

## Alternatives considered

Basic AA without screen reader integration.

## Consequences

Accessibility checks are part of the e2e gate from Phase 0.
