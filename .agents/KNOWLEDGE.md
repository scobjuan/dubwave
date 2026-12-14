# Project knowledge (max 300 lines)

Reusable building blocks and hard-won lessons. Read the utilities section before writing
any helper; register every new reusable piece here in the same session. Remove entries
that become false. Format: `path` `signature` - purpose.

## Existing utilities - USE, do not duplicate

### Source (src)

- `shared/i18n.ts` `t(key: MessageKey, substitutions?)`, `localizePage(doc, titleKey)`, type `MessageKey` - user-facing strings from `public/_locales/`; falls back to the key; `MessageKey` is derived from the English catalog.
- `ui/popup/PopupApp.vue`, `ui/options/OptionsApp.vue` - extension page roots mounted by `entrypoints/*/main.ts`.
- `env.d.ts` - `*.vue` module shim for the type-aware linter.
- `shared/design/tokens.css` - design tokens `--dw-*` for `:root` and `:host`; colors are `light-dark()`, themes via `data-theme` (ADR 0023). Never hard-code a color in a component.
- `ui/styles/base.css` - imported by every extension page `main.ts`: tokens, bundled fonts (Latin subsets), page colors, focus ring.
- `ui/components/DwMark.vue` `<DwMark :size>` - the two-voices mark, themed through tokens, `aria-hidden`.
- `shared/settings.ts` `parseSettings`, `loadSettings`, `saveSettings`, `watchSettings(cb)`, `isAlwaysOn`, `withAlwaysOn`, `DEFAULT_SETTINGS` - the only way to read or write settings (`storage.sync`, validated, unknown fields dropped).
- `shared/sites.ts` `hostOf(url)`, `isValidHost`, `parseSiteInput`, `siteOrigin(host)`, `ALL_SITES` - hosts and permission patterns.
- `shared/cue.ts` `Cue`, `cleanCueText(raw)`, `joinActiveCues(cues)`, `orderedCues(cues)`, `sampleLines(texts, limit)` - normalized cue model; cue text is untrusted, render with `textContent`.
- `shared/frame-api.ts` `FrameApi` (`globalThis.__dubwave` in the isolated world), `parseFrameStatus`, `aggregateStatus` - per-frame state for the popup and background; `FRAME_CHANGED`, `isFrameChanged` - notice a frame sends (`runtime.sendMessage`) on every state change so an open popup re-reads the tab.
- `shared/tab-control.ts` `readTabStatus`, `ensureInjected`, `setTabActive`, `toggleTab`, `CONTENT_SCRIPT_FILE` - drive a tab through `scripting.executeScript` (all frames, top frame fallback).
- `detect/video-finder.ts` `VideoFinder(doc, onChange)` - videos in the page and open shadow roots, batched rescans on mutations.
- `adapters/source.ts` `SubtitleSource` (`available`, `start`, `stop`, `sample`, `upcoming`), `SubtitleUpdate`, `UpdateFn`, `SiteAdapter` (`id`, `matches(video, url)`, `create`); `adapters/registry.ts` `createSource(video, onUpdate, adapters)`, `SITE_ADAPTERS` - the controller gets every video's source here: first matching site adapter, else `TextTrackSource` (ADR 0033).
- `adapters/text-track-source.ts` `TextTrackSource(video, onUpdate)`, `activeCues(track)` - generic HTML5 adapter; hides the native track and restores modes on stop; updates carry the active `cues` and `track` (identity); `sample(limit)` reads the loaded lines (re-emits on `<track>` `load`); `upcoming(from, to)` lists the cues overlapping a window.
- `translate/lookahead.ts` `Lookahead(translate, onTranslated, timers)` (`setPair`, `want(texts)` nearest first, `get(text)`, `resume()`, `state`: idle, translating, unavailable, retrying), `LOOKAHEAD_S`, `BATCH_LINES`, `RETRY_MS`, `MAX_RETRY_MS`, `TranslateFn` - per-video translation ahead of playback, in memory per pair; `translate/client.ts` `translateLines(pair, texts)` sends a batch.
- `translate/cache.ts` `TranslationCache` (`getMany`, `putMany`, `clear`), `IndexedDbTranslationCache(factory, now, limit)` (`stats()` lines and approximate bytes) (db `dubwave-translations`, oldest written pruned past `MAX_ENTRIES` plus `PRUNE_SHARE`), `cacheKey(pair, text)` (SHA-256, no source text stored) - ADR 0030; `background/translation.ts` `fromPrivateWindow(sender)` (`sender.tab.incognito`; forwarded as `privateWindow`, only on `HOST_TRANSLATE`).
- Storage (ADR 0030): `translate/messages.ts` `STORAGE`, `HOST_STORAGE`, `parseStorageRequest`, `parseStorageResponse` (`info`, `clear`, `remove`), `StorageInfo`; `TranslationHost.storage(raw, type)`; engines' optional `storedModels()`/`remove(pair)`; `translate/client.ts` `askStorage(action)`; `background/translation.ts` `routeStorage`, `fromExtensionPage(sender)` (extension pages only).
- `ui/pair-list.ts` `PairList(deps, onChange, pairs)` (`refresh`, `row(pair)`, `info`, `download` from the click, `cancel`, `remove`, `clear`), `PairRow`, `rowOf`, `describeRow(row, pair, language)` (`RowView`), `pairsOf(languages)`; `ui/options/TranslationPairs.vue` renders it from a `shallowRef` snapshot.
- `translate/language-detection.ts` `SourceLanguage(detect, onChange)` (`update(tag, sample)`, `reset()`, `language`), `declaredLanguage(tag)` (drops `und`/`zxx`/`mul`/`mis`), `detectLanguage(lines, detect)`, `DetectFn`, `MIN_LINES`, `MIN_CHARS`, `MAX_LINES` - source language per track (ADR 0027); the controller passes `browser.i18n.detectLanguage`.
- `overlay/layer.ts` `Layer`, `createMark(doc)` - shadow-root layer per video (subtitles, floating button, fullscreen, idle hide).
- `overlay/native-fallback.ts` `NativeFallback(video)` - Dubwave's own native text track, used only while the `<video>` element itself is fullscreen and the top layer is unavailable (ADR 0025); `shared/own-tracks.ts` `markOwnTrack`, `isOwnTrack` - sources must skip Dubwave's tracks.
- `content/controller.ts` `Controller` and `content/start.ts` `startDubwave(win)`, `topHost(win)` - per-frame engine and its safe start.
- `background/registration.ts` `syncContentScripts()`, `grantedOrigins()` and `background/commands.ts` `handleCommand`, `TOGGLE_COMMAND`.
- `translate/engine.ts` `TranslationEngine` (optional `downloadSize`/`download` = downloads inside the host), `LanguagePair`, `Availability`, `DownloadProgress` (`download` bytes, then `check`); `translate/fake-engine.ts` `FakeEngine(stepMs)` (`[target] line`, e2e build only; `es` = page download, `fr` = host download of `FAKE_HOST_BYTES`); `translate/host.ts` `TranslationHost(engines, cache?).handle(raw, type, privateWindow?)` (cache first, engine for the misses, engine `CACHE_ENGINE` when all cached), `createHost()` (build engines + IndexedDB cache), `.download(raw, type)` (one job per pair: start/status/cancel), `defaultEngines()` (browser, then Bergamot); `translate/host-listener.ts` `hostListener(host)` (offscreen side).
- `translate/browser-engine.ts` `BrowserTranslatorEngine` (id `browser`, default engine of production builds), `downloadPair(pair, onProgress, options)` (call from a click handler, ADR 0027), `translatorApi()`, `toAvailability()`.
- `translate/messages.ts` `TRANSLATE`, `HOST_TRANSLATE`, `AVAILABILITY`, `HOST_AVAILABILITY`, `parsePair`, `parseTranslateRequest`, `parseTranslateResponse`, `parseAvailabilityRequest`, `parseAvailabilityResponse` (with `download?: DownloadPlan`, `page` or `host` + bytes), `DOWNLOAD`, `HOST_DOWNLOAD`, `parseDownloadRequest`, `parseDownloadResponse` (`DownloadStatus`), `MAX_BATCH`, `MAX_TEXT` - the only way to ask for a translation, an availability or a host download; `background/translation.ts` `onTranslationMessage` (all three types), `routeTranslate`, `routeAvailability`, `routeDownload`, `ensureOffscreen`, `hasOffscreen` (ADR 0027); `TranslationHost.availability(raw, type)` - best answer among engines.
- `translate/bergamot/`: `engine-files.ts` `ENGINE_FILES` (pinned glue and WASM in `public/bergamot/`), `WORKER_PATH`; `runtime.ts` `BergamotRuntime` (one pair loaded, `load`/`translate`/`unload`), `modelConfig`, `gemmPrecision`, `ModelFiles`; `protocol.ts` `parseWorkerRequest`, `parseWorkerResponse`; `worker-handler.ts` `createWorkerHandler(start)`; `load-engine.ts` `startEngine(scope)`; `worker-client.ts` `EngineWorkerClient(create)`; `engine.ts` `BergamotEngine(models, worker)` with the `ModelSource` interface (implemented by the model manager). Worker entrypoint `entrypoints/bergamot-worker.ts` (unlisted script, IIFE, `/bergamot-worker.js`).
- `translate/bergamot/models.ts` `MODELS` (pinned en-es and es-en v3.0), `MODEL_CDN`, `FILE_KINDS`, `findModel(pair)`, `precisionOf(model)`; `file-store.ts` `FileStore`, `IndexedDbFileStore` (db `dubwave-models`, key = compressed SHA-256); `model-manager.ts` `ModelManager(store, deps, models)` (`supports`, `isStored`, `read`, `missingBytes`, `stored()`, `remove(pair)` keeps files another stored pair uses, `download(pair, onProgress, signal)`: all bytes first, then the `check` phase verifies and stores), `ModelDownloadError.reason` (`network`, `integrity`, `storage`, `aborted`), `sha256Hex`, `DEFAULT_DEPS`.
- `translate/messages.ts` also exports `isPlain`, `hasOnlyKeys`, `isLine` for validators.
- `translate/client.ts` `askAvailability(pair)` - content-side question to the host, answer validated; `hostDownload(pair, onProgress, signal, wait)` - starts or joins a host download and polls it every `POLL_MS`, rejects with `HostDownloadError.reason` (`failed`, `cancelled`).
- `translate/bergamot/create.ts` `createBergamotEngine(openWorker)`, `openEngineWorker()` - production Bergamot engine (IndexedDB store + worker, opened lazily).
- `shared/languages.ts` `TARGET_LANGUAGES`, `AUTO_TARGET`, `primaryLanguage(tag)`, `resolveTarget(setting, uiLanguage)`, `languageName(tag, displayLanguage)` (capitalized), `languageNameInText` (as it reads mid-sentence), `targetLanguagesInText(displayLanguage)` ("English and Spanish", `Intl.ListFormat`) - target setting and language names (`Intl.DisplayNames`).
- `overlay/download-card.ts` `DownloadCard` (`layer.card`), `CardState`, `READY_MS` - model download card of the layer; `content/download-offer.ts` `DownloadOffer(card, deps, onReady, onUnavailable)` - per-video offer: asks once per pair, "Not now" per pair until reload, download from the click handler following the plan, `cancel()`; `shared/format.ts` `formatMegabytes(bytes, language, decimals)` (10^6 bytes); `translate/download.ts` `downloadByPlan` (page vs host), `DownloadFn`.
- `content/notices.ts` `Notices(card, uiLanguage)` - the video notices (`CardState` kind `notice`: `unavailable`, `unknown`, `paused`; `NOTICE_MS` 8 s): `unavailable(pair)`, `unknownLanguage()`, `translator(pair, failures)` (paused at `PAUSE_AFTER` = 3, hidden when lines come back); once per key, only while the card is hidden, so the download card wins. Inputs: `Lookahead.failures` (failed batches in a row; `onTranslated` also fires on a failure), `SourceLanguage.gaveUp` (its `onChange(null)` fires when it gives up). The e2e fake engine has no translator for Japanese (`FAKE_UNAVAILABLE_SOURCE`, fixture `japanese.html`).
- `speech/engine.ts` `SpeechEngine` (`voices(lang)`, `speak(text, { voice, lang, rate })` resolves with the spoken ms, `cancel()`), `VoiceInfo`, `SpeechError.reason` (`interrupted`, `not-allowed`, `no-voice`, `failed`); `speech/system-engine.ts` `SystemSpeechEngine(deps)`, `systemSpeechEngine(win)` (null without `speechSynthesis`) - ADR 0031: local voices only, one line at a time, watchdog `WATCHDOG_BASE_MS` + `WATCHDOG_MS_PER_CHAR` per char / rate.
- `dub/scheduler.ts` `DubScheduler(deps)` (`setVoice(voice | null)`, `tick()`, `pause()`, `seek()`, `stop()`, `isSpeaking`, `estimate`; deps: `clock` (the video), lazy `engine`, `lines(from, to)` translated `DubLine`s, `timers`, `onFailure`, `onSpeaking` for ducking), `SpeechEstimate` (calibrated ms per char), `fitRate(estimate, available, playbackRate)` - ADR 0032; `speech/system-engine.ts` `lazySystemSpeechEngine(win)` (engine on first use); `Notices.voiceBlocked()`, `noVoice(language)` (card notices `voice-blocked`, `no-voice`).
- `dub/ducking.ts` `Ducking(media, timers, level)` (`speaking(bool)`, `setLevel(percent)`, `restore()`, `ducked`; `RELEASE_MS` 300) - ADR 0006, driven by `DubScheduler` `onSpeaking`; settings `duckLevel` (percent, default 15, 0 mutes).
- `speech/voice-groups.ts` `splitVoiceName(name)` (`Voice+Variant`), `compareVoices` (default first, by voice ignoring punctuation, standard before variants; the engine sorts with it too), `groupVoices(voices)` (`VoiceGroup` with `choices`), `pickVoice(groups, id)` (stored voice or the first); `ui/voice-picker.ts` `pageSpeechEngine()`, `loadVoiceGroups`, `testVoice`, `voiceSample(language)` (from that language's `_locales` catalog), `VOICES_HELP_URL`; `ui/components/DwVoicePicker.vue` (voice list, variant list when the voice has variants, optional "Test voice"; emits `choose`).
- `shared/settings.ts` also `mode` (`DubMode`: subtitles, dub, both; default both), `voices` (`VoiceSettings`, id per target language), `withVoice(settings, language, id)`; `shared/languages.ts` `TargetLanguage`, `isTargetLanguage(tag)`.
- `ui/composables/use-settings.ts` `useSettings(doc)` - reactive settings for Vue pages, applies the theme; `ui/site-access.ts` permission helpers; `ui/components/DwSwitch.vue`, `DwSegmented.vue` - accessible switch and radio group.

### Tests and e2e

- `tests/unit/support/i18n.ts` `mockI18n(locale = 'en')` - mocks `browser.i18n` with the real catalogs (restore with `vi.restoreAllMocks()`).
- `tests/unit/support/bergamot.ts` `fakeBergamot({ drop })`, `fakeFiles()` - fake Bergamot module (`<target>(line)`) with a log of memory, models, batches and frees.
- `tests/unit/support/contrast.ts` `parseColor`, `blend`, `contrastRatio` - WCAG contrast math; `tests/unit/design-tokens.test.ts` uses it to check every theme.
- `tests/unit/support/media.ts` `FakeTrack`, `FakeTrackList`, `makeVideo(doc, tracks, rect)`, `cue(text)` - media doubles (happy-dom has no text tracks).
- `e2e/support/extension.ts` also exports `background` (service worker, after the content script is registered), `SITE` and `WorkerGlobal` (type `chrome` inside `background.evaluate`).
- `e2e/site/spanish.html` + `sync.es.vtt` - Spanish track; the e2e `FakeEngine` reports Spanish pairs `downloadable`, so the download card shows. `e2e/specs/download-card.spec.ts` stubs `globalThis.Translator` in the isolated world with `executeScript`. `e2e/site/undeclared.html` has the Spanish track without `srclang` (`e2e/specs/language-detection.spec.ts`: real detector, no playback). `e2e/site/french.html` reuses `sync.vtt` as `srclang="fr"`: the fake engine downloads it in the host (`e2e/specs/host-download.spec.ts`: size, MB, Cancel, check, axe).
- `e2e/specs/lookahead.spec.ts`: target Spanish through `storage.sync`, the fake engine's `[es] ` prefix shows the translated line under the original; the service worker reads the offscreen host's IndexedDB (same extension origin) to check the cache.
- `e2e/site/` fixture pages and `e2e/support/serve-site.mjs` (port 4310, byte ranges; `make fixtures`). `player.html` + `sync.webm`/`sync.vtt`: timing sample with a beep and the line number burned in at each cue start, and buttons for player and video-element fullscreen.
- `make run-firefox` - Firefox with the production build as a temporary add-on (web-ext run).
- `e2e/support/extension.ts` `test` (fixtures `context`, `extensionId`), `expect`, `EXTENSION_PATH` - persistent Chromium with the unpacked build.

### Scripts and tools

- `scripts/agents-check.mjs` - rule guards; `--message FILE` (commit-msg), `--text-env VAR` (PR text in CI).
- `scripts/lib/agents-check-lib.mjs` `findEmojis`, `findAttribution`, `checkCappedFile`, `findLocaleMismatches(en, other)`, `checkFrontmatter`, `stripCommitComments`, `sha256`, `FORBIDDEN_TOKEN_HASHES` - pure checks, tested in `scripts/tests/`.
- `scripts/agents-link.mjs` - local, excluded symlink to AGENTS.md under another filename.
- `scripts/size-check.mjs` - gzip budgets of `.output/chrome-mv3` (content scripts 60 KB, background 40 KB).
- `scripts/render-icons.mjs` (`pnpm icons`) - renders `public/icon/*.png` (dark) and `public/icon-light/*.png` (light, Firefox dark toolbars) from `docs/design/icon/*.svg` with Playwright Chromium.
- `docs/design/` - approved mockups; `tokens.css` there is a symlink to the real tokens, `mockups.css` has mockup-only components.

## Patterns

- Entrypoints in `src/entrypoints/` only wire modules together and are excluded from unit coverage; logic lives in modules under `src/` with unit tests.
- Extension pages: `index.html` + `main.ts` (`localizePage`, `createApp(...).mount('#app')`) + a root component in `src/ui/<page>/`.
- Content script lifecycle: not in the manifest (`registration: 'runtime'`, empty `matches`, else WXT adds host permissions); the background registers it for granted origins; the popup and shortcut inject it with `activeTab`. `startDubwave` installs `__dubwave` synchronously so double injection is a no-op.
- Permission requests (`permissions.request`) must be the first await in a click handler (user gesture).
- Extension pages that show tab state must listen for `FRAME_CHANGED` (filter by `sender.tab.id`): state also changes from the floating button and the shortcut.
- Settings page navigation: menu button (`aria-expanded`, Escape closes and refocuses) below 64rem, sticky sidebar above.
- Test-only build differences go through `--mode e2e` (`import.meta.env.MODE === 'e2e'`, `manifest: ({ mode }) => ...`), output `.output/chrome-mv3-e2e`.
- WXT manifest keys from HTML: the popup `<title>` becomes `action.default_title` (it is `__MSG_extName__`); `<meta name="manifest.open_in_tab">` on the options page.
- WXT picks up `public/icon/<size>.png` as manifest `icons` automatically (no config).
- Browser-specific files: the `build:publicAssets` hook in `wxt.config.ts` drops `icon-light/` from the Chromium package; `manifest: ({ browser }) => ...` adds Firefox-only keys.
- Theme a subtree with `style="color-scheme: light"`: `light-dark()` inside unregistered custom properties resolves where the variable is used.

## Browser and site gotchas

- Firefox `theme_icons` names the icon color, not the toolbar: `light` is shown on dark toolbars (checked in Firefox's `ExtensionParent.sys.mjs`).
- WXT builds Firefox as MV2 by default; `manifestVersion: 3` in `wxt.config.ts` forces MV3 for both targets.
- The manifest `author` key is deprecated in Chromium (typed as deprecated, lint fails); it is not used.
- Firefox `data_collection_permissions` is understood from Firefox 140; web-ext lint warns about Firefox for Android (out of scope, ADR 0017).
- web-ext lint warns `UNSAFE_VAR_ASSIGNMENT` on the Vue runtime chunk; expected, not our code.
- Chromium injects a system font on the `body` of extension pages; set `font-family` on `body`, not only on `html`.
- A component rule like `display: grid` beats the `hidden` attribute; add `[hidden] { display: none }` for that class.
- An extension page opened in a tab (the settings page) sends runtime messages with `sender.tab` set, like a content script; tell them apart by `sender.url` (the extension's own URL).
- Content scripts and `scripting.executeScript` of the same extension share the isolated world: a global set by the content script is readable from an injected `func`.
- Closed shadow roots are invisible to Playwright; the e2e build opens the layer's root.
- Media seeking needs a server with HTTP byte ranges; without them `currentTime` snaps back to 0.
- Known limit: a shadow root attached later to an element already in the page, with no other DOM change, is not rescanned.
- Native video controls make the `<video>` element itself fullscreen; normal page content is drawn under it, but an element shown with `showPopover()` after it entered fullscreen goes above it in the top layer (closed shadow roots too; Chromium and Firefox). The layer does that (ADR 0025); hide and show again on each `fullscreenchange` to stay topmost. Container fullscreen (most sites) keeps the layer. Playwright `dblclick` on a `<video controls>` enters that native fullscreen. State that depends on fullscreen must be checked when a component starts, not only on `fullscreenchange` (Dubwave can be injected mid-fullscreen).
- Translator API (ADR 0027): first download of a pair needs a click in a window (extension page or content script); right after browser start `create()` may throw `NotSupportedError` (about 20 s in a fresh headless profile, 2026-12-03), so the download card needs a working "Try again". Playwright disables component updates, so real models never download in e2e (drop `--disable-component-update` and `--disable-background-networking` from `ignoreDefaultArgs` to try by hand).
- `i18n.detectLanguage` is wrong on one short line and reliable on five or more joined lines; `LanguageDetector` is unavailable in Chromium builds. It works in content scripts: Chromium (e2e) and Firefox (owner's manual run), 2026-12-07.
- Firefox manual checks with `make run-firefox` use a throwaway profile: restart it to drop downloaded models. Real Bergamot downloads take seconds on a fast line; throttle the network in the background page inspector (`about:debugging`) to see progress or press Cancel.
- Linux browsers take system voices from Speech Dispatcher (`speech-dispatcher` + `espeak-ng`, installed on the owner's host 2026-12-10); Chromium also needs `--enable-speech-dispatcher` or it lists none. espeak-ng gives 14,805 voices. Firefox marks its platform voices (`urn:moz-tts:`) `localService: false`; Chrome's "Google" and Edge's "Online" voices are the real network voices. Chromium answers `not-allowed` without user activation; Playwright grants activation, so test that with a plain `chromium --headless=new` run reporting to a local server. Cancel: `interrupted` error in Chromium, `end` in Firefox (ADR 0031).
- System voice names: Chromium "Spanish (Spain)+Max espeak-ng", Firefox "Spanish (Spain)+Max" (voiceURI `urn:moz-tts:speechd:...`); about 105 variants per espeak-ng voice. ICU `localeCompare` sorts `,` before `)` ("America, New York City" before "America"): pass `ignorePunctuation`.
- `speechSynthesis` is a read-only window property: plain assignment fails silently; stub it with `Object.defineProperty` (`e2e/specs/dub.spec.ts` does it in the isolated world with `executeScript`, before the first line, since the engine is created on first use).
- Manual test browser for the owner: copy `.output/chrome-mv3`, add `host_permissions: ["http://127.0.0.1/*"]` to the copy's manifest, launch `/usr/bin/chromium` headed through Playwright `launchPersistentContext` (ignore `--mute-audio`, `--disable-component-update`, `--disable-background-networking`; add `--enable-speech-dispatcher`), set settings through the service worker, download the pair from the settings page (wait about 25 s, retry), open `player.html` (`make fixtures`). Chromium lists espeak-ng voices 2.3-3 s after load.
- Manual test Firefox for the owner, ready to use: a fresh `make run-firefox` profile has no site permission, no target language and no model, so the dub stays silent. Prepare a profile with `user.js` pinning the add-on UUID (`extensions.webextensions.uuids`), install a build copy with `host_permissions: ["http://127.0.0.1/*"]` in headless Firefox over WebDriver BiDi (`--remote-debugging-port`, `webExtension.install` with `type: 'path'`; BiDi cannot open `moz-extension:` pages), set settings and start the host download (`dubwave:download`) from a probe prepended to the copy's content script (`devtools.console.stdout.content` prints its logs), then open the clean copy headed with `web-ext run --firefox-profile <dir> --keep-profile-changes`. Same UUID, same storage and model (2026-12-12).
- YouTube (2026-12-14): `captionTracks[].baseUrl` fetched without the player's `pot` token answers 200 with an empty body; only the player's own timedtext request carries it (ADR 0033). Do not imitate a regular browser in the test browser to get around YouTube's bot checks; confirm real-site behavior in the owner's manual run.
- Ducking needs original audio that keeps sounding: the timing sample has only a beep per line. A manual variant mixes espeak-ng English lines at the cue starts with a quiet tone (ffmpeg `adelay` + `amix`) over `sync.webm`.
- The host-download "checking" e2e specs need a quiet machine: the check phase is short and they fail under heavy CPU load (seen 2026-12-12 with a game running); rerun them alone before suspecting a change.
- `page.addInitScript` also runs in extension pages: `e2e/specs/voice-settings.spec.ts` stubs `speechSynthesis` there (the test browser has no voices).
- `pkill -f PATTERN` from the Bash tool can match its own shell command line and kill it; kill by PID.
- A paused `<track>` video fires no `cuechange`; read `track.cues` after the `<track>` element's `load` event to use the lines before playback.
- Neither Chromium nor Firefox supports `DecompressionStream('zstd')` (Bergamot models are zstd, ADR 0028).
- WebAssembly in extension pages needs `'wasm-unsafe-eval'` in `content_security_policy.extension_pages` (ADR 0029): without the key, Chromium 157 applied `script-src 'self'` and refused `WebAssembly.compile` in pages and their workers.
- Bergamot sources: the glue is in Firefox's tree (`mozilla-firefox/firefox`, `toolkit/components/translations/bergamot-translator/`, see its `moz.yaml`); the matching WASM is record `bergamot-translator` 4.0 in Remote Settings `translations-wasm-v2` (zstd, use `decompressedHash`); the old `translations-wasm` 3.0 has the same size but another hash. Models: `translations-models-v2`, keys `sourceLanguage`, `targetLanguage`, `fileType`, `version`.
- Vendored third-party files stay byte for byte: `public/bergamot/` is in `.prettierignore` and ESLint `globalIgnores`; licenses go to `public/licenses/`.
- Mozilla's attachment CDN answers `access-control-allow-origin: *` and `cache-control: immutable`: extension pages fetch models without host permissions.
- `fzstd` `decompress(data, buf)` returns the whole `buf` even when the frame is shorter: omit `buf` so the output length shows a short file. Real models: 31.5 MB decompressed in 0.5-0.7 s in Node 24, hashes match.
- IndexedDB in unit tests: `fake-indexeddb` (`new IDBFactory()` per test); happy-dom has none.
- WXT unlisted scripts (`defineUnlistedScript`) build to `/<name>.js` as an IIFE with no DOM needs: usable as classic workers with `importScripts`.
- Per-browser entrypoints: `<meta name="manifest.exclude" content="['firefox']" />` in an HTML entrypoint (used by the offscreen document).
- Reproduce owner bugs with the owner's browser binary: Playwright takes `executablePath: '/usr/bin/chromium'`.
- E2E that only checks a DOM or track state can pass while the owner sees something else: check what is drawn (`:popover-open`, visibility, a screenshot when in doubt).
- Manual checks need fixtures with long, continuous cues and sound: a 4 s clip made a working fullscreen look broken.
- Firefox release installs only Mozilla-signed add-ons permanently: "Install Add-on From File" with the zip says it "appears to be corrupt"; use a temporary add-on (`about:debugging` or `make run-firefox`). WXT zips have `1980-00-00` entry dates; Firefox accepts them.
- Responsive Vue pages: a `display: grid` column without `grid-template-columns: minmax(0, 1fr)` grows to its content; sticky side navigation only above a breakpoint, or it covers the content when stacked; flex forms need `min-width: 0`. Check `scrollWidth` at 320 px (e2e does).

## Testing learnings

- The WXT fake browser does not implement `i18n.*` or `runtime.openOptionsPage`; spy on them (`vi.spyOn(fakeBrowser.i18n, 'getMessage')`).
- Vitest needs `@vitejs/plugin-vue` next to `WxtVitest()`; the WXT plugin does not load the Vue module's plugin.
- Playwright loads the extension only in a persistent context with `channel: 'chromium'`; the extension id is the host of the background service worker URL.

## Tooling learnings

- TypeScript stays on 6.0.x: typescript-eslint 8.74 supports `<6.1`.
- pnpm adds `minimumReleaseAgeExclude` entries to `pnpm-workspace.yaml` for packages younger than the release age gate; keep them.
- Vite resolves bare package paths inside CSS `url()` (for example `@fontsource-variable/inter/files/...woff2`), so single font subsets can be bundled without the package CSS.
- Vitest does not process CSS: `?inline` imports are empty strings in unit tests.
- No-semicolon style: a class field followed by `[Symbol.iterator]()` parses as an index; put the computed method first.
- `fakeBrowser` has an `offscreen` stub, so `hasOffscreen()` is true in unit tests; delete it in `beforeEach` to test the Firefox path.
- New `messages.json` keys need `wxt prepare` before `vue-tsc` knows them (`MessageKey` comes from generated types).
- `fakeBrowser` has `permissions`, `scripting` and `commands` stubs: spy on them (`vi.spyOn(fakeBrowser.scripting, 'executeScript')`); typed results may need `as never`.
- The attribution guard rejects tool-signature phrases (the "generated" plus "with" pair, for example) anywhere in the tree, even in docs about fixtures; reword them.
- Debug scripts with Playwright outside `e2e/`: keep them in a scratch folder and run `node --input-type=module - <args> < script.mjs` from the repository root, so `@playwright/test` resolves.
- Quick visual checks: `node --input-type=module -e "..."` from the repository root can import `@playwright/test` and screenshot extension pages or `docs/design/*.html`.
- Stacked PRs: merging a lower PR does not retarget the ones above it in this repo (the branches are kept), so merging them puts their commits into the old base branch, not `main`. Retarget each to `main` (and rebase) before merging, or ship the stack as one PR.
- Documentation and workflow lint run in containers (`make docs`, `make workflows`): mkdocs and actionlint are not installed on the host.
