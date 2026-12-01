---
id: 0020
title: Trunk-based flow, release-please, local-only repository for now
status: accepted
date: 2026-11-30
---

# 0020. Trunk-based flow, release-please, local-only repository for now

## Context

The owner wants Conventional Commits and SemVer as in the owner's other projects, and decided to keep the
repository local until the owner creates the remote.

## Decision

Commits land locally on `main` until the owner adds a remote; after that, short branches and squash-
merged pull requests into a protected `main`. release-please (release type `node`, `bump-minor-pre-
major`, token of the owner) computes versions, the changelog and GitHub releases; the first release
is forced to 0.1.0 with `Release-As`. Workflows are committed now and run once the remote exists.

## Alternatives considered

Manual versioning; pushing to a remote from the start.

## Consequences

No Dependabot configuration until the owner decides how bot pull requests fit the authorship rule
(open question in MEMORY).
