# Architecture

Dubwave is a Manifest V3 extension built with WXT (Vite) for Chromium browsers and
Firefox from one codebase. The full specification lives in `.agents/PLAN.md`; decisions
are recorded in `.agents/decisions/`.

## Components

| Part                           | Runs in                                         | Responsibility                                                        |
| ------------------------------ | ----------------------------------------------- | --------------------------------------------------------------------- |
| Content script                 | Every frame, isolated world                     | Find videos, read subtitles, detect their language, draw the overlay  |
| Main-world script              | Page context, only on sites that need it        | Read player data and subtitle responses the isolated world cannot see |
| Background                     | Service worker (Chromium), event page (Firefox) | Message routing, settings, site rules, shortcut, model downloads      |
| Offscreen document             | Chromium only; Firefox uses the background page | Translation engines, WASM workers, neural voices                      |
| Popup, settings and onboarding | Extension pages (Vue 3)                         | User interface                                                        |

## Design system

- Design tokens are CSS custom properties (`--dw-*`) in `src/shared/design/tokens.css`,
  shared by the extension pages and the in-page layer. Dark is the default theme;
  `data-theme="light"` and `data-theme="system"` switch it, and high contrast, forced colors
  and reduced motion are honored automatically.
- The extension pages import `src/ui/styles/base.css`, which bundles the Inter and Space
  Grotesk fonts (Latin subsets). The in-page layer uses the system font stack.
- Icons are rendered from `docs/design/icon/*.svg` with `pnpm icons`: a dark icon for every browser
  and a light one that Firefox shows on dark toolbars (`action.theme_icons`, ADR 0026).
- Approved mockups live in `docs/design/` (see its README).

## Site adapters

Each video gets its subtitle source from the adapter registry (`src/adapters/registry.ts`,
ADR 0033). The first site adapter whose `matches(video, url)` accepts the video builds the
source. Otherwise the generic `TextTrackSource` reads the HTML5 text tracks. Every source
implements `SubtitleSource` (`src/adapters/source.ts`). Hostnames and selectors stay in the
adapters.

The YouTube adapter (`src/adapters/youtube/`) never requests captions itself: YouTube's timed
text needs a token that only the player computes. Its page script (`youtube-page.js`) runs in the
page's world. It keeps a copy of the `json3` timed text the player downloads and turns the
player's captions on and off when the extension asks. It forwards the timed text with
`window.postMessage`. The isolated world validates each message (`protocol.ts`), reads it
(`json3.ts`) and follows the video time. The background registers page scripts only for the
granted sites they serve (`src/adapters/page-scripts.ts`), and the popup and shortcut inject them
along with the content script. The e2e fixture `e2e/site/youtube/watch.html` stands in for the
player.

The Vimeo adapter (`src/adapters/vimeo/`, ADR 0040) needs no page script. The player lists its
caption files as `<track>` elements but resets any track mode it did not set, so the adapter
never touches them: it loads the chosen file through a `<track>` of a video that is never
attached to the page (`loadDetachedTrack`), lets the browser parse it and follows the page
video's time (`src/adapters/cue-timeline.ts`, shared with the YouTube source). The track the
viewer turned on in the player comes first; otherwise `trackOrder` prefers a language Dubwave
translates that is not the target, which site adapters read from `SourceContext.target()`.
The player's caption layer (`.vp-captions`) is hidden while the source runs. The e2e fixture
`e2e/site/vimeo/player.html` mirrors the player's markup and its mode resets.

The Udemy adapter (`src/adapters/udemy/`, ADR 0044) reads caption files the same way
(`src/adapters/caption-files.ts`, shared with Vimeo), but Udemy's players have no `<track>`
elements: a page script reads their list of files from the React components around the video, every
half second while a source asks for it, and the source validates each list (`protocol.ts`). The e2e
fixture is `e2e/site/udemy/lecture.html`.

## Translation host

