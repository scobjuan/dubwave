# Supported sites

| Site                                    | Subtitle source                        | Status    |
| --------------------------------------- | -------------------------------------- | --------- |
| Any page with `<video>` and text tracks | HTML5 TextTrack and `<track>` elements | Supported |
| YouTube                                 | Manual and automatic captions          | Supported |
| Vimeo (vimeo.com and embeds)            | The player's caption files (WebVTT)    | Supported |
| Coursera                                | HTML5 `<track>` elements               | Supported |
| Udemy                                   | The player's caption files (WebVTT)    | Supported |
| Netflix, Prime Video, Disney+           | Platform subtitle files (TTML, WebVTT) | Planned   |
| Videos without subtitles, live streams  | Speech recognition on the device       | Later     |

On YouTube, Dubwave turns the player's captions on and hides YouTube's own rendering while it is
on. When it is turned off, YouTube's captions are back the way they were. Dubwave reads the
captions the player downloads, so they appear a moment after it is turned on. If the captions
were already on before Dubwave started on a page, turn them off and on again in the player once.

On Vimeo, Dubwave uses the captions you turned on in the player's CC menu and follows you when
you pick another language there. With the player's captions off, it picks a track it can
translate into your language. Vimeo's own captions are hidden while Dubwave is on and come back
when it is turned off; Dubwave never changes the player's caption setting. Vimeo videos embedded
in other sites play from `player.vimeo.com`: allow that site too (or all sites) for Dubwave to
reach them.

On Coursera, Dubwave uses the subtitles you turned on in the player, or picks a track it can
translate into your language when none is on. The player's subtitles are hidden while Dubwave is on
and come back when it is turned off.

On Udemy, Dubwave uses the captions you turned on in a lecture, or picks a file it can translate
into your language when none is on. In the preview videos of a course page it always picks the file
itself. Udemy's captions are hidden while Dubwave is on and come back when it is turned off. Udemy
Business sites (`company.udemy.com`) are not supported yet.
