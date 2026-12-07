use std::fs;
use std::path::Path;
use std::process::Command;
use std::thread::sleep;
use std::time::{Duration, Instant};

use crate::launch::RUN_GAME;
use crate::steam::shortcut_game_id;

const START_TIMEOUT: Duration = Duration::from_secs(90);
const POLL: Duration = Duration::from_millis(500);

pub fn request(mut args: impl Iterator<Item = String>) -> Option<(u64, u64)> {
    if args.next()? != "--keep" {
        return None;
    }
    Some((args.next()?.parse().ok()?, args.next()?.parse().ok()?))
}

pub fn home_id(steam_game_id: Option<&str>) -> Option<u64> {
    let id: u64 = steam_game_id?.parse().ok()?;
    Some(if id > u64::from(u32::MAX) { id } else { shortcut_game_id(id as u32) })
}

fn app_id(game: u64) -> u64 {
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

fn menu_running(proc: &Path) -> bool {
    any_process(proc, |args| {
        args.first().is_some_and(|exe| exe.ends_with("/wiidesk-bazzite")) && !args.contains(&"--keep")
    })
}

fn wait_for_game(proc: &Path, app: u64, start_timeout: Duration, poll: Duration) {
    let begun = Instant::now();
    while !reaper_running(proc, app) && begun.elapsed() < start_timeout {
        sleep(poll);
    }
    while reaper_running(proc, app) {
        sleep(poll);
    }
}

fn steam_run(id: u64) {
    let _ = Command::new("steam").arg(format!("{RUN_GAME}{id}")).status();
}

pub fn run(game: u64, home: u64) {
    let proc = Path::new("/proc");
    steam_run(game);
    wait_for_game(proc, app_id(game), START_TIMEOUT, POLL);
    if !menu_running(proc) {
        if let Some(dir) = crate::welcome::keeper_data_dir() {
            crate::welcome::mark(&dir);
        }
        steam_run(home);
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
    fn only_keep_requests_start_the_keeper() {
        let args = |s: &[&str]| s.iter().map(|a| a.to_string()).collect::<Vec<_>>().into_iter();
        assert_eq!(request(args(&["--keep", "17552810440947990528", "15348856846869856256"])), Some((17_552_810_440_947_990_528, 15_348_856_846_869_856_256)));
        assert_eq!(request(args(&[])), None);
        assert_eq!(request(args(&["--keep", "1"])), None);
        assert_eq!(request(args(&["--keep", "x", "2"])), None);
        assert_eq!(request(args(&["--other", "1", "2"])), None);
    }

    #[test]
    fn the_menu_id_is_the_steam_game_id_or_a_shortcut_app_id_made_64_bit() {
        assert_eq!(home_id(Some("15348856846869856256")), Some(15_348_856_846_869_856_256));
        assert_eq!(home_id(Some("3573705216")), Some(shortcut_game_id(3_573_705_216)));
        assert_eq!(home_id(Some("nope")), None);
        assert_eq!(home_id(None), None);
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
    fn the_menu_counts_as_running_except_for_the_keeper_itself() {
        let tree = Tree::new();
        process(&tree, 20, &["/home/user/.local/opt/wiidesk-bazzite/wiidesk-bazzite", "--keep", "1", "2"]);
        assert!(!menu_running(&tree.0));
        process(&tree, 21, &["/home/user/.local/opt/wiidesk-bazzite/wiidesk-bazzite"]);
        assert!(menu_running(&tree.0));
    }

    #[test]
    fn waiting_ends_when_the_game_exits_or_never_starts() {
        let tree = Tree::new();
        let started = Instant::now();
        wait_for_game(&tree.0, 5, Duration::from_millis(60), Duration::from_millis(10));
        assert!(started.elapsed() >= Duration::from_millis(60));
        process(&tree, 30, &["reaper", "SteamLaunch", "AppId=5"]);
        let dir = tree.0.join("30");
        let ender = std::thread::spawn(move || {
            sleep(Duration::from_millis(80));
            fs::remove_dir_all(dir).unwrap();
        });
        let started = Instant::now();
        wait_for_game(&tree.0, 5, Duration::from_secs(5), Duration::from_millis(10));
        assert!(started.elapsed() >= Duration::from_millis(80) && started.elapsed() < Duration::from_secs(5));
        ender.join().unwrap();
    }
}
