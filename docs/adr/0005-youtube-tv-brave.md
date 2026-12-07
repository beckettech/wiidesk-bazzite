# 0005: YouTube Channel opens Leanback in Brave

Steam's built-in browser (`steam://openurl`) and a default Brave user agent both send `youtube.com/tv` to the desktop site, which is poor on a couch. Brave on this PC, launched in kiosk with a Tizen TV user agent and Client Hints turned off, stays on YouTube Leanback (the TV sign-in and couch UI).

The YouTube channel still stores `https://www.youtube.com/tv`. `launch` recognizes that URL and yield-then-launches the existing Steam shortcut "YouTube" (`steam://rungameid/15348856846869856256`), whose exe is `/usr/local/bin/youtube-tv`. That wrapper is the Brave kiosk command above. Other https channels, including the Web Browser, still use `steam://openurl`. Firefox stays the desktop default browser; Brave stays installed for this path and for Desktop Mode.

If the Leanback wrapper is ever reverted, change `/usr/local/bin/youtube-tv` and this launch special case together.
