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

YouTube, in addition:

7. With the player's captions off, turning Dubwave on turns them on, Dubwave's lines appear and
   YouTube's own captions stay hidden. Turning Dubwave off turns them off again.
8. A video with automatic captions only: lines appear without overlap.
9. Next video (autoplay or a click on a suggestion): the new video's lines replace the old ones.
10. While the dub speaks, the original audio stays lowered (the player must not put the volume
    back).

Vimeo, in addition:

11. With the player's captions off, Dubwave's lines appear in the target language from a track
    it can translate; the player's own captions stay off.
12. Turning on another language in the player's CC menu moves Dubwave to it, the player's
    captions stay hidden, and turning Dubwave off shows them again.
13. A Vimeo embed on another site (with `player.vimeo.com` allowed) and a video page on
    `vimeo.com` both work; check that the floating button does not hide the player's buttons.

Coursera, in addition:

- With the player's subtitles off, Dubwave's lines appear from a track it can translate, and
  keep appearing for a minute of playback (the player must not turn the track off).
- With subtitles on in the player: they are hidden while Dubwave is on and come back after.
- The next lecture, without reloading the page, replaces the old lines.

Udemy, in addition (a lecture, with an account):

- With the player's captions off, Dubwave's lines appear from a file it can translate.
- Turning on another language in the player moves Dubwave to it; the player's captions stay hidden
  while Dubwave is on and come back after.
- The next lecture, without reloading the page, replaces the old lines.

Chromium, once per release, in a browser started normally (not by Playwright, which hides this):

14. On a fresh profile, the download card's Download opens the Dubwave window; Download there
    shows progress on the card and in the window, the window closes by itself and the lines turn
    Spanish. After a reload the card does not come back. Closing the window early offers the
    download again.
