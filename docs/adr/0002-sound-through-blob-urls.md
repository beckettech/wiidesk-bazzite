# 0002: Play sounds through blob URLs inside Tauri

On Linux the UI is served from the custom `wiidesk://` scheme (so the local asset pack can override bundled files). WebKitGTK's GStreamer media player does not load media from custom URI schemes: `new Audio('audio/x.mp3')` fails at once with `FormatError`, while `fetch` of the same URL works.

Inside Tauri, `soundUrl` fetches each sound once and plays it from a `blob:` URL, which the media player accepts. Outside Tauri (the headless Chrome tests, a plain browser) the relative path is used as before.
