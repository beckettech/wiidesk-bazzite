# 0003: Serve Steam art through the app scheme

Tile art lives in Steam's folders (`userdata/<account>/config/grid/` and `appcache/librarycache/`), outside the app's own assets. The webview cannot read those paths directly, and copying images into localStorage would hit its size limit with a large library.

Rust returns `steam-art/<path under the Steam folder>` for each channel and serves it from the existing `wiidesk://` handler. `steam::art_path` accepts only:

- `userdata/<digits>/config/grid/<file>`, and `appcache/librarycache/` up to three levels deep;
- plain path components, no `..` or absolute paths;
- `jpg`, `jpeg`, `png` or `webp` files;
- a path that, after resolving symlinks, is still inside `userdata` or `appcache/librarycache`.

Everything else in the Steam folder (`shortcuts.vdf`, `localconfig.vdf`, login files) is never served.
