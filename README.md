# Dubwave

Translated subtitles and live dubbing for web videos, processed on your device.

Dubwave is a free, open-source browser extension. It reads the subtitles of a video,
translates them on your device and reads them aloud with a synthetic voice in sync with
the video, lowering the original audio while it speaks. No account, no server, no
tracking.

> Status: early development (Phase 5 of the roadmap: site adapters, YouTube, Vimeo, Coursera and Udemy so far; subtitles are translated on the device and read aloud with a system voice while the original audio is lowered). Not yet published in the stores.

## Highlights

- Chrome, Edge, Brave, Opera, Vivaldi and Firefox on desktop.
- English to Spanish and Spanish to English first; more language pairs later.
- Any HTML5 video with subtitles, plus YouTube, Vimeo, Coursera, Udemy, Netflix,
  Prime Video and Disney+.
- Translated-only or dual subtitles, configurable style, works in fullscreen.
- Keyboard accessible, WCAG 2.2 AA, interface in English and Spanish.

## Development

```sh
make install   # dependencies and git hooks
make dev       # development build with reload in Chromium (make dev-firefox for Firefox)
make check     # lint, types, unit tests, budgets, add-on lint, docs, workflow lint
make e2e       # Playwright with the unpacked extension
```

Documentation: [docs/](docs/index.md) (published at https://scobjuan.github.io/dubwave/).
Contributing: [CONTRIBUTING.md](CONTRIBUTING.md). Security: [SECURITY.md](SECURITY.md).
Privacy: [docs/privacy.md](docs/privacy.md).

## License

GPL-3.0-or-later. Copyright 2026 Juan A. Escobar.
