use std::borrow::Cow;
use std::fs;
use std::path::{Component, Path, PathBuf};

use percent_encoding::percent_decode_str;
use tauri::http::{Request, Response, StatusCode, header::CONTENT_TYPE};
use tauri::utils::mime_type::MimeType;
use tauri::{AppHandle, Manager};

use crate::steam;


const LOOP_EXTENSIONS: [&str; 4] = ["webm", "mp4", "webp", "gif"];
const PACK_DIRS: [&str; 5] = ["assets", "audio", "fonts", "loops", "channelart"];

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

pub fn loop_url(pack: &Path, game_id: u64) -> Option<String> {
    LOOP_EXTENSIONS
        .iter()
        .map(|ext| format!("loops/{game_id}.{ext}"))
        .find(|relative| pack.join(relative).is_file())
}

pub fn serve(app: &AppHandle, request: Request<Vec<u8>>) -> Response<Cow<'static, [u8]>> {
    let decoded = percent_decode_str(request.uri().path()).decode_utf8_lossy();
    let path = match decoded.trim_start_matches('/') {
        "" => "index.html",
        path => path,
    };
    let found = if path.starts_with(steam::ART_PREFIX) {
        steam::root()
            .and_then(|root| steam::art_path(&root, path))
            .and_then(|file| fs::read(&file).ok().map(|bytes| (bytes, MimeType::parse_from_uri(path).to_string())))
    } else {
        from_pack(app, path).or_else(|| bundled(app, path))
    };
    let response = Response::builder();
    match found {
        Some((bytes, mime)) => response.header(CONTENT_TYPE, mime).body(Cow::Owned(bytes)),
        None => response.status(StatusCode::NOT_FOUND).body(Cow::Borrowed(&[][..])),
    }
    .expect("static response parts are valid")
}

fn from_pack(app: &AppHandle, path: &str) -> Option<(Vec<u8>, String)> {
    let file = pack_path(&dir(app)?, path)?;
    Some((fs::read(file).ok()?, MimeType::parse_from_uri(path).to_string()))
}

fn bundled(app: &AppHandle, path: &str) -> Option<(Vec<u8>, String)> {
    let assets = app.asset_resolver();
    assets.iter().any(|(key, _)| key.trim_start_matches('/') == path).then_some(())?;
    assets.get(path.to_owned()).map(|asset| (asset.bytes, asset.mime_type))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testutil::Tree;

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
    fn loops_are_found_by_game_id_with_video_before_images() {
        let tree = Tree::new();
        tree.write("loops/17552810437114855424.gif", "gif");
        tree.write("loops/17552810437114855424.webm", "webm");
        tree.write("loops/620.webp", "webp");
        tree.write("loops/730.txt", "text");
        let url = |id| loop_url(&tree.0, id);
        assert_eq!(url(17_552_810_437_114_855_424), Some("loops/17552810437114855424.webm".into()));
        assert_eq!(url(620), Some("loops/620.webp".into()));
        assert_eq!(url(730), None);
        assert_eq!(url(400), None);
    }

    #[test]
    fn loops_are_served_from_the_pack() {
        let pack = Path::new("/pack");
        assert_eq!(pack_path(pack, "loops/620.webm"), Some(pack.join("loops/620.webm")));
        assert_eq!(pack_path(pack, "loops/../config.json"), None);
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
