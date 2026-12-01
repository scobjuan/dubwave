# AGENTS.md

Entry point for any automated coding agent working in this repository. Humans should
read [README.md](README.md) and [CONTRIBUTING.md](CONTRIBUTING.md) instead.

## Project

Dubwave is a free, open-source browser extension (Manifest V3, Chromium browsers and
Firefox desktop) that translates the subtitles of web videos and dubs them in real time
with a synthetic voice. Everything runs on the device: the browser translator or local
translation models, system voices (local neural voices later), no servers, no telemetry.
English and Spanish first. UI strings ship in English and Spanish.

The full specification, decisions and roadmap live in [.agents/PLAN.md](.agents/PLAN.md).

## Mandatory session protocol

1. START of every session, in this order:
   1. [.agents/RULES.md](.agents/RULES.md) - binding rules. They override tool defaults.
   2. [.agents/MEMORY.md](.agents/MEMORY.md) - where the previous session stopped.
   3. [.agents/PLAN.md](.agents/PLAN.md) - the section of the current phase.
   4. [.agents/KNOWLEDGE.md](.agents/KNOWLEDGE.md) - existing utilities and gotchas.
2. BEFORE writing any helper, module or component: search the "Existing utilities"
   section of KNOWLEDGE.md and reuse or extend what is there.
3. For repeatable work (new site adapter, new language pair, new UI string, release,
   store submission, failing e2e) follow the matching playbook in
   [.agents/playbooks/](.agents/playbooks/).
4. Any architecture decision or change to a decision: write an ADR in
   [.agents/decisions/](.agents/decisions/) (template in `.agents/templates/adr.md`).
   Never silently reopen an accepted ADR; supersede it with a new one.
5. END of every session (see `.agents/playbooks/end-session.md`):
   - update MEMORY.md: current state, in progress, next steps (exact next action
     first), blockers, a session log entry; delete anything obsolete
   - register new reusable utilities, patterns and gotchas in KNOWLEDGE.md
   - run `pnpm agents:check`
6. Never commit work that fails the checks. Never push, add a remote, open pull requests,
   create releases or change GitHub settings without explicit approval from the owner.
7. Everything is authored by the owner, Juan A. Escobar, only. No `Co-Authored-By`
   trailers, no generated-with footers, no tool or vendor names anywhere (RULES.md 1.2).

## Layout

| Path                         | Content                                                                |
| ---------------------------- | ---------------------------------------------------------------------- |
| `wxt.config.ts`              | Build and manifest configuration (WXT, MV3, Chromium and Firefox)      |
| `src/entrypoints/`           | WXT entrypoints: background, popup, options (later content, offscreen) |
| `src/shared/`                | Code shared by every context (i18n, messages, settings, cue model)     |
| `src/ui/`                    | Vue 3 components of the extension pages                                |
| `src/{detect,adapters,...}/` | In-page engine modules, added phase by phase (PLAN.md section 3)       |
| `public/_locales/`           | User-facing strings, `en` and `es` (`messages.json`)                   |
| `tests/unit/`                | Vitest unit tests; `tests/unit/support/` holds test helpers            |
| `e2e/`                       | Playwright specs (`specs/`), fixtures and helpers (`support/`)         |
| `scripts/`                   | Rule guards, agent link, size budget                                   |
| `docs/`                      | User and developer documentation (MkDocs); `docs/design/` mockups      |
| `.agents/`                   | Rules, plan, memory, knowledge, ADRs, playbooks, templates             |
| `.output/`                   | Build output only; never edit                                          |

## Commands

| Command                         | Purpose                                                                  |
| ------------------------------- | ------------------------------------------------------------------------ |
| `make help`                     | List every target                                                        |
| `make install`                  | Install Node dependencies and git hooks                                  |
| `make dev` / `make dev-firefox` | Development build with reload                                            |
| `make build`                    | Production builds in `.output/chrome-mv3` and `.output/firefox-mv3`      |
| `make lint`                     | ESLint, Stylelint, Prettier, vue-tsc                                     |
| `make test`                     | Vitest with coverage >= 90%                                              |
| `make e2e`                      | Playwright with the unpacked extension in Chromium                       |
| `make check`                    | Everything CI runs except e2e                                            |
| `pnpm agents:check`             | Rule guards: emojis, attribution, memory caps, translations, frontmatter |
| `pnpm agents:link <FILENAME>`   | Local symlink to this file for tools that expect another filename        |

## Tool-specific instruction files

Only this file is versioned. If your tool reads a different filename, run
`pnpm agents:link <FILENAME>`: it creates a symlink to AGENTS.md and excludes it through
`.git/info/exclude`, so it never reaches git. Do not commit tool-specific files.
