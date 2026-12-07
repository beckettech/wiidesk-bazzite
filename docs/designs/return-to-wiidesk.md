# Return to WiiDesk when a game exits

Status: approved by the owner on Dec 7, 2026 for this scope only. The in-game HOME overlay, a Decky shim and Guide button capture are shelved; Steam's own in-game menu stays.

## Problem

`launch` schedules `steam steam://rungameid/<id>` and exits WiiDesk (ADR 0001). When the game ends, nothing starts WiiDesk again, so Steam's library is what you see.

## Change

WiiDesk starts a small helper instead of calling `steam` directly. The helper is the same binary run as `wiidesk-bazzite --keep <game id> <menu id>`, started through the same transient `systemd-run --user --collect --on-active=2` unit as before. It has no Tauri window and needs no display of its own.

The helper:
1. runs `steam steam://rungameid/<game id>`;
2. waits up to 90 seconds for Steam's `reaper SteamLaunch AppId=<app>` process of that game to appear, then waits for it to exit (`/proc` scan every 500 ms; a shortcut id is `appid << 32 | 0x02000000`, so the watched app id is `id >> 32`, and a store game uses its own id);
3. runs `steam steam://rungameid/<menu id>`, unless WiiDesk is already running (started by hand).

The menu id is WiiDesk's own Steam id, read from `SteamGameId` in its environment. A 64-bit value is used as is, and a 32-bit one is turned into a shortcut id. Without `SteamGameId` (WiiDesk started outside Steam) `launch` keeps the old direct call and no helper runs.

The YouTube channel goes through the same path, so closing Brave also returns to WiiDesk.

Nothing is installed, enabled or autostarted. The unit is transient and ends when the helper exits or the session ends.

## Not built

- No black splash over Steam's UI during the relaunch gap: it needs an overlay window, which is the shelved overlay work. The gap is measured on the test PC instead.
- No Close or HOME button over the game, no Decky plugin, no button capture.

## Tests

- `keeper` unit tests: argument parsing, menu id from `SteamGameId`, shortcut and store app ids, reaper matching against a fake `/proc`, the menu counted as running except for the helper itself, and the wait ending on exit or on a game that never starts.
- Couch check with Dolphin through the Disc Channel, then a clean close; never a Fortnite or anti-cheat game.

## Open points checked on the test PC

- The exact `SteamGameId` value Steam gives WiiDesk.
- The `AppId=` value in a shortcut game's `reaper` command line.
- How long Steam's UI shows before WiiDesk is back.

## Welcome-back screen on return

Approved by the owner on Dec 7, 2026. Upstream WiiDesk sets a `wiidesk-skipwarn` flag in `sessionStorage` before it reloads from HOME > Wii Menu > Yes, and then shows `assets/return.gif` (the welcome-back animation) for 3 seconds instead of the health warning. That path is copied as is, because a reload keeps `sessionStorage`.

The helper starts a new WiiDesk process, so `sessionStorage` is empty. Instead the helper writes an empty marker file, `return.flag`, in `~/.local/share/wiidesk-bazzite/` (or `$XDG_DATA_HOME/wiidesk-bazzite/`) just before it asks Steam to start WiiDesk. At startup the page calls the Rust command `take_return_marker`, which deletes the marker and returns true only if it was written in the last 2 minutes. A stale marker from a failed relaunch is deleted and ignored, so a later cold start still shows the health warning.

Presses during the 3 seconds of the welcome-back screen are swallowed, so nothing behind it opens.

The welcome-back markup and CSS are upstream's own: the `.welcomeback` block sits inside `.splash`, so upstream's `.splash div .tip` rule puts the PRO TIP line at the bottom and `.splash .channels` places `return.gif` 70vw wide from 10vh down. An earlier version put `.welcomeback` in its own `.splash` element, which skipped the tip rule and left the tip in the middle of the screen.

The owner asked on Dec 7, 2026 to replace upstream's "Press ESC" with the Wii's HOME Button. The tip now reads "PRO TIP: Press the [HOME icon] HOME Button to open the Wii pause menu", in upstream's position and font, with the icon drawn inline as SVG. The controller's Guide button never reaches WiiDesk: Steam keeps it for Quick Access and the overlay (docs/steam-input.md), and the gamepad code ignores it. The Start button is the one WiiDesk already uses to open its HOME menu, so Start dismisses the welcome-back screen early, and ESC stays as the keyboard fallback. Other buttons and clicks are ignored while it shows.
