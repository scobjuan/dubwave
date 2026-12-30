# Architecture decision records

One decision per file. Never edit an accepted ADR to change its decision: write a new one with `status: superseded-by NNNN` on the old one. Template: `.agents/templates/adr.md`.

| ADR                                                    | Title                                                                              | Status             |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------- | ------------------ |
| [0001](0001-browser-support.md)                        | Support Chromium browsers and Firefox desktop with one MV3 codebase                | accepted           |
| [0002](0002-distribution-channels.md)                  | Publish on Chrome Web Store, Firefox Add-ons and Edge Add-ons                      | accepted           |
| [0003](0003-subtitles-first.md)                        | Work from existing subtitles first; speech recognition later                       | accepted           |
| [0004](0004-on-device-hybrid-translation.md)           | Hybrid on-device translation                                                       | accepted           |
| [0005](0005-speech-engines.md)                         | System voices by default, local neural voices later                                | accepted           |
| [0006](0006-audio-ducking.md)                          | Duck the original audio while the dub speaks                                       | accepted           |
| [0007](0007-dub-sync-strategy.md)                      | Fit speech to the cue by speeding up, never pause the video                        | accepted           |
| [0008](0008-own-subtitle-overlay.md)                   | Own subtitle overlay with optional dual mode                                       | accepted           |
| [0009](0009-mvp-sites-and-fixtures.md)                 | MVP sites and fixture-based adapter tests                                          | accepted           |
| [0010](0010-activation-model.md)                       | Floating button, per-site rules, popup and shortcut                                | superseded-by 0024 |
| [0011](0011-languages-and-detection.md)                | Language pairs, detection and interface languages                                  | accepted           |
| [0012](0012-design-phase-first.md)                     | Design phase before user interface code                                            | accepted           |
| [0013](0013-wxt-vue-framework-free-content.md)         | WXT build, Vue 3 pages and framework-free in-page code                             | accepted           |
| [0014](0014-name-and-license.md)                       | Name Dubwave and license GPLv3+                                                    | accepted           |
| [0015](0015-mkdocs-documentation.md)                   | Documentation with MkDocs Material and a bilingual privacy policy                  | accepted           |
| [0016](0016-accessibility.md)                          | WCAG 2.2 AA accessibility                                                          | accepted           |
| [0017](0017-privacy-and-permissions.md)                | No telemetry, minimal permissions                                                  | accepted           |
| [0018](0018-agent-agnostic-workflow.md)                | Agent-agnostic development workflow                                                | accepted           |
| [0019](0019-testing-and-coverage-gates.md)             | Testing stack and blocking coverage gates                                          | accepted           |
| [0020](0020-trunk-based-release-please.md)             | Trunk-based flow, release-please, local-only repository for now                    | accepted           |
| [0021](0021-content-script-scope.md)                   | Site access granted by the user, with one-click access to all sites                | accepted           |
| [0022](0022-dependabot-rule-exception.md)              | Dependabot pull requests are exempt from the authorship rules                      | accepted           |
| [0023](0023-design-tokens-themes-and-fonts.md)         | Design tokens, themes, bundled fonts and the two-voices mark                       | accepted           |
| [0024](0024-activation-model-shortcut.md)              | Floating button, per-site rules, popup and the Alt+Shift+U shortcut                | accepted           |
| [0025](0025-top-layer-for-video-element-fullscreen.md) | Draw the layer in the top layer when the video element is fullscreen               | accepted           |
| [0026](0026-firefox-theme-icons.md)                    | Theme-specific toolbar icons in Firefox                                            | accepted           |
| [0027](0027-translator-api-reachability.md)            | Where the browser Translator API runs and how its models are downloaded            | accepted           |
| [0028](0028-bergamot-models-and-engine.md)             | Bergamot model source, license, size and engine build                              | superseded-by 0039 |
| [0029](0029-wasm-content-security-policy.md)           | Allow WebAssembly compilation in extension pages                                   | accepted           |
| [0030](0030-translation-cache.md)                      | Translation cache in the host, keyed by a hash of pair and text                    | accepted           |
| [0031](0031-system-speech-engine.md)                   | System voices speak in the content script, on-device voices only                   | accepted           |
| [0032](0032-dub-scheduler.md)                          | Dub scheduler timing, late lines, calibration and mode                             | accepted           |
| [0033](0033-site-adapters-and-youtube.md)              | Site adapter registry and YouTube subtitles from the player's requests             | accepted           |
| [0034](0034-translator-download-window.md)             | Browser translator models download from a Dubwave window                           | accepted           |
| [0035](0035-dub-never-drops-lines.md)                  | The dub never drops a late line; it joins and speeds up to catch up                | accepted           |
| [0036](0036-stuck-engine-recovery.md)                  | Time limits and recovery for stuck translators and voices                          | accepted           |
| [0037](0037-brave-uses-own-translator.md)              | Brave translates with Dubwave's own engine, not the browser Translator API         | accepted           |
| [0038](0038-download-liveness-and-fallback.md)         | Downloads show they are alive, stop when stalled, and fall back to Dubwave's model | accepted           |
| [0039](0039-chromium-model-source.md)                  | Chromium builds download Bergamot models from Mozilla's bucket                     | accepted           |
| [0040](0040-vimeo-adapter.md)                          | Vimeo subtitles from the player's track list, read through a detached track        | accepted           |
| [0041](0041-floating-button-avoids-player-controls.md) | The floating button keeps clear of the player's own buttons                        | accepted           |
| [0042](0042-read-picked-target-subtitles.md)           | The voice reads subtitles the viewer picked in the target language                 | accepted           |
| [0043](0043-coursera-through-text-tracks.md)           | Coursera works through the generic text track adapter                              | accepted           |
| [0044](0044-udemy-adapter.md)                          | Udemy subtitles from the player's own list of files                                | accepted           |
| [0045](0045-keyboard-order-of-the-layer.md)            | The layer comes just before the player's controls in the keyboard order            | accepted           |
| [0046](0046-main-thread-budget.md)                     | In-page work has a main-thread budget, and repeated work paces itself              | accepted           |
