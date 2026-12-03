# Local environment

Requirements: Node 24, pnpm 12, podman (documentation build and workflow lint only).

| Command            | Purpose                                                     |
| ------------------ | ----------------------------------------------------------- |
| `make install`     | Install dependencies and git hooks                          |
| `make dev`         | Development build with reload in Chromium                   |
| `make dev-firefox` | Development build with reload in Firefox                    |
| `make run-firefox` | Firefox with the production build as a temporary add-on     |
| `make fixtures`    | Fixture site for manual tests on http://127.0.0.1:4310      |
| `make build`       | Production builds in `.output/chrome-mv3` and `firefox-mv3` |
| `make check`       | Everything CI runs except e2e                               |
| `make e2e`         | Playwright with the unpacked extension in Chromium          |
| `make docs-serve`  | Documentation on http://localhost:8000                      |

Run `pnpm exec playwright install chromium` once before the first e2e run.

## Manual check

1. `make fixtures` serves pages with a plain video, a custom player with sound (a beep and the
   line number in the picture mark each subtitle, to check timing), a player in a shadow root
   and an embedded frame.
2. Load the build (see Installation), open the fixture site, allow the site from the popup and
   use the button on the video, the popup switch or the shortcut.
3. On the custom player, try both fullscreen buttons: both keep the Dubwave layer with its
   styles and the floating button (a fullscreen `<video>` element gets it through the top layer).
