---
id: 0017
title: No telemetry, minimal permissions
status: accepted
date: 2026-11-30
---

# 0017. No telemetry, minimal permissions

## Context

The extension sees what users watch. Firefox requires `data_collection_permissions` in new add-ons
(understood from Firefox 140).

## Decision

No accounts, analytics, advertising or remote code. The only network traffic is model and voice
downloads without identifiers. The Firefox manifest declares `data_collection_permissions: {
required: ['none'] }` with `strict_min_version` 140. Permissions are the minimum per phase; each new
one needs an ADR and a privacy page update.

## Alternatives considered

Opt-in anonymous usage statistics.

## Consequences

web-ext lint warns that Firefox for Android 140 does not understand the key; Android is out of scope
(ADR 0001).