Translation runs in one place per browser (ADR 0027): content scripts and extension pages send
`dubwave:translate` requests (`src/translate/messages.ts`, validated on arrival) to the
background (`src/background/translation.ts`). On Chromium it opens the offscreen document once
(a request that arrives while it is being created waits for it) and forwards each request as `dubwave:host-translate`; on Firefox it answers in the background
page. The `TranslationHost` (`src/translate/host.ts`) picks the first engine that has the
language pair available: the browser Translator API (`src/translate/browser-engine.ts`), then
Bergamot (`createBergamotEngine`, `src/translate/bergamot/create.ts`). The browser engine never starts a model download; that needs a click and goes through
`downloadPair`. An engine that does not answer a batch within 20 s (`ENGINE_TIMEOUT_MS`) is reset
(`reset()`: the browser engine drops its translators, Bergamot closes its worker) and the
request fails, so the content script retries with a fresh engine instead of waiting forever; the
content script itself gives up a request after 30 s (`TRANSLATE_TIMEOUT_MS`). The e2e build has only a fake engine that prefixes each line
with the target language, so tests never download models; it reports Spanish pairs as
`downloadable` through the page so the e2e fixture `spanish.html` shows the download card, and
downloads French pairs inside the host in timed steps (`french.html`), like Bergamot.

`dubwave:availability` asks the same host whether a pair is `available`, `downloadable` or
`unavailable` (the best answer among the engines). Each video's `DownloadOffer`
(`src/content/download-offer.ts`) builds the pair from the source language (below) and the
target setting (`src/shared/languages.ts`: browser language by default), asks once per
pair and drives the download card of the layer (`src/overlay/download-card.ts`, approved mockup
`docs/design/model-download.html`). A `downloadable` answer carries a plan, chosen by the first
engine with the best answer: `page` for the browser engine, `host` with the byte count for an
engine with `downloadSize`/`download` (Bergamot). The browser's Translator availability is per
origin, so a page plan from the video (`downloadFromVideo` in `src/translate/download.ts`) opens a
Dubwave window (`src/entrypoints/download/`, ADR 0034) through `dubwave:window-download`: the
background (`DownloadWindows` in `src/background/download-window.ts`) opens one popup window per
pair, the click in that window runs `downloadPair` in the extension origin, the window reports its
progress with `dubwave:window-report` (extension pages only), and the content script
(`windowDownload`) reads the status like a host download. A closed window counts as cancelled and the card offers the download again; Cancel on the card closes the window. The window reports `waiting` while it waits for its click (first, and after a failure), and the
card says to continue in the Dubwave window (ADR 0038). A browser download whose progress does not
change for 2 minutes is stopped as failed; after a failure the window offers Try again and, for a
pair Dubwave has a model of, its own translator, which downloads in the host (`hostDownload`) and
is reported to the card in the same way. While nothing has arrived the bars sweep. A Bergamot
download that receives nothing for 60 s fails as `network`. In Brave the browser translator is
left out (ADR 0037). The settings page runs `downloadPair` itself, inside its own
click handler. A host plan
sends `dubwave:download` (`start`, `status`, `cancel`) through the background, forwarded as
`dubwave:host-download` on Chromium; the host runs one job per pair and the content script
(`hostDownload` in `src/translate/client.ts`) reads its status every 250 ms, so the card shows
megabytes, a Cancel button and the check step.

