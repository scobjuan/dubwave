# Dubbing

While the video plays, Dubwave reads each translated line aloud with a voice of your
system, starting with its subtitle. When a translated line is longer than the original,
the voice speeds up (up to 1.5x, on top of the video speed) instead of pausing the video.
A line that still runs long delays the next one a little, but no line is left out: when the
voice falls behind, it reads the lines it owes together and faster (up to 2x) until it
catches up with the video. Pausing, seeking or buffering stops the voice; it picks up again
with the current line.

When you turn on subtitles that are already in your language over audio in another one, there is
nothing to translate and the voice reads them as they are. On YouTube, subtitles in the language
spoken in the video are never read aloud. On other sites Dubwave cannot tell which language is
spoken: if you turn on subtitles in the same language as the audio, choose the **Subtitles** mode
to keep the voice silent.

The voice reads only the words of each line. Emojis, music notes (♪), sound descriptions
such as `[Music]` or `(applause)`, and speaker marks such as `>>` stay in the subtitles but are
not read aloud. Song lyrics between music notes are read. A line with nothing else to say is
skipped, and the original audio stays at its volume.

The original audio is lowered while the voice speaks and comes back between lines, so
music and effects stay. **Original volume while dubbing** (Settings, Voice and audio, or the
popup) sets how much of it is kept: 15% by default, 0% mutes it. If you change the video
volume while the voice speaks, your volume is kept.

Your browser may refuse to speak until you interact with the page. The video then says
**Click the video to hear the voice**; one click is enough for the rest of the visit.

## Mode

The popup chooses what Dubwave gives you on the video:

- **Subtitles**: translated subtitles only, no voice.
- **Dub**: the translated voice only. When the voice cannot speak (no voice for the
  language, or the line is not translated yet), the subtitles show instead.
- **Both** (default): translated subtitles and the voice.

## Choosing a voice

Dubwave keeps one voice per language it translates into. Choose it in Settings, under
**Voice and audio**, or in the popup; it follows the language set in **Translate into**.
**Test voice** in Settings reads a short sentence with the chosen voice.

Some systems offer many versions of one voice. espeak-ng on Linux, for example, has about
a hundred variants of each voice (different pitch and timbre). When the chosen voice has
variants, a second list, **Variant**, picks one; **Standard** is the voice as the system
ships it.

Only voices that run on your device are listed. Network voices, such as Chrome's "Google"
voices or Edge's "Online (Natural)" voices, send the text to a server, so Dubwave does not
use them.

Settings sync between your browsers. When a chosen voice does not exist on another device,
Dubwave uses the first voice of the language there.

## Voices

Dubwave speaks with the voices installed in your operating system. When a language has no
voice, Settings says so and the video cannot be dubbed into that language.

- **Windows**: Settings, Time and language, Speech, Manage voices, Add voices.
- **macOS**: System Settings, Accessibility, Spoken Content, System voice, Manage voices.
- **Linux**: install Speech Dispatcher and a voice, for example espeak-ng. On Arch Linux:
  `sudo pacman -S speech-dispatcher espeak-ng`; on Debian and Ubuntu:
  `sudo apt install speech-dispatcher espeak-ng`. Firefox uses them right away. Chromium
  and Chrome use them only when started with `--enable-speech-dispatcher`; on Arch Linux,
  add that line to `~/.config/chromium-flags.conf` (Chromium) or
  `~/.config/chrome-flags.conf` (Chrome), then restart the browser.

Restart the browser after adding voices so it lists them.
