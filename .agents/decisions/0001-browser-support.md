---
id: 0001
title: Support Chromium browsers and Firefox desktop with one MV3 codebase
status: accepted
date: 2026-11-30
---

# 0001. Support Chromium browsers and Firefox desktop with one MV3 codebase

## Context

The owner wants the extension on every browser and every video site, using free resources only.
Safari requires a paid Apple developer account (US$99 per year) and a Mac; mobile browsers barely
support extensions.

## Decision

Target current Chromium browsers (Chrome, Edge, Brave, Opera, Vivaldi) and Firefox desktop >= 140
with Manifest V3, built from one codebase. Firefox uses an event page background, Chromium a service
worker.

## Alternatives considered

Safari (paid, breaks the free rule); Firefox for Android (more layout and test work for few users).

## Consequences

About 95% of desktop users are covered at no cost. Browser differences are isolated behind small
helpers registered in KNOWLEDGE.md. Safari can be revisited with a new ADR.