The settings page lists every pair of the target languages (`TranslationPairs.vue`, logic in
`src/ui/pair-list.ts`, approved mockup `docs/design/translation-states.html`): it asks the
availability of each pair, downloads from its own click handler with the same plans
(`downloadByPlan`, `src/translate/download.ts`), and sends `dubwave:storage` (`info`, `clear`,
`remove`) for the saved translations and the local models. The background accepts storage
requests only from extension pages (the sender URL is the extension's, never a web page) and
forwards them as `dubwave:host-storage` on Chromium. Engines that keep models on the device
list them (`storedModels`) and delete them (`remove`); Bergamot keeps the files another stored
pair still uses, such as the shared English and Spanish vocabulary.

The source language of each video comes from `SourceLanguage`
(`src/translate/language-detection.ts`, ADR 0011 and 0027): the primary subtag of the language
the track declares, or, when it declares none (or `und`, `zxx`, `mul`, `mis`), the browser's
on-device detector (`i18n.detectLanguage`, called in the content script) on the track's distinct
lines. It asks once five lines and 60 characters are loaded, asks again with twice as many lines
when the answer is unsure, and gives up after an unsure answer on 40 lines. The HTML5 adapter
reads the lines from the whole loaded track (`TextTrackSource.sample`) and reports again when a
`<track>` element finishes loading, so detection runs before playback.

Each video session translates ahead of playback with a `Lookahead`
(`src/translate/lookahead.ts`). On every subtitle update, `timeupdate` and `seeked`, the session
asks the adapter for the cues of the next 30 seconds (`TextTrackSource.upcoming`) and passes
their texts, nearest first, to `want()`, which replaces the queue (a seek puts the new position
first). The lookahead sends batches of up to 8 lines, one at a time, as `dubwave:translate`
(`translateLines` in `src/translate/client.ts`), and keeps the translations in memory for the
current pair; a new pair forgets them. A cue's lines go to the engine as one line. An
`unavailable` answer pauses it until the download card reports a finished download or Dubwave
is turned on again; a `failed` answer is retried after 2 s, doubling up to 30 s, and at once when the video starts
playing again; lines the host
refuses stay in the original language. The layer shows the translation once every active cue
has one, with the original above it in dual mode, and the original alone until then.

The translation host keeps a cache in front of the engines (ADR 0030, `src/translate/cache.ts`):
each line of a request is looked up first in IndexedDB (`dubwave-translations`, keyed by the
SHA-256 of the pair and the source text, which is not stored), and only the missing lines go to
an engine. New translations are stored, up to 20,000 lines; the oldest written go first when it
is full. A fully cached request is answered even when no engine has the pair. Requests from
private windows read the cache but store nothing: the background takes the flag from the sender
tab and forwards it as `privateWindow`. A failing cache never fails a translation.

### Bergamot engine

Bergamot (ADR 0028) is Mozilla's translation engine, compiled to WebAssembly. Its build ships
byte for byte in `public/bergamot/`, pinned by SHA-256 in `src/translate/bergamot/engine-files.ts`
(a unit test checks the files), with its MPL-2.0 license in `public/licenses/`. It runs in a
worker of the translation host, `bergamot-worker.js` (`src/entrypoints/bergamot-worker.ts`):
the worker imports the glue, compiles the WASM (the extension pages policy allows
`'wasm-unsafe-eval'`, ADR 0029) and answers `init`, `load` and `translate` requests
(`src/translate/bergamot/protocol.ts`, validated on both sides). It keeps one language pair in
memory (`BergamotRuntime`). The host side is `BergamotEngine`, which reads model files from a
`ModelSource` (the model manager), moves them to the worker and reloads the pair when it changes
or after a worker restart. Engine output is never logged.

Models are not part of the package. The model manager (`src/translate/bergamot/model-manager.ts`)
downloads the files of a pair following the pinned lists in `src/translate/bergamot/models.ts`:
file URL, compression, size and SHA-256 before and after decompression. The Firefox build reads
zstd files from Mozilla's CDN (`firefox-settings-attachments.cdn.mozilla.net`, which allows any
origin, so no host permission is needed). The CDN refuses Chromium browsers, so Chromium builds
read the same models as gzip files from Mozilla's bucket on `storage.googleapis.com`, which sends
no CORS headers: the Chromium manifest holds a host permission for that bucket (ADR 0039), and
the background never registers the content script for it. Every file is checked against both
hashes before it is kept; the compressed bytes go to IndexedDB (`dubwave-models`, keyed by
SHA-256, so the zstd vocabulary shared by English to Spanish and Spanish to English is stored
once) and are decompressed each time a pair is loaded, zstd with the bundled `fzstd` decoder and
gzip with the browser's `DecompressionStream`. Downloads report progress, can be cancelled and never send
cookies. A stored file that no longer decompresses to its size is removed, so the pair can be
downloaded again.

## Speech

