# WiiDesk for Bazzite

A Wii-style channel menu for Bazzite in Steam Game Mode. It is a Linux fork of [WiiDesk](https://github.com/WiiDesk/WiiDesk), which comes from [Onliine](https://github.com/jerosajose/onliine) by JerosGamer89. The web UI runs in a Tauri 2 shell, and controller input is read in Rust.

Status: milestones M0 and M1 (menu, sound, controller navigation, launch bridge). Steam shortcut import, boot integration, and packaging come later.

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

Under Steam Input, use the template in `steam-input/` so the right stick stays a joystick and Guide stays unbound.

## Launching

Channels launch `steam://rungameid/<id>` (Steam apps and 64-bit non-Steam shortcut ids) or open `https://` links. Anything else is rejected in Rust. To start a game, the app exits and asks Steam to run the title, so the overlay and Steam Input attach to the game ([ADR 0001](docs/adr/0001-yield-then-launch.md)).

## Nintendo look (local only)

This repository ships no Nintendo sounds, music, fonts, logos, or channel art. It has neutral CSS chrome and original placeholder tones. If you own a copy of those files, put them under:

```
~/.local/share/wiidesk-bazzite/pack/
  audio/   bg-music.mp3, startup.mp3, button-hover.mp3, ...
  fonts/   the font files named in ui/css/style.css (@font-face rules)
  assets/  bg-pattern.png, bottom-bg.png, bottom-title.png, wii-logo.svg, ...
```

A file in the pack replaces the bundled one with the same path. Nothing in that folder is read from or written to this repository.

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
