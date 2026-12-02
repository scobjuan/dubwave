# Installation

Dubwave will be published on the Chrome Web Store, Firefox Add-ons and Microsoft Edge
Add-ons with its first version (0.1.0).

## From source

1. Install Node 24 and pnpm, then run `make install` and `make build`.
2. Chromium browsers: open `chrome://extensions`, enable developer mode, choose
   "Load unpacked" and select `.output/chrome-mv3`.
3. Firefox: open `about:debugging#/runtime/this-firefox`, choose "Load Temporary Add-on"
   and select `.output/firefox-mv3/manifest.json`.

Dubwave asks for no website access at install. Grant it from the popup ("Allow on this
site" or "Allow on all sites") or from Settings; without it, the popup and the shortcut still
work on the current tab.
