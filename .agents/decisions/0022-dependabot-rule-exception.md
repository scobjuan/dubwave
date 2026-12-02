---
id: 0022
title: Dependabot pull requests are exempt from the authorship rules
status: accepted
date: 2026-12-02
---

# 0022. Dependabot pull requests are exempt from the authorship rules

## Context

ADR 0020 left Dependabot unconfigured until the owner decided how bot pull requests fit owner
rules 1 and 2. Dependabot opens pull requests under its own account, and their bodies quote upstream
release notes that contain emojis and names the guards reject. The owner wants automatic dependency
updates, with the same exception as in the owner's other project.

## Decision

Dependabot pull requests are the single exception to owner rules 1 and 2:

- `.github/dependabot.yml` updates npm packages (development dependencies grouped, 7-day cooldown,
  prefix `chore(deps)`) and GitHub Actions (prefix `ci(deps)`) weekly. TypeScript minor and major
  updates are ignored while typescript-eslint limits it.
- CI checks only the title of a pull request whose author is `dependabot[bot]`; the body is not
  checked. The condition uses the pull request author, not the actor that triggered the run.
- Its branches and commits keep the bot as author.
- Every other check still applies: tree guards, commitlint on commits and title, tests and e2e.
- They are merged by squash with the repository's blank squash message, so only the title reaches
  `main` and the quoted release notes do not.

## Alternatives considered

- No Dependabot, manual updates: no automatic notice of new versions.
- Reapply each update on an owner branch: repeated manual work every week.
- Disable the pull request text check for everyone: weakens the rules for all contributors.

## Consequences

Resolves the open question recorded in ADR 0020. Nothing runs until the remote exists. Dependency
updates can be merged once CI passes; the history of `main` shows the bot for those changes. An
update that needs extra work (a peer dependency limit, a Playwright version) is handled in the same
pull request.
