# WiiDesk for Bazzite

A Wii-style channel menu for Bazzite in Steam Game Mode. It is a Linux fork of [WiiDesk](https://github.com/WiiDesk/WiiDesk), which comes from [Onliine](https://github.com/jerosajose/onliine) by JerosGamer89. The web UI runs in a Tauri 2 shell, and controller input is read in Rust.

Status: menu on WiiDesk's own CSS, sound, controller navigation, launch bridge, Steam import with grid art, animated loops, a Channel Manager that matches the release video, and a return to the menu when a launched game exits. Boot integration and packaging come later.

WiiDesk for Bazzite is not affiliated with or endorsed by Nintendo. Wii is a trademark of Nintendo. The repository ships no Nintendo assets (see below).

## Controls

| Control | Action |
| --- | --- |
| D-pad or left stick | Move focus. Left and right past the edge turn the page; down from the bottom row goes to the dock. |
| A | Open the focused channel or button, or whatever the pointer is over. |
| B | Back. Does not exit the app on the home grid. |
| LB / RB, LT / RT | Previous and next page. |
| Start | Open the Home menu. ThemeHub's Wii theme uses X or the menu button for this; here it is Start. |
| Right stick | Move the pointer. Hovering a control focuses it. |
| Guide | Left to Steam (Quick Access and the overlay). |

Outside Tauri the same map works with the browser Gamepad API and the keyboard (arrows, Enter, Backspace, Escape, Page Up/Down). Inside Tauri only the Rust events drive the menu, so a press never fires twice.

Under Steam Input, follow [docs/steam-input.md](docs/steam-input.md) so the right stick stays a joystick and Guide stays unbound.

## Launching

Channels launch `steam://rungameid/<id>` (Steam apps and 64-bit non-Steam shortcut ids) or open `https://` links. Anything else is rejected in Rust. To start a game, the app asks Steam to run the title, so the overlay and Steam Input attach to the game, then hides its own window and stops reading the controller. When the game exits the window comes back with the welcome-back screen ([ADR 0006](docs/adr/0006-hidden-menu-while-playing.md), [ADR 0001](docs/adr/0001-yield-then-launch.md)).

## Steam import

At start the app reads Steam's files and adds a channel for each game that is not already on the menu:

- Non-Steam shortcuts from `userdata/<account>/config/shortcuts.vdf`, for the account marked `MostRecent` in `config/loginusers.vdf` (never `userdata/0`). Their ids are the 64-bit `steam://rungameid/` ids.
- Installed Steam games from every library listed in `steamapps/libraryfolders.vdf` (`appmanifest_*.acf`, fully installed only; Proton, Steam Linux Runtime and Steamworks redistributables are skipped).

Steam is found in `~/.local/share/Steam`, `~/.steam/steam` or the Flatpak Steam folder; set `WIIDESK_STEAM_DIR` to point elsewhere. Launcher front-ends (Heroic, Lutris, Bottles, EmuDeck, Steam ROM Manager) are skipped, so their games can sit on the menu as their own channels. Imported channels go after your manual ones and keep the position you give them. A channel you remove stays removed until you reset the channels in settings, which reimports everything. Games that are no longer installed disappear.

Tile art comes from `userdata/<account>/config/grid/` (`<id>.png`, `<id>_hero.png`, `<id>p.png`) and then Steam's `appcache/librarycache`. A game without art gets a plain tile with its first letter. The art is served from the Steam folder through `wiidesk://localhost/steam-art/` for those two folders and image files only ([ADR 0003](docs/adr/0003-steam-art-scheme.md)).

## Nintendo look (local only)

The layout, CSS and markup are WiiDesk's own (AGPL, see NOTICE). The repository ships none of the Nintendo sounds, music, fonts, logos, channel art or text, so without the pack the images are missing and the menu looks plain. Put your copy under:

```
~/.local/share/wiidesk-bazzite/pack/
  assets/       images and SVGs under the names ui/css/style.css uses (bg-pattern.png, cursor.png, ...)
                splash.html          the health and safety screen markup
                default-channels.json the stock channels (disc, mii, photo, shop, news)
  audio/        bg-music.mp3, startup.mp3, button-hover.mp3, ...
  fonts/        the files named in the @font-face rules
  channelart/   <id>/channel.html and images for each stock channel
  loops/        <rungameid>.webm | .mp4 | .webp | .gif, an animated loop for that game
```

A file in the pack replaces the bundled one with the same path. Nothing in that folder is read from or written to this repository. See [ADR 0004](docs/adr/0004-upstream-skin-with-local-pack.md).

### Motion

The focused tile plays its loop if the pack has one for that game's id. Otherwise a slow pan and zoom runs over the game's Steam hero image. Turn it off with the system reduced-motion setting or `reduceMotion` in the settings.

## Install on Bazzite

The binary links against the host's WebKitGTK, so build it in a Fedora container that matches the host (Bazzite 45 is Fedora 45):

```
distrobox create -n wiidesk-build -i registry.fedoraproject.org/fedora-toolbox:45
distrobox enter wiidesk-build -- sudo dnf install -y webkit2gtk4.1-devel gtk3-devel systemd-devel \
  librsvg2-devel openssl-devel libsoup3-devel gcc rust cargo
distrobox enter wiidesk-build -- sh -c 'cd src-tauri && cargo build --release'
```

Copy `src-tauri/target/release/wiidesk-bazzite` and a launcher that exports `WEBKIT_DISABLE_DMABUF_RENDERER=1` to `~/.local/opt/wiidesk-bazzite/`, put your pack in `~/.local/share/wiidesk-bazzite/pack`, then `steamos-add-to-steam` a `.desktop` file named WiiDesk that points at the launcher. Nothing autostarts. To leave the app, press the Steam button and choose Exit Game.

The UI is embedded at build time, so `touch src-tauri/src/main.rs` before rebuilding after a UI-only change.

## Build

Needs Rust 1.92+, WebKitGTK 4.1, GTK 3, and libudev headers. On Debian or Ubuntu:

```
sudo apt install libwebkit2gtk-4.1-dev libgtk-3-dev librsvg2-dev libudev-dev \
  gstreamer1.0-plugins-good gstreamer1.0-libav
cd src-tauri && cargo build --release
```

Sound needs a GStreamer audio sink (`gstreamer1.0-pulseaudio` or PipeWire's GStreamer plugin) and an MP3 decoder.

Tests:

```
cd src-tauri && cargo test
cd tests/ui && npm install && npx playwright test
```

The UI tests load `ui/index.html` in headless Chrome and inject gamepad, keyboard, and Rust-style events, because the WebKitGTK webview cannot be driven over CDP.

## License

AGPL-3.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE) for credits and the upstream commit this code came from.
