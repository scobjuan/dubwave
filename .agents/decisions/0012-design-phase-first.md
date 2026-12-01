---
id: 0012
title: Design phase before user interface code
status: accepted
date: 2026-11-30
---

# 0012. Design phase before user interface code

## Context

The owner wants a modern design and approved mockups before implementation, as in the owner's portfolio
project.

## Decision

Phase 1 defines design tokens (color, type, spacing, motion, light and dark), the logo and icons,
and static HTML mockups in `docs/design/` for the popup, settings, onboarding, floating button,
subtitle overlay and model download progress. UI work starts after the owner approves them.

## Alternatives considered

Reference app supplied by the owner; design during implementation.

## Consequences

Tokens become CSS custom properties shared by the extension pages and the in-page layer.
