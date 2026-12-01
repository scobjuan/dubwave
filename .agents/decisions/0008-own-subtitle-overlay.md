---
id: 0008
title: Own subtitle overlay with optional dual mode
status: accepted
date: 2026-11-30
---

# 0008. Own subtitle overlay with optional dual mode

## Context

Rewriting the native subtitles of each site breaks whenever the site changes its markup, and some
sites draw subtitles in canvas.

## Decision

Dubwave hides the native subtitles and draws its own layer in a Shadow DOM over the player:
translated only or dual (original above, translation below). Size, colors, background and position
are configurable, and the layer follows the player into fullscreen.

## Alternatives considered

Translated only without dual mode; rewrite the native subtitle text.

## Consequences

One renderer for every site. Each adapter declares how to hide the native captions.
