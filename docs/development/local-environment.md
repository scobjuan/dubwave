# Local environment

Requirements: Node 24, pnpm 12, podman (documentation build and workflow lint only).

| Command            | Purpose                                                     |
| ------------------ | ----------------------------------------------------------- |
| `make install`     | Install dependencies and git hooks                          |
| `make dev`         | Development build with reload in Chromium                   |
| `make dev-firefox` | Development build with reload in Firefox                    |
| `make build`       | Production builds in `.output/chrome-mv3` and `firefox-mv3` |
| `make check`       | Everything CI runs except e2e                               |
| `make e2e`         | Playwright with the unpacked extension in Chromium          |
| `make docs-serve`  | Documentation on http://localhost:8000                      |

Run `pnpm exec playwright install chromium` once before the first e2e run.
