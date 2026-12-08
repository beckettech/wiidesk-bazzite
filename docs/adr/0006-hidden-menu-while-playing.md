# 0006: Keep the menu running, hidden, while a game plays

Supersedes the exit half of [0001](0001-yield-then-launch.md).

0001 exited WiiDesk before every launch because a second `steam://rungameid` from a running shortcut was expected to close WiiDesk, kill it, or be refused. A test on the couch PC on Dec 8, 2026 showed Steam starts the second game and leaves WiiDesk's `reaper` and process alone, so both run side by side and the game's window takes the screen.

`launch` now starts the title through a transient `systemd-run --user --collect steam steam://rungameid/<id>` unit, so Steam's launch client keeps a clean environment and the game is still Steam's own child (overlay, Guide, Steam Input). WiiDesk then:

1. stops reading the controller (`input::pause`), because gilrs sees every pad whether or not the window has focus;
2. hides its window once the game's `reaper SteamLaunch AppId=` process appears, and the page stops its menu music;
3. waits for that process to exit, shows the window, resumes input and music, and tells the page to show the welcome-back screen (event `game-over`).

If the game never starts within 90 seconds the window comes back without the welcome-back screen.

Cost: the hidden menu keeps its web process in memory, about 0.8 GB and 3 percent of one core on the couch PC while a game runs.
