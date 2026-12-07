use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

use tauri::{AppHandle, Manager};

const MARKER: &str = "return.flag";
const FRESH: Duration = Duration::from_secs(120);

fn data_dir(app: &AppHandle) -> Option<PathBuf> {
    app.path().data_dir().ok().map(|data| data.join("wiidesk-bazzite"))
}

pub fn keeper_data_dir() -> Option<PathBuf> {
    let xdg = std::env::var_os("XDG_DATA_HOME").filter(|value| !value.is_empty()).map(PathBuf::from);
    let home = std::env::var_os("HOME").map(|home| PathBuf::from(home).join(".local/share"));
    xdg.or(home).map(|data| data.join("wiidesk-bazzite"))
}

pub fn mark(dir: &Path) {
    let _ = fs::create_dir_all(dir);
    let _ = fs::write(dir.join(MARKER), b"");
}

pub fn take(dir: &Path, now: SystemTime, fresh: Duration) -> bool {
    let marker = dir.join(MARKER);
    let Ok(modified) = fs::metadata(&marker).and_then(|meta| meta.modified()) else { return false };
    let _ = fs::remove_file(&marker);
    now.duration_since(modified).map_or(true, |age| age <= fresh)
}

#[tauri::command]
pub fn take_return_marker(app: AppHandle) -> bool {
    data_dir(&app).is_some_and(|dir| take(&dir, SystemTime::now(), FRESH))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testutil::Tree;

    #[test]
    fn a_fresh_marker_is_taken_once() {
        let tree = Tree::new();
        assert!(!take(&tree.0, SystemTime::now(), FRESH));
        mark(&tree.0);
        assert!(take(&tree.0, SystemTime::now(), FRESH));
        assert!(!take(&tree.0, SystemTime::now(), FRESH));
    }

    #[test]
    fn a_stale_marker_is_dropped_without_counting() {
        let tree = Tree::new();
        mark(&tree.0);
        let later = SystemTime::now() + Duration::from_secs(3600);
        assert!(!take(&tree.0, later, FRESH));
        assert!(!tree.0.join(MARKER).exists());
    }
}
