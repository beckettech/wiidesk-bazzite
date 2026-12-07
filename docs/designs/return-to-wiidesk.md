# Return to WiiDesk when a game exits

Status: approved by Beck on Dec 7, 2026 (2:17 PM ET) for this scope only. The in-game HOME overlay, a Decky shim and Guide button capture are shelved; Steam's own in-game menu stays.

## Problem

`launch` schedules `steam steam://rungameid/<id>` and exits WiiDesk (ADR 0001). When the game ends, nothing starts WiiDesk again, so Steam's library is what Beck sees.

## Change

WiiDesk starts a small helper instead of calling `steam` directly. The helper is the same binary run as `wiidesk-bazzite --keep <game id> <menu id>`, started through the same transient `systemd-run --user --collect --on-active=2` unit as before. It has no Tauri window and needs no display of its own.

The helper:
1. runs `steam steam://rungameid/<game id>`;
2. waits up to 90 seconds for Steam's `reaper SteamLaunch AppId=<app>` process of that game to appear, then waits for it to exit (`/proc` scan every 500 ms; a shortcut id is `appid << 32 | 0x02000000`, so the watched app id is `id >> 32`, and a store game uses its own id);
3. runs `steam steam://rungameid/<menu id>`, unless WiiDesk is already running (Beck started it by hand).

The menu id is WiiDesk's own Steam id, read from `SteamGameId` in its environment. A 64-bit value is used as is, and a 32-bit one is turned into a shortcut id. Without `SteamGameId` (WiiDesk started outside Steam) `launch` keeps the old direct call and no helper runs.

The YouTube channel goes through the same path, so closing Brave also returns to WiiDesk.

Nothing is installed, enabled or autostarted. The unit is transient and ends when the helper exits or the session ends.

## Not built

- No black splash over Steam's UI during the relaunch gap: it needs an overlay window, which is the shelved overlay work. The gap is measured on the couch PC instead.
- No Close or HOME button over the game, no Decky plugin, no button capture.

## Tests

- `keeper` unit tests: argument parsing, menu id from `SteamGameId`, shortcut and store app ids, reaper matching against a fake `/proc`, the menu counted as running except for the helper itself, and the wait ending on exit or on a game that never starts.
- Couch check with Dolphin through the Disc Channel, then a clean close; never a Fortnite or anti-cheat game.

## Open points checked on the couch PC

- The exact `SteamGameId` value Steam gives WiiDesk.
- The `AppId=` value in a shortcut game's `reaper` command line.
- How long Steam's UI shows before WiiDesk is back.
