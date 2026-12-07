# 0004: Upstream CSS and markup as the base, art and text from the local pack

Status: accepted, replaces the hand-written chrome from M0 to M2.

## Why

The menu looked like "a WiiDesk-style launcher", not WiiDesk. The cause was our own CSS and markup: spacing, frame shapes, hover states and the clock were close but never the same. The bar is that it passes for the Windows release, so the base is now upstream's code at d5beb90, the commit the release video shows. It is AGPL-3.0, already credited in NOTICE.

## What changed

- `ui/css/base.css` is upstream's base sheet, untouched. `ui/css/style.css` is upstream's menu sheet plus a small layer of our own rules, each marked as ours.
- Upstream styles things with `:hover`. A controller or the stick pointer has no hover, so every `:hover` rule that matters is mirrored with `.focused` and Nav sets that class. Pointer, D-pad and mouse therefore look identical.
- Images are referenced as `assets/...` and come from the pack. Without the pack they are missing and the menu is plain; that is the documented price of keeping Nintendo files out of the repository.
- Nintendo text and stock channels no longer live in the repository: the health-and-safety screen is `assets/splash.html` and the five stock channels are `assets/default-channels.json` plus `channelart/<id>/channel.html` in the pack. Stock channels are listed first, then the user's, then Steam imports.
- The clock is 12-hour with small AM/PM and the date is month/day. This differs from upstream on purpose.

## Loops and Ken Burns

- A loop is `pack/loops/<rungameid>.webm|mp4|webp|gif`, found by the same id the channel uses. Rust returns the URL, the UI plays it muted and looping in the tile and banner.
- Without a loop, the focused tile slowly pans and zooms the game's Steam hero image (`motion.js`). It stops under `prefers-reduced-motion` or the `reduceMotion` setting.
- WebKitGTK's GStreamer cannot read media from a custom scheme, so loop videos go through blob URLs like sound does in [ADR 0002](0002-sound-through-blob-urls.md).

## Not done

Upstream's disc-insert spin is not reproduced; its CSS keeps the disc off-screen, so upstream does not show it either. The welcome-back screen is reproduced for returns to the menu; see docs/designs/return-to-wiidesk.md.
