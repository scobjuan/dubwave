---
id: 0015
title: Documentation with MkDocs Material and a bilingual privacy policy
status: accepted
date: 2026-11-30
---

# 0015. Documentation with MkDocs Material and a bilingual privacy policy

## Context

Stores require a public privacy policy URL because the extension reads pages and media. The owner
uses MkDocs Material on GitHub Pages in ticketboost.

## Decision

Markdown in `docs/`, built with MkDocs Material (`--strict`) and deployed to GitHub Pages on release
once a remote exists. The privacy policy is published in English (`privacy.md`) and Spanish
(`privacy.es.md`). Mockups in `docs/design/` are excluded from the site.

## Alternatives considered

README and a PRIVACY.md file only.

## Consequences

Behavior changes update the docs in the same commit.
