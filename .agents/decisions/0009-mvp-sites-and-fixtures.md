---
id: 0009
title: MVP sites and fixture-based adapter tests
status: accepted
date: 2026-11-30
---

# 0009. MVP sites and fixture-based adapter tests

## Context

The owner wants generic HTML5 video, YouTube, Vimeo, Coursera, Udemy, Netflix, Prime Video and
Disney+ in the first version. Several of them need paid accounts; CI cannot log in, and tests must
not depend on live services.

## Decision

Ship a generic HTML5 adapter (text tracks and `<track>`) plus one adapter per site above. Adapters
are tested in CI against recorded fixtures (subtitle payloads and minimal page markup, no media and
no personal data) served by a local fixture site. Before each release the owner runs a manual
checklist on the real sites with the owner's own accounts.

## Alternatives considered

Live e2e with real accounts (credentials, flakiness, terms of use); manual testing only.

## Consequences

Fixtures must be refreshed when a site changes; the `add-site-adapter` playbook covers it.
