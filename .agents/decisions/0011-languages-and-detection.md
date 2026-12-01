---
id: 0011
title: Language pairs, detection and interface languages
status: accepted
date: 2026-11-30
---

# 0011. Language pairs, detection and interface languages

## Context

The first pairs are English to Spanish and Spanish to English; more pairs come later. Users should
not have to pick the source language.

## Decision

The source language comes from the declared track language, or from on-device language detection
when it is missing. The target defaults to the browser language and can be changed. The interface
ships in English and Spanish with the browser i18n API (`public/_locales/`). Language pairs are
data, so new pairs need no code changes in the pipeline.

## Alternatives considered

Always ask the user for both languages.

## Consequences

The `add-language-pair` playbook lists what a new pair needs (translation availability, voices,
tests).
