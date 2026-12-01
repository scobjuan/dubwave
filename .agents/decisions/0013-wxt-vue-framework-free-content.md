---
id: 0013
title: WXT build, Vue 3 pages and framework-free in-page code
status: accepted
date: 2026-11-30
---

# 0013. WXT build, Vue 3 pages and framework-free in-page code

## Context

One codebase must build MV3 packages for Chromium and Firefox. The extension pages need forms and
state; the in-page code runs on every page with a video and must stay small.

## Decision

WXT (Vite) builds both targets. Extension pages use Vue 3 with TypeScript. The in-page layer is
framework-free TypeScript inside a Shadow DOM, with a 60 KB gzip budget for content scripts.

## Alternatives considered

Vue everywhere (adds about 35 KB to every page with a video); no framework anywhere (slower settings
UI work).

## Consequences

Vitest uses the WXT plugin and fake browser; ESLint covers `.vue` files with type information.
