---
id: 0002
title: Publish on Chrome Web Store, Firefox Add-ons and Edge Add-ons
status: accepted
date: 2026-11-30
---

# 0002. Publish on Chrome Web Store, Firefox Add-ons and Edge Add-ons

## Context

The Chrome Web Store charges a one-time US$5 developer fee; Firefox Add-ons, Edge Add-ons and Opera
are free.

## Decision

Publish on the Chrome Web Store (the owner pays the one-time fee), Firefox Add-ons and Edge Add-ons,
and attach the store archives to each GitHub release. Users never pay. Store submissions are done by
the owner.

## Alternatives considered

Free stores only (Chrome users would sideload); GitHub releases only.

## Consequences

Each release produces a Chromium archive, a Firefox archive and the Firefox source archive (`pnpm
zip`). A store submission playbook is needed before 0.1.0.
