# Supported sites

| Site                                    | Subtitle source                        | Status    |
| --------------------------------------- | -------------------------------------- | --------- |
| Any page with `<video>` and text tracks | HTML5 TextTrack and `<track>` elements | Supported |
| YouTube                                 | Manual and automatic captions          | Supported |
| Vimeo, Coursera, Udemy                  | Platform subtitle files                | Planned   |
| Netflix, Prime Video, Disney+           | Platform subtitle files (TTML, WebVTT) | Planned   |
| Videos without subtitles, live streams  | Speech recognition on the device       | Later     |

On YouTube, Dubwave turns the player's captions on and hides YouTube's own rendering while it is
on. When it is turned off, YouTube's captions are back the way they were. Dubwave reads the
captions the player downloads, so they appear a moment after it is turned on. If the captions
were already on before Dubwave started on a page, turn them off and on again in the player once.
