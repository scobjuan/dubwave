# Contributing to Dubwave

Thank you for helping. This guide covers everything needed to get a change merged.

## Before you start

- For new features or changes of behavior, open an issue first so the scope can be agreed.
- Read [.agents/RULES.md](.agents/RULES.md): the project rules apply to every contributor.
- Be kind; see the [Code of Conduct](CODE_OF_CONDUCT.md).

## Set up

Follow [docs/development/local-environment.md](docs/development/local-environment.md):
`make install`, `make build`, then load `.output/chrome-mv3` or `.output/firefox-mv3`.

## Making a change

1. Branch from `main`: `feat/<topic>`, `fix/<topic>`, `docs/<topic>`.
2. Write the code and its tests (Vitest, Playwright as relevant).
3. Every user-facing string lives in `public/_locales/en/messages.json` and
   `public/_locales/es/messages.json`.
4. Update `docs/` when behavior changes.
5. Run `make check` and `make e2e`.

## Commits and pull requests

- [Conventional Commits](https://www.conventionalcommits.org):
  `type(scope): subject`, for example `feat(overlay): add dual subtitle mode`.
  Types: feat, fix, perf, refactor, test, docs, build, ci, chore, revert.
  Scopes: detect, adapters, overlay, translate, speech, dub, ui, settings, i18n, a11y,
  design, e2e, ci, docs, agents, deps, release.
- The pull request title is also a Conventional Commit: it becomes the squash commit.
- Breaking changes (setting removed or renamed, default shortcut changed, browser version
  dropped) use `!` and describe the migration.
- Do not add tool attribution trailers or signatures, and no emojis outside commit messages.
- Git hooks run lint, rule guards and commitlint; CI runs the full suite and must be green.

## Style

- TypeScript strict, ESLint + Prettier (single quotes, no semicolons), named exports,
  JSDoc on exported functions. Vue 3 single-file components with `<script setup>`.
- English for code, comments, docs and commits.

## Releases

Maintainers merge the release pull request opened by release-please; versions follow
[Semantic Versioning](https://semver.org). See
[docs/development/ci-cd.md](docs/development/ci-cd.md).
