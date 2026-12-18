# Privacy policy

Last updated: 2026-12-16

Dubwave is built so that your data never leaves your device.

- **What it reads.** On pages with a video, Dubwave reads the subtitles of the video and
  the state of the player (time, play and pause, volume) to show translated subtitles and
  to dub them.
- **Where it works.** Only on the sites you allow: all sites with one click, or one site at a
  time from the popup. Without that permission it only runs on the current tab when you use
  the popup or the keyboard shortcut, and only for that visit. You can remove the access in
  the settings page or in your browser at any time.
- **Where it is processed.** Translation and speech run on your device, using the
  translator and voices of your browser and operating system or language models that
  Dubwave downloads once and stores locally. On Chromium browsers the translation runs in a
  hidden page of the extension (the "offscreen" permission), never inside the sites you visit.
- **What it stores.** Your settings and per-site preferences (synchronized by your browser
  if you enabled browser sync), a local cache of translations and the downloaded models.
  The cache keeps translated lines under a fingerprint of the original line, not the original
  text, and nothing from private windows. You can clear them from the settings page or by
  removing the extension.
- **What it sends.** Nothing about you or what you watch. Dubwave makes two kinds of
  network requests. To read subtitles, it may ask the site you are watching for the subtitle
  file of the video, as the site's player does when you turn subtitles on. Otherwise it only
  downloads language models and voices, from public addresses, without identifiers or cookies,
  and only after you choose **Download** on the video.
  Translation models come from Mozilla's public download servers, the same files Firefox uses
  for its own translations: `firefox-settings-attachments.cdn.mozilla.net` in Firefox, and
  Mozilla's model storage on `storage.googleapis.com` in Chrome, Edge, Brave, Opera and
  Vivaldi. On those browsers Dubwave asks at install for access to that storage, only to
  download models; it never sends page content there. Dubwave checks every file against a
  fingerprint it ships with before keeping it.
- **What it never does.** No accounts, no analytics, no advertising, no tracking, no sale
  or sharing of data, no remotely loaded code.

Questions: open an issue at https://github.com/scobjuan/dubwave/issues or write to
scobjuan@gmail.com.
