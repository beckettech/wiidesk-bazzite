# 0001: Yield the menu, then let Steam launch the title

Status: the exit half is superseded by [0006](0006-hidden-menu-while-playing.md). The systemd-run launch stays.

WiiDesk runs as a non-Steam shortcut, so in Game Mode Steam treats it as the running game. A second `steam://rungameid/<id>` from inside it can prompt to close WiiDesk, kill it, or be refused, and a title started as WiiDesk's child would not get the Steam overlay, Guide, or Steam Input.

So `launch` schedules the native `steam` binary through a transient user unit (`systemd-run --user --on-active=2 steam steam://rungameid/<id>`) and then exits the app. The two-second delay lets Steam see WiiDesk close before the new request arrives. systemd timers default to `AccuracySec=1min`, which let the unit start 22 to 37 seconds late on the couch PC, so the unit sets `AccuracySec=100ms`. `xdg-open` and portals are avoided because they are often missing under gamescope.

The same unit runs a helper that brings WiiDesk back when the title exits: docs/designs/return-to-wiidesk.md.
