---
title: Manual release check on real sites
when: Before merging a release PR, or after changing a site adapter.
---

# Manual release check on real sites

Run on the production build in the latest Chrome and Firefox, with the owner's accounts
for paid sites. Record failures as issues; never put credentials or links to paid
content in the repository.

For each site (generic HTML5 page, YouTube, Vimeo, Coursera, Udemy, Netflix, Prime Video,
Disney+):

1. The Dubwave button appears over the player and is keyboard reachable.
2. Translated subtitles appear in sync, in single and dual mode, also in fullscreen.
3. The dub speaks each line, the original audio is lowered and restored.
4. Seek, pause, playback rate change and buffering resynchronize without overlap.
5. Turning Dubwave off restores native captions and volume.
6. No errors in the console of the page or the extension.
