# 0001: Yield the menu, then let Steam launch the title

WiiDesk runs as a non-Steam shortcut, so in Game Mode Steam treats it as the running game. A second `steam://rungameid/<id>` from inside it can prompt to close WiiDesk, kill it, or be refused, and a title started as WiiDesk's child would not get the Steam overlay, Guide, or Steam Input.

So `launch` schedules the native `steam` binary through a transient user unit (`systemd-run --user --on-active=2 steam steam://rungameid/<id>`) and then exits the app. The two-second delay lets Steam see WiiDesk close before the new request arrives. `xdg-open` and portals are avoided because they are often missing under gamescope.

Bringing the menu back after the title exits is M3 (Decky plugin first, session hook as fallback).