The dub speaks through a `SpeechEngine` (`src/speech/engine.ts`, ADR 0005). The system engine
(`SystemSpeechEngine`, `src/speech/system-engine.ts`, ADR 0031) uses the browser's
`speechSynthesis` in the content script of the video's frame. It lists only voices that run on
the device (`localService`, or a Firefox platform voice, which Firefox reports as not local), so
subtitle text never reaches a network voice. It speaks one line
at a time, resolves with the spoken time and rejects with a reason (`interrupted`,
`not-allowed`, `no-voice`, `failed`); a line with no end event is given up after a watchdog
time that grows with its length. The engine keeps the browser's queue clear (ADR 0036): speech
left in it is cancelled before a line, a line that has not started after 3 s is cancelled and
said once more, and a line given up by a timeout is cancelled too, so one stuck line never
silences the ones after it. On Linux the browsers get their voices from Speech Dispatcher; Chromium uses it only when started
with `--enable-speech-dispatcher`. Chromium refuses to speak in a frame the user has not
interacted with yet (`not-allowed`).

The voice of each target language is stored in the settings (`voices`, voice id = `voiceURI`).
Extension pages list the same system voices as the video's frame, so the settings page and the
popup pick voices with their own `SystemSpeechEngine`. `src/speech/voice-groups.ts` groups the
voices by voice and variant (espeak-ng names variants `Voice+Variant`) and fixes one order,
`compareVoices`, shared by the engine and the picker: with no voice chosen, the engine speaks
with the voice the picker shows. The "Test voice" sentence is read from the `_locales` catalog of
the voice's language, not of the interface.

## Dub

`DubScheduler` (`src/dub/scheduler.ts`, ADR 0032 and 0035) speaks the translated lines of one
video through the speech engine. A timer on the video clock starts each line 100 ms before its
cue; the rate fits the line in the time left, between the playback rate and 1.5 times it. A
line that starts while another is spoken waits and is never dropped: when the voice is free, the
lines it owes (up to four) are joined into one utterance and spoken up to 2 times the playback
rate. Only lines whose cue ended more than 15 s ago (a stalled voice or translator) and a line
translated after later ones were spoken stay unsaid. Pause, buffering and seek stop the voice. The duration estimate
starts from the measured espeak-ng times and is calibrated with the spoken times. The video
session (`src/content/controller.ts`) gives it the translated cues, sets the voice from the mode
and the settings, hides the subtitles in dub mode and shows the voice notices.

`Ducking` (`src/dub/ducking.ts`, ADR 0006) follows the scheduler's speaking signal: it sets the
video's own `volume` to the chosen share (`duckLevel`, 15% by default) when a line starts and
restores it 300 ms after a line ends, so chained lines do not pump the volume. A `volumechange`
that Dubwave did not cause (the viewer or the page) ends the duck and that volume is kept.
Turning Dubwave off, leaving the dub mode or removing the video restores the volume at once.
Web Audio is never used: cross-origin media would go silent.

## Pipeline

1. A site adapter turns the subtitles of the video into normalized cues
   (`start`, `end`, `text`, `lang`).
2. The translation pipeline translates a window of about 30 seconds ahead of playback,
   in batches, with a local cache of translated lines.
3. The overlay shows the translated cue (or both lines) for the current time.
4. The dub scheduler speaks each cue at its start time, lowers the original volume while
   it speaks and speeds the voice up to fit the cue duration.

## Roadmap

| Phase | Content                                                                  |
| ----- | ------------------------------------------------------------------------ |
| 0     | Foundation: scaffold, tooling, agent workflow, docs, CI                  |
| 1     | Design: tokens, logo, mockups                                            |
| 2     | Core engine: detection, generic adapter, overlay, settings               |
| 3     | Translation: browser translator, local models, language detection, cache |
| 4     | Dubbing: system voices, scheduler, ducking                               |
| 5     | Site adapters: YouTube, Vimeo, Coursera, Udemy                           |
| 6     | Site adapters: Netflix, Prime Video, Disney+                             |
| 7     | Hardening and release 0.1.0                                              |
| Later | Neural voices, speech recognition, more language pairs                   |
