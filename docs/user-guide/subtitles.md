# Subtitles

Dubwave reads the subtitles the video already provides and shows them in its own layer over
the player, in fullscreen too. The native subtitles of the player are hidden while Dubwave is
on and come back when you turn it off. The lines are translated on your device, about 30
seconds ahead of the video, so a translated line is usually ready before it is spoken. A line
whose translation has not arrived yet (right after a jump in the video, for example) shows in
the original language until it does.

Translated lines are kept on your device, so a video you watch again, or reload, shows its
translation at once. Videos watched in a private window are not kept.

## Turning it on

- **Button on the video.** A round Dubwave button appears in the top right corner of each
  video. When the player has its own buttons there, it moves just below them (or beside them),
  so it never covers them. Click it to turn subtitles on or off. In fullscreen it hides after a few seconds
  without moving the mouse. This also works when a player puts the video itself in
  fullscreen (for example with the browser's own video controls).
- **Popup.** Click the Dubwave icon in the toolbar and use the switch at the top.
- **Keyboard shortcut.** Press ++alt+shift+u++ (you can change it in the browser shortcut
  settings, linked from the settings page).
- **Always on.** Turn on "Always on for this site" in the popup, or add the site in Settings,
  and Dubwave starts by itself when a video plays there.

## Where Dubwave can run

Dubwave asks for access to websites only when you decide:

- **All sites**, with one click in the popup or in Settings: the button appears on every
  video.
- **One site at a time**, with "Allow on this site" in the popup.
- **Without any access**, the popup and the shortcut still work on the current tab for that
  visit.

You can remove the access in Settings or in your browser at any time.

## Translation language

Dubwave translates into the language of your browser by default. To choose another one, open
Settings and pick it in **Translate into**. The language of the subtitles comes from the
video's subtitle track. When the track does not say which language it is in, Dubwave
recognizes it on your device from the first lines of the subtitles (at least five); nothing
is sent anywhere. If the lines are too few or too mixed to tell, the layer keeps showing the
original lines and a short note on the video says so.

The first time a language pair is needed, a card on the video asks before downloading it.
The files are downloaded once and kept for next time: by your browser when it has its own
translator for the pair, otherwise by Dubwave, which then shows the size (25 to 26 MB for
English and Spanish) and, while downloading, how many megabytes have arrived. Brave lists a
translator of its own but cannot download it, so in Brave Dubwave always uses its own. Choose
**Download** to start; the card shows the progress, then checks the files, and closes by
itself when they are ready. When your browser downloads the files, **Download** opens a small
Dubwave window and the card says **Continue in the Dubwave window**: choose **Download** there
too, and the window closes by itself once the files are ready (the browser keeps them for Dubwave,
not for the website). Closing that window offers the download again. Until the first bytes
arrive, the bar moves back and forth so you can tell the download is starting. A download that
stops advancing for a while is stopped and counts as failed. If your browser cannot download its
translator, the window offers **Try again** and **Use Dubwave's translator**, which downloads
Dubwave's own (25 to 26 MB for English and Spanish). **Cancel** stops a download and offers it again. **Not
now** hides the card until you reload the page. If the download fails, the subtitles keep
showing in the original language and **Try again** starts over.

When the subtitles stay in the original language for a reason you cannot fix with a download,
a short note on the video tells you why: the pair is not available yet (Dubwave translates
English and Spanish for now), the subtitle language could not be told, or the translator stopped
answering (**Translation paused**, shown after three failed tries in a row; Dubwave keeps trying
and hides it once lines come back). Each note shows once per video and pair, closes by itself
after a few seconds (not while the pointer or the keyboard focus is on it), and never covers the
download card. **OK** or **Hide** closes it at once.

Settings lists every language pair under **Language pairs**: whether it is ready and which
translator handles it (the browser's own or a local model, with its size). You can download a
pair there before watching anything, and **Remove** deletes a local model to free space; it
can be downloaded again at any time. Under **Stored on this device**, **Saved translations**
shows how many translated lines are kept and **Clear** deletes them.

## Display settings

In Settings you can choose to show only the translation or both lines (original above,
translation below), the text size, color, background opacity and position (bottom or top),
and hide the button on videos. Screen reader users can have each line announced.

When a video has several subtitle tracks, Dubwave reads the one you turned on in the player. With
none on, it picks one it can translate into your language.

Supported now: HTML5 videos with subtitle tracks, including players inside shadow DOM and
embedded frames, YouTube (in the language spoken in the video: captions written by people first, else
automatic captions) and Vimeo (the captions chosen in the player, else a track Dubwave can
translate).
On YouTube, Dubwave turns the player's captions on by itself and hides YouTube's own captions
while it is on; on Vimeo it hides the player's captions while it is on. A Vimeo video embedded
in another site also needs `player.vimeo.com` allowed. Coursera works through its own subtitle
tracks, and Udemy lectures through the caption files of their player. Other site-specific players
arrive with their adapters.

## Keyboard and screen readers

- Everything works with the keyboard. The Dubwave button and the notes under it come just before the
  player's own controls: click the video, or move to the player with ++tab++, and the next stop is
  Dubwave. ++shift+tab++ on the player's first control goes back to it.
- In fullscreen the first ++tab++ goes to the Dubwave button. It hides after a few seconds, and comes
  back when it gets the focus.
- To hear the lines with your screen reader, turn on **Read subtitles to screen readers** in
  Settings, **Appearance and accessibility**. Each line is read in its own language, if your screen
  reader has a voice for it.
