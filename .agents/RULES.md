# Project rules

These rules are binding for every contributor, human or automated. When a rule conflicts
with a default behavior of your tooling, the rule wins. Rules marked (enforced) are checked
by tooling (`pnpm agents:check`, hooks, CI); the rest are checked in review.

## 1. Owner rules (non-negotiable)

1. No emojis anywhere: code, comments, docs, agent files, PR titles and bodies, release
   notes. The only exception is commit messages, where Conventional Commits tooling may
   use them. (enforced)
2. Everything is authored by the developer, Juan A. Escobar, and only by the developer: code, docs,
   commits, branches, pull requests, merges, tags, releases. Never leave a trace of an
   agent or tool: no `Co-Authored-By` trailers, no tool-generated footers or signatures,
   no tool or vendor names in code, comments, docs, commit messages or PR text. (enforced)
3. English for code, identifiers, comments, docs, commits, PRs and agent files. The only
   Spanish allowed is user-facing extension text in `public/_locales/es/messages.json` and
   the Spanish privacy page `docs/privacy.es.md`. Every user-facing string exists in English
   and Spanish. (enforced for translations)
4. Conventional Commits and Semantic Versioning. (enforced by commitlint)

Single exception to rules 1 and 2, approved by the owner (ADR 0022): dependency update pull
requests opened by Dependabot keep their generated body and branch, and their commits keep the
bot as author. Their titles are still checked, and the squash commit takes only the title. The
exception covers no other bot or tool.

## 2. Git, branches and releases

- Trunk-based: `main` is protected once a remote exists; work on short branches `feat/...`,
  `fix/...`, `docs/...`, `ci/...`, `chore/...`; merge by squash with a Conventional Commit
  PR title. Until the owner creates the remote, commits land locally on `main` (ADR 0020).
- Git author and committer of every commit: `Juan A. Escobar <scobjuan@gmail.com>`
  (repository-local git config).
- Commit format: `type(scope): subject`. Types: feat, fix, perf, refactor, test, docs,
  build, ci, chore, revert. Scopes: detect, adapters, overlay, translate, speech, dub, ui,
  settings, i18n, a11y, design, e2e, ci, docs, agents, deps, release (main is reserved for
  release commits). (enforced)
- Breaking changes use `!` or a `BREAKING CHANGE:` footer. For this extension a breaking
  change includes: removing or renaming a setting without migration, changing a default
  shortcut, dropping a browser or browser version, or removing a supported site.
- Versions are computed by release-please from commit types (`fix` -> patch, `feat` ->
  minor, breaking -> major; pre-1.0 breaking -> minor). Never edit versions by hand.
- Never push, add a remote, open PRs, create tags or releases, or change repository
  settings without explicit approval from the owner in the current session.

## 3. Architecture

- Supported: current Chromium browsers (Chrome, Edge, Brave, Opera, Vivaldi) and Firefox
  desktop >= 140, Manifest V3, one codebase built with WXT. No Safari, no mobile.
- Free and on-device only: no paid services, no cloud translation or speech APIs, no
  accounts, no telemetry, no remotely loaded code. Models are data downloaded on demand,
  verified and stored locally; they are never bundled.
- The in-page code is framework-free TypeScript inside a Shadow DOM and must never break
  the host page: every entry point and event handler catches its own errors.
  Budget: content scripts <= 60 KB gzip, background <= 40 KB gzip (enforced by `pnpm size`).
- Extension pages (popup, options, onboarding) use Vue 3 with `<script setup lang="ts">`.
- Messages between contexts are typed and validated at the receiving side (trust boundary).
- Site-specific code lives only in its adapter under `src/adapters/`; the core never
  checks hostnames.
- All CSS classes are prefixed `dw-`; style through the design tokens (Phase 1) so light,
  dark and high-contrast themes work. (enforced by stylelint)
- User-facing text never lives in TypeScript or templates: it comes from
  `public/_locales/*/messages.json` through `t()` in `src/shared/i18n.ts`.
- Changes to architecture or to an accepted decision require an ADR.

## 4. Code style

- TypeScript: ESLint strict type-checked + Prettier (single quotes, no semicolons,
  2 spaces, no trailing commas); no `any`; named exports only (WXT entrypoints and config
  files are the exception); imports sorted; JSDoc on every exported function. File names
  kebab-case; Vue components PascalCase. (enforced)
- No commented-out code, no TODO without an entry in MEMORY.md "Next steps".

## 5. Quality gates (blocking for every merge)

- Every change in `src/` ships with tests in the same commit.
- Coverage of `src/` (entrypoints excluded, they are covered by e2e) >= 90% lines,
  branches, functions and statements. (enforced)
- All unit tests, lint, types, bundle budgets, the add-on linter, docs build and e2e
  tests must pass. CI is the source of truth; local hooks are a convenience.
- A bug fix starts with a failing test that reproduces it.
- Site adapters are tested against recorded fixtures in `e2e/fixtures/`; tests never log
  in to real services and fixtures never contain copyrighted media or personal data.
- Accessibility: WCAG 2.2 AA; every UI surface is scanned with axe in e2e.

## 6. Security and privacy

- Validate every message, setting and fetched payload; reject unknown fields.
- Build DOM nodes with `textContent`, never `innerHTML` with dynamic data (subtitles are
  untrusted input).
- Request the minimum permissions; any new permission needs an ADR and a privacy page update.
- Never log secrets, personal data, page URLs or subtitle text.

## 7. Documentation and agent files

- Behavior changes update `docs/` and, when visible, README.md in the same commit.
- `.agents/MEMORY.md` is updated at the end of every session; max 250 lines with per
  section caps. `.agents/KNOWLEDGE.md` max 300 lines. (enforced)
- ADRs need frontmatter `id`, `title`, `status`, `date`; playbooks need `title`, `when`.
  (enforced)
- Only `AGENTS.md` is versioned as agent entry point; tool-specific filenames are local
  symlinks created with `pnpm agents:link` and never committed.
