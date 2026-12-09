use std::fs;
use std::path::Path;
use std::thread::sleep;
use std::time::{Duration, Instant};

pub const START_TIMEOUT: Duration = Duration::from_secs(90);
pub const POLL: Duration = Duration::from_millis(250);

pub fn app_id(game: u64) -> u64 {
    if game > u64::from(u32::MAX) { game >> 32 } else { game }
}

fn any_process(proc: &Path, matches: impl Fn(&[&str]) -> bool) -> bool {
    let Ok(dir) = fs::read_dir(proc) else { return false };
    dir.flatten()
        .filter(|entry| entry.file_name().to_string_lossy().bytes().all(|b| b.is_ascii_digit()))
        .filter_map(|entry| fs::read(entry.path().join("cmdline")).ok())
        .any(|raw| matches(&String::from_utf8_lossy(&raw).split('\0').collect::<Vec<_>>()))
}

fn reaper_running(proc: &Path, app: u64) -> bool {
    let tag = format!("AppId={app}");
    any_process(proc, |args| args.contains(&"SteamLaunch") && args.contains(&tag.as_str()))
}

pub fn wait_for_start(proc: &Path, app: u64, timeout: Duration, poll: Duration) -> bool {
    let begun = Instant::now();
    while !reaper_running(proc, app) {
        if begun.elapsed() >= timeout {
            return false;
        }
        sleep(poll);
    }
    true
}

pub fn wait_for_exit(proc: &Path, app: u64, poll: Duration) {
    while reaper_running(proc, app) {
        sleep(poll);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testutil::Tree;

    fn process(tree: &Tree, pid: u32, args: &[&str]) {
        tree.write(&format!("{pid}/cmdline"), args.join("\0"));
    }

    #[test]
    fn a_shortcut_game_is_watched_by_its_app_id_and_a_store_game_by_its_own_id() {
        assert_eq!(app_id(17_552_810_440_947_990_528), 4_086_832_152);
        assert_eq!(app_id(1_145_360), 1_145_360);
    }

    #[test]
    fn the_reaper_of_the_game_is_found_and_other_apps_are_not() {
        let tree = Tree::new();
        process(&tree, 10, &["reaper", "SteamLaunch", "AppId=4086832152", "--", "dolphin"]);
        process(&tree, 11, &["reaper", "SteamLaunch", "AppId=40868321520", "--", "other"]);
        process(&tree, 12, &["sleep", "AppId=620"]);
        tree.write("self/cmdline", "x");
        assert!(reaper_running(&tree.0, 4_086_832_152));
        assert!(!reaper_running(&tree.0, 620));
        assert!(!reaper_running(&tree.0, 408_683_215));
    }

    #[test]
    fn waiting_gives_up_when_the_game_never_starts_and_ends_when_it_exits() {
        let tree = Tree::new();
        let started = Instant::now();
        assert!(!wait_for_start(&tree.0, 5, Duration::from_millis(60), Duration::from_millis(10)));
        assert!(started.elapsed() >= Duration::from_millis(60));
        process(&tree, 30, &["reaper", "SteamLaunch", "AppId=5"]);
        assert!(wait_for_start(&tree.0, 5, Duration::from_secs(5), Duration::from_millis(10)));
        let dir = tree.0.join("30");
        let ender = std::thread::spawn(move || {
            sleep(Duration::from_millis(80));
            fs::remove_dir_all(dir).unwrap();
        });
        let started = Instant::now();
        wait_for_exit(&tree.0, 5, Duration::from_millis(10));
        assert!(started.elapsed() >= Duration::from_millis(80) && started.elapsed() < Duration::from_secs(5));
        ender.join().unwrap();
    }
}
