# Installation

Dubwave will be published on the Chrome Web Store, Firefox Add-ons and Microsoft Edge
Add-ons with its first version (0.1.0).

## From source

1. Install Node 24 and pnpm, then run `make install` and `make build`.
2. Chromium browsers: open `chrome://extensions`, enable developer mode, choose
   "Load unpacked" and select `.output/chrome-mv3`.
3. Firefox: open `about:debugging#/runtime/this-firefox`, choose "Load Temporary Add-on"
   and select `.output/firefox-mv3/manifest.json`, or run `make run-firefox`. A temporary
   add-on stays until Firefox closes.

!!! note "Firefox says the add-on appears to be corrupt"

    Installing the `.zip` from `about:addons` ("Install Add-on From File") fails on regular
    Firefox because it only installs add-ons signed by Mozilla permanently. Use the temporary
    add-on above. Signed builds come with the Firefox Add-ons publication.

Dubwave asks for no website access at install. Grant it from the popup ("Allow on this
site" or "Allow on all sites") or from Settings; without it, the popup and the shortcut still
work on the current tab.
