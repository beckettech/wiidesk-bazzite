use std::borrow::Cow;
use std::fs;
use std::path::{Component, Path, PathBuf};

use percent_encoding::percent_decode_str;
use tauri::http::{Request, Response, StatusCode, header::CONTENT_TYPE};
use tauri::utils::mime_type::MimeType;
use tauri::{AppHandle, Manager};

const PACK_DIRS: [&str; 3] = ["assets", "audio", "fonts"];

pub fn dir(app: &AppHandle) -> Option<PathBuf> {
    app.path().data_dir().ok().map(|data| data.join("wiidesk-bazzite").join("pack"))
}

pub fn pack_path(pack: &Path, request_path: &str) -> Option<PathBuf> {
    let relative = Path::new(request_path);
    let mut components = relative.components();
    let first = components.next()?;
    let in_pack_dir = PACK_DIRS.iter().any(|dir| first == Component::Normal(dir.as_ref()));
    let plain = relative.components().all(|c| matches!(c, Component::Normal(_)));
    (in_pack_dir && plain && components.next().is_some()).then(|| pack.join(relative))
}

pub fn serve(app: &AppHandle, request: Request<Vec<u8>>) -> Response<Cow<'static, [u8]>> {
    let decoded = percent_decode_str(request.uri().path()).decode_utf8_lossy();
    let path = match decoded.trim_start_matches('/') {
        "" => "index.html",
        path => path,
    };
    let from_pack = dir(app)
        .and_then(|pack| pack_path(&pack, path))
        .and_then(|file| fs::read(file).ok())
        .map(|bytes| (bytes, MimeType::parse_from_uri(path).to_string()));
    let assets = app.asset_resolver();
    let bundled = || {
        assets
            .iter()
            .any(|(key, _)| key.trim_start_matches('/') == path)
            .then(|| assets.get(path.to_owned()))
            .flatten()
            .map(|asset| (asset.bytes, asset.mime_type))
    };
    let found = from_pack.or_else(bundled);
    let response = Response::builder();
    match found {
        Some((bytes, mime)) => response.header(CONTENT_TYPE, mime).body(Cow::Owned(bytes)),
        None => response.status(StatusCode::NOT_FOUND).body(Cow::Borrowed(&[][..])),
    }
    .expect("static response parts are valid")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn maps_pack_dirs_into_the_pack() {
        let pack = Path::new("/home/user/.local/share/wiidesk-bazzite/pack");
        assert_eq!(
            pack_path(pack, "fonts/FOT-Rodin Pro B.otf"),
            Some(pack.join("fonts/FOT-Rodin Pro B.otf"))
        );
        assert_eq!(pack_path(pack, "audio/bg-music.mp3"), Some(pack.join("audio/bg-music.mp3")));
    }

    #[test]
    fn keeps_app_code_and_traversal_out_of_the_pack() {
        let pack = Path::new("/pack");
        for path in [
            "index.html",
            "js/nav.js",
            "audio",
            "audio/../../etc/passwd",
            "/etc/passwd",
        ] {
            assert_eq!(pack_path(pack, path), None, "{path}");
        }
    }
}
