# Steam flash when a game returns to WiiDesk

Status: design only, Dec 8, 2026. Needs the owner's OK before any code.

## Why Steam shows

WiiDesk is a Steam shortcut. When it launches a game it exits (ADR 0001), so Steam's library is the only thing gamescope has to show. When the game ends, Steam closes the game's window and shows its own library again. The helper (`wiidesk-bazzite --keep`, see `return-to-wiidesk.md`) notices the game's `reaper` process is gone and asks Steam to start WiiDesk with `steam://rungameid/<menu id>`. Steam then starts WiiDesk as a new game: it loads the runtime, the binary and the webview. The gap between the game window closing and the WiiDesk window drawing is the flash. Earlier notes put it at about 0.5 to 1.5 s, not measured precisely yet.

Two separate causes:
1. WiiDesk is not running during the gap, so nothing of ours can cover it.
2. Steam treats WiiDesk as a game it has to launch, so the relaunch pays Steam's startup path again.

## Options

### A. Keep WiiDesk running, hidden, while the game plays

WiiDesk stops exiting on launch. It hides its window, the helper starts the game through Steam, and when the game ends WiiDesk shows its window again.

- Pros: no relaunch, so no Steam startup cost. The welcome-back screen can show right away.
- Cons: Steam runs one game at a time per shortcut session. Starting a game from a running WiiDesk shortcut may make Steam close WiiDesk or refuse, and this is untested. Two windows in gamescope means focus and input questions. Changes the launch flow in ADR 0001.

### B. A cover window owned by the helper

The helper, which already runs with no window, opens a plain full-screen black or Wii-style window just before the game exits, above Steam, and closes it once the WiiDesk window is up.

- Pros: covers the flash without changing how games launch.
- Cons: the helper has to know the game is about to exit, and it only sees the `reaper` disappear, which is the same moment Steam shows its library. In gamescope a second client's window may not be allowed on top of the focused app. Needs a GUI toolkit in the helper. This is the shelved overlay work.

### C. Launch games without Steam's shortcut handoff (wrapper)

WiiDesk starts the game directly (for example the game's own binary or `flatpak run`) instead of `steam://rungameid`, and stays alive hidden.

- Pros: full control of the switch back.
- Cons: loses Steam Input layouts, playtime, controller configs and Proton setup that Steam applies per shortcut. Breaks the Steam-based Disc, YouTube and Heroic paths. Large change.

### D. Gamescope focus order

Ask gamescope to keep showing the last frame, or to prefer our window.

- Pros: no new window.
- Cons: gamescope has no public option for holding a frame across app switches, and we should not patch gamescope. Not practical.

### E. Leave it, and shorten the gap

Keep the current flow. Measure the gap on the couch PC, and cut what we can: start the relaunch earlier (watch the game process itself, not only `reaper`), and preload nothing else.

- Pros: no new moving parts, no risk to launching.
- Cons: the flash gets shorter but does not go away.

## Recommendation

Measure first, then try A on the couch PC as a test build.

1. Measure the flash on the couch PC with a short screen recording of a Dolphin close, and note where the time goes (Steam closing the game, Steam starting WiiDesk, webview load).
2. If the flash is mostly Steam starting WiiDesk again, test option A in a branch: WiiDesk hides instead of exiting, and the helper starts the game. Check whether Steam lets WiiDesk stay alive while another game runs.
3. If Steam closes WiiDesk anyway, fall back to E. Keep B shelved with the overlay work, and do not use C or D.

## Self Goldfish review

- Comprehension: the doc separates the two causes (WiiDesk not running, Steam relaunch cost). Clear.
- Design: option A is unproven. The claim that Steam may close WiiDesk is a guess until tested, and the doc says so. Fine.
- Missing: no number for the current gap. Added as step 1 of the recommendation.
- Scope: nothing here changes autostart or session settings.
- Nit: B and the shelved overlay are the same idea. Say so once. Done in B's cons.
