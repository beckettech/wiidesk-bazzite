use std::fs;
use std::path::{Component, Path, PathBuf};

use percent_encoding::{AsciiSet, NON_ALPHANUMERIC, utf8_percent_encode};
use serde::Serialize;

use crate::launch::RUN_GAME;
use crate::vdf::{self, Value};

const SHORTCUT_TYPE: u64 = 0x0200_0000;
const INSTALLED: u64 = 4;
const SKIPPED_APP_IDS: [u64; 1] = [228_980];
const SKIPPED_NAME_PREFIXES: [&str; 3] = ["Proton", "Steam Linux Runtime", "Steamworks Common"];
const SKIPPED_LAUNCHERS: [&str; 6] = ["heroic", "heroic games launcher", "lutris", "bottles", "emudeck", "steam rom manager"];

fn is_launcher_shortcut(title: &str) -> bool {
    let name = title.trim().to_ascii_lowercase();
    SKIPPED_LAUNCHERS.iter().any(|launcher| name == *launcher || name.starts_with(&format!("{launcher} ")))
}

fn has_subcommand(opts: &str, command: &str) -> bool {
    opts.split_whitespace()
        .skip_while(|word| !word.eq_ignore_ascii_case(command))
        .nth(2)
        .is_some()
}

fn is_moonlight_launcher(title: &str, opts: &str) -> bool {
    let name = title.trim().to_ascii_lowercase();
    let opts_l = opts.to_ascii_lowercase();
    let moonlight = name == "moonlight"
        || name.starts_with("moonlight ")
        || opts_l.contains("com.moonlight_stream.moonlight")
        || opts_l.split_whitespace().any(|w| w == "moonlight" || w.ends_with("/moonlight") || w.ends_with("moonlight.exe"));
    moonlight && !has_subcommand(opts, "stream")
}

fn is_disc_backend(exe: &str, opts: &str) -> bool {
    let exe_l = exe.to_ascii_lowercase();
    let opts_l = opts.to_ascii_lowercase();
    let dolphin = exe_l.contains("dolphin")
        || opts_l.contains("org.dolphinemu.dolphin-emu")
        || opts_l.split_whitespace().any(|w| w.contains("dolphin-emu") || w.ends_with("/dolphin") || w.ends_with("dolphin.exe"));
    dolphin && !opts.split_whitespace().any(|w| w == "-e" || w == "--exec" || w.starts_with("-e=") || w.starts_with("--exec="))
}

fn skip_import(shortcut: &Shortcut) -> bool {
    is_launcher_shortcut(&shortcut.title)
        || is_moonlight_launcher(&shortcut.title, &shortcut.launch_options)
        || is_disc_backend(&shortcut.exe, &shortcut.launch_options)
}
struct ArtKind {
    grid_suffixes: &'static [&'static str],
    cache_names: &'static [&'static str],
}

const TILE: ArtKind = ArtKind { grid_suffixes: &["", "_hero", "p"], cache_names: &["header", "library_hero", "library_capsule"] };
const HERO: ArtKind = ArtKind { grid_suffixes: &["_hero"], cache_names: &["library_hero"] };
const IMAGE_EXTENSIONS: [&str; 4] = ["jpg", "jpeg", "png", "webp"];
pub const ART_PREFIX: &str = "steam-art/";
const URL_PATH: &AsciiSet = &NON_ALPHANUMERIC.remove(b'/').remove(b'-').remove(b'_').remove(b'.');

#[derive(Debug, PartialEq, Serialize)]
pub struct Channel {
    pub id: String,
    pub title: String,
    pub target: String,
    pub art: Option<String>,
    pub hero: Option<String>,
    #[serde(rename = "loop")]
    pub loop_src: Option<String>,
}

pub fn shortcut_game_id(appid: u32) -> u64 {
    (u64::from(appid) << 32) | SHORTCUT_TYPE
}

fn crc32(data: &[u8]) -> u32 {
    !data.iter().fold(!0u32, |crc, &byte| {
        (0..8).fold(crc ^ u32::from(byte), |c, _| if c & 1 == 1 { (c >> 1) ^ 0xEDB8_8320 } else { c >> 1 })
    })
}

fn legacy_shortcut_appid(exe: &str, name: &str) -> u32 {
    crc32(format!("{exe}{name}").as_bytes()) | 0x8000_0000
}

fn read_text(path: &Path) -> Option<Value> {
    vdf::parse_text(&fs::read_to_string(path).ok()?).ok()
}

pub fn root() -> Option<PathBuf> {
    let home = std::env::var_os("HOME").map(PathBuf::from);
    let from_home = |rel: &str| home.as_ref().map(|h| h.join(rel));
    std::env::var_os("WIIDESK_STEAM_DIR")
        .map(PathBuf::from)
        .into_iter()
        .chain(from_home(".local/share/Steam"))
        .chain(from_home(".steam/steam"))
        .chain(from_home(".var/app/com.valvesoftware.Steam/.local/share/Steam"))
        .find(|dir| dir.join("userdata").is_dir() || dir.join("steamapps").is_dir())
}

fn account_dir(userdata: &Path, account: u64) -> Option<PathBuf> {
    let dir = userdata.join(account.to_string());
    (account != 0 && dir.is_dir()).then_some(dir)
}

pub fn logged_in_user(root: &Path) -> Option<PathBuf> {
    let userdata = root.join("userdata");
    let recent = read_text(&root.join("config/loginusers.vdf"))
        .and_then(|doc| {
            let users = doc.get("users")?;
            users
                .entries()
                .iter()
                .find(|(_, user)| user.number("MostRecent") == Some(1))
                .and_then(|(steamid, _)| steamid.parse::<u64>().ok())
        })
        .and_then(|steamid| account_dir(&userdata, steamid & 0xFFFF_FFFF));
    recent.or_else(|| {
        fs::read_dir(&userdata)
            .ok()?
            .filter_map(Result::ok)
            .filter_map(|entry| account_dir(&userdata, entry.file_name().to_str()?.parse().ok()?))
            .filter_map(|dir| {
                let modified = fs::metadata(dir.join("config/shortcuts.vdf")).ok()?.modified().ok()?;
                Some((modified, dir))
            })
            .max()
            .map(|(_, dir)| dir)
    })
}

struct Shortcut {
    appid: u32,
    title: String,
    exe: String,
    launch_options: String,
}

fn shortcuts(user: &Path) -> Vec<Shortcut> {
    let Some(doc) = fs::read(user.join("config/shortcuts.vdf")).ok().and_then(|b| vdf::parse_binary(&b).ok()) else {
        return Vec::new();
    };
    let Some(list) = doc.get("shortcuts") else { return Vec::new() };
    list.entries()
        .iter()
        .filter_map(|(_, entry)| {
            let title = entry.text("AppName")?.to_owned();
            let exe = entry.text("Exe").unwrap_or_default().to_owned();
            let launch_options = entry.text("LaunchOptions").unwrap_or_default().to_owned();
            let appid = entry
                .number("appid")
                .map(|id| id as u32)
                .unwrap_or_else(|| legacy_shortcut_appid(&exe, &title));
            Some(Shortcut { appid, title, exe, launch_options })
        })
        .collect()
}

fn imported_shortcuts(user: &Path) -> Vec<Shortcut> {
    shortcuts(user).into_iter().filter(|shortcut| !skip_import(shortcut)).collect()
}

pub fn disc_target(root: &Path) -> Option<String> {
    let user = logged_in_user(root)?;
    shortcuts(&user)
        .into_iter()
        .find(|shortcut| is_disc_backend(&shortcut.exe, &shortcut.launch_options))
        .map(|shortcut| format!("{RUN_GAME}{}", shortcut_game_id(shortcut.appid)))
}

struct App {
    appid: u64,
    title: String,
}

fn library_dirs(root: &Path) -> Vec<PathBuf> {
    let doc = read_text(&root.join("steamapps/libraryfolders.vdf"));
    let listed = doc
        .iter()
        .filter_map(|doc| doc.get("libraryfolders"))
        .flat_map(Value::entries)
        .filter_map(|(_, folder)| folder.text("path"))
        .map(PathBuf::from);
    let mut dirs = vec![root.to_path_buf()];
    for dir in listed {
        if !dirs.contains(&dir) {
            dirs.push(dir);
        }
    }
    dirs
}

fn read_manifest(path: &Path) -> Option<App> {
    let doc = read_text(path)?;
    let state = doc.get("AppState")?;
    let appid = state.number("appid")?;
    let title = state.text("name")?;
    let installed = state.number("StateFlags").is_none_or(|flags| flags & INSTALLED != 0);
    let tool = SKIPPED_APP_IDS.contains(&appid) || SKIPPED_NAME_PREFIXES.iter().any(|p| title.starts_with(p));
    (installed && !tool).then(|| App { appid, title: title.to_owned() })
}

fn installed_apps(root: &Path) -> Vec<App> {
    let mut apps: Vec<App> = Vec::new();
    for library in library_dirs(root) {
        let Ok(entries) = fs::read_dir(library.join("steamapps")) else { continue };
        for entry in entries.filter_map(Result::ok) {
            let name = entry.file_name();
            let name = name.to_string_lossy();
            if !(name.starts_with("appmanifest_") && name.ends_with(".acf")) {
                continue;
            }
            if let Some(app) = read_manifest(&entry.path()).filter(|app| !apps.iter().any(|a| a.appid == app.appid)) {
                apps.push(app);
            }
        }
    }
    apps.sort_by_cached_key(|app| app.title.to_lowercase());
    apps
}

fn with_image_extension(dir: &Path, stem: &str) -> Option<PathBuf> {
    IMAGE_EXTENSIONS.iter().map(|ext| dir.join(format!("{stem}.{ext}"))).find(|p| p.is_file())
}

fn cache_art(root: &Path, appid: u64, names: &[&str]) -> Option<PathBuf> {
    let cache = root.join("appcache/librarycache");
    let flat = |name: &str| with_image_extension(&cache, &format!("{appid}_{name}"));
    let nested = |name: &str| {
        let dir = cache.join(appid.to_string());
        with_image_extension(&dir, name).or_else(|| {
            fs::read_dir(&dir)
                .ok()?
                .filter_map(Result::ok)
                .filter(|e| e.path().is_dir())
                .find_map(|sub| with_image_extension(&sub.path(), name))
        })
    };
    names.iter().find_map(|name| flat(name).or_else(|| nested(name)))
}

fn art_url(root: &Path, file: &Path) -> Option<String> {
    let relative = file.strip_prefix(root).ok()?.to_str()?;
    Some(format!("{ART_PREFIX}{}", utf8_percent_encode(relative, URL_PATH)))
}

fn find_art(root: &Path, user: Option<&Path>, ids: (u64, Option<u64>), kind: &ArtKind) -> Option<String> {
    let grid = user.map(|u| u.join("config/grid"));
    let custom = grid.as_ref().and_then(|dir| {
        kind.grid_suffixes.iter().find_map(|suffix| with_image_extension(dir, &format!("{}{suffix}", ids.0)))
    });
    let file = custom.or_else(|| cache_art(root, ids.1?, kind.cache_names))?;
    art_url(root, &file)
}

#[tauri::command]
pub fn steam_import(app: tauri::AppHandle) -> Vec<Channel> {
    let pack = crate::pack::dir(&app);
    root().map(|root| import(&root, pack.as_deref())).unwrap_or_default()
}

#[tauri::command]
pub fn disc_launch_target() -> Option<String> {
    root().as_deref().and_then(disc_target)
}

fn channel(root: &Path, user: Option<&Path>, pack: Option<&Path>, id: String, title: String, game_id: u64, ids: (u64, Option<u64>)) -> Channel {
    Channel {
        id,
        title,
        target: format!("{RUN_GAME}{game_id}"),
        art: find_art(root, user, ids, &TILE),
        hero: find_art(root, user, ids, &HERO),
        loop_src: pack.and_then(|pack| crate::pack::loop_url(pack, game_id)),
    }
}

fn import(root: &Path, pack: Option<&Path>) -> Vec<Channel> {
    let user = logged_in_user(root);
    let user = user.as_deref();
    let from_shortcuts = user.iter().flat_map(|u| imported_shortcuts(u)).map(|s| {
        let appid = u64::from(s.appid);
        channel(root, user, pack, format!("shortcut-{appid}"), s.title, shortcut_game_id(s.appid), (appid, None))
    });
    let from_apps = installed_apps(root)
        .into_iter()
        .map(|app| channel(root, user, pack, format!("steam-{}", app.appid), app.title, app.appid, (app.appid, Some(app.appid))));
    from_shortcuts.chain(from_apps).collect()
}

pub fn art_path(root: &Path, request_path: &str) -> Option<PathBuf> {
    let relative = request_path.strip_prefix(ART_PREFIX).unwrap_or(request_path);
    let path = Path::new(relative);
    let parts: Vec<_> = path
        .components()
        .map(|c| match c {
            Component::Normal(part) => part.to_str(),
            _ => None,
        })
        .collect::<Option<_>>()?;
    let in_grid = matches!(parts[..], ["userdata", account, "config", "grid", _] if account.bytes().all(|b| b.is_ascii_digit()));
    let in_cache = matches!(parts[..], ["appcache", "librarycache", ref rest @ ..] if (1..=3).contains(&rest.len()));
    let image = path.extension().and_then(|e| e.to_str()).is_some_and(|e| IMAGE_EXTENSIONS.contains(&e.to_ascii_lowercase().as_str()));
    if !(in_grid || in_cache) || !image {
        return None;
    }
    let resolved = root.join(path).canonicalize().ok()?;
    let allowed = if in_grid { root.join("userdata") } else { root.join("appcache/librarycache") };
    resolved.starts_with(allowed.canonicalize().ok()?).then_some(resolved)
}

#[cfg(test)]
mod tests {
    use std::time::{Duration, SystemTime};

    use super::*;
    use crate::testutil::Tree;

    const BASE: u64 = 76_561_197_960_265_728;

    fn shortcuts_vdf(entries: &[(Option<u32>, &str, &str)]) -> Vec<u8> {
        let with_opts: Vec<_> = entries.iter().map(|&(appid, name, exe)| (appid, name, exe, "")).collect();
        shortcuts_vdf_opts(&with_opts)
    }

    fn shortcuts_vdf_opts(entries: &[(Option<u32>, &str, &str, &str)]) -> Vec<u8> {
        let mut doc = b"\x00shortcuts\0".to_vec();
        for (i, (appid, name, exe, opts)) in entries.iter().enumerate() {
            doc.extend(format!("\x00{i}\0").as_bytes());
            if let Some(id) = appid {
                doc.extend(b"\x02appid\0");
                doc.extend(id.to_le_bytes());
            }
            doc.extend(format!("\x01AppName\0{name}\0\x01Exe\0{exe}\0\x01LaunchOptions\0{opts}\0\x00tags\0\x08").as_bytes());
            doc.push(8);
        }
        doc.extend([8, 8]);
        doc
    }

    fn manifest(appid: u64, name: &str, flags: u64) -> String {
        format!("\"AppState\"\n{{\n\t\"appid\"\t\t\"{appid}\"\n\t\"name\"\t\t\"{name}\"\n\t\"StateFlags\"\t\t\"{flags}\"\n}}\n")
    }

    fn fixture() -> Tree {
        let tree = Tree::new();
        let lib2 = tree.0.join("lib2");
        let users = |recent_a: u8, recent_b: u8| {
            format!(
                "\"users\"\n{{\n\t\"{}\"\n\t{{\n\t\t\"MostRecent\"\t\t\"{recent_a}\"\n\t}}\n\t\"{}\"\n\t{{\n\t\t\"MostRecent\"\t\t\"{recent_b}\"\n\t}}\n}}\n",
                BASE + 1000,
                BASE + 2000
            )
        };
        tree.write("config/loginusers.vdf", users(0, 1));
        tree.write("userdata/0/config/shortcuts.vdf", shortcuts_vdf(&[(Some(7), "Anonymous Game", "x")]));
        tree.write("userdata/1000/config/shortcuts.vdf", shortcuts_vdf(&[(Some(8), "Other User Game", "x")]));
        tree.write(
            "userdata/2000/config/shortcuts.vdf",
            shortcuts_vdf(&[(Some(0xF398_1C18), "Fixture Game", "\"/usr/bin/heroic\""), (None, "Old Entry", "\"/opt/old\"")]),
        );
        tree.write("userdata/2000/config/grid/4086832152.png", b"png");
        tree.write("userdata/2000/config/grid/620p.jpg", b"jpg");
        tree.write(
            "steamapps/libraryfolders.vdf",
            format!("\"libraryfolders\"\n{{\n\t\"0\"\n\t{{\n\t\t\"path\"\t\t\"{}\"\n\t}}\n\t\"1\"\n\t{{\n\t\t\"path\"\t\t\"{}\"\n\t}}\n}}\n", tree.0.display(), lib2.display()),
        );
        tree.write("steamapps/appmanifest_620.acf", manifest(620, "Portal 2", 4));
        tree.write("steamapps/appmanifest_730.acf", manifest(730, "Not Installed", 2));
        tree.write("steamapps/appmanifest_228980.acf", manifest(228_980, "Steamworks Common Redistributables", 4));
        tree.write("steamapps/appmanifest_1493710.acf", manifest(1_493_710, "Proton Experimental", 4));
        tree.write("lib2/steamapps/appmanifest_400.acf", manifest(400, "Portal", 4));
        tree.write("lib2/steamapps/appmanifest_620.acf", manifest(620, "Portal 2", 4));
        tree.write("appcache/librarycache/400_header.jpg", b"jpg");
        tree.write("appcache/librarycache/620/abc123/header.jpg", b"jpg");
        tree
    }

    #[test]
    fn shortcut_game_ids_are_the_appid_in_the_high_half() {
        assert_eq!(shortcut_game_id(0xF398_1C18), 0xF398_1C18_0200_0000);
        assert_eq!(shortcut_game_id(0x8000_0000), 9_223_372_036_854_775_808 + 0x0200_0000);
    }

    #[test]
    fn crc32_matches_the_standard_check_value() {
        assert_eq!(crc32(b"123456789"), 0xCBF4_3926);
    }

    #[test]
    fn legacy_shortcut_ids_always_have_the_top_bit() {
        assert_ne!(legacy_shortcut_appid("\"/opt/old\"", "Old Entry") & 0x8000_0000, 0);
        assert_ne!(legacy_shortcut_appid("\"/opt/old\"", "Old Entry"), legacy_shortcut_appid("\"/opt/old\"", "Other"));
    }

    #[test]
    fn picks_the_most_recent_login_and_never_userdata_zero() {
        let tree = fixture();
        assert_eq!(logged_in_user(&tree.0), Some(tree.0.join("userdata/2000")));
    }

    #[test]
    fn without_loginusers_the_newest_shortcuts_file_wins() {
        let tree = fixture();
        fs::remove_file(tree.0.join("config/loginusers.vdf")).unwrap();
        let newer = SystemTime::now() + Duration::from_secs(60);
        fs::File::options().write(true).open(tree.0.join("userdata/1000/config/shortcuts.vdf")).unwrap().set_modified(newer).unwrap();
        assert_eq!(logged_in_user(&tree.0), Some(tree.0.join("userdata/1000")));
    }

    #[test]
    fn a_most_recent_user_without_userdata_falls_back_to_the_directories() {
        let tree = fixture();
        fs::remove_dir_all(tree.0.join("userdata/2000")).unwrap();
        assert_eq!(logged_in_user(&tree.0), Some(tree.0.join("userdata/1000")));
    }

    #[test]
    fn imports_shortcuts_then_installed_games_with_art() {
        let tree = fixture();
        let channels = import(&tree.0, None);
        let old = legacy_shortcut_appid("\"/opt/old\"", "Old Entry");
        let summary: Vec<_> = channels.iter().map(|c| (c.id.as_str(), c.title.as_str(), c.target.clone(), c.art.as_deref())).collect();
        assert_eq!(
            summary,
            [
                ("shortcut-4086832152", "Fixture Game", "steam://rungameid/17552810437114855424".into(), Some("steam-art/userdata/2000/config/grid/4086832152.png")),
                (&*format!("shortcut-{old}"), "Old Entry", format!("steam://rungameid/{}", shortcut_game_id(old)), None),
                ("steam-400", "Portal", "steam://rungameid/400".into(), Some("steam-art/appcache/librarycache/400_header.jpg")),
                ("steam-620", "Portal 2", "steam://rungameid/620".into(), Some("steam-art/userdata/2000/config/grid/620p.jpg")),
            ]
        );
    }

    #[test]
    fn heroes_come_from_the_hero_files_only_and_loops_from_the_pack() {
        let tree = fixture();
        tree.write("userdata/2000/config/grid/4086832152_hero.jpg", b"jpg");
        tree.write("appcache/librarycache/620/abc123/library_hero.jpg", b"jpg");
        tree.write("pack/loops/17552810437114855424.webm", b"webm");
        let channels = import(&tree.0, Some(&tree.0.join("pack")));
        let by_id = |id: &str| channels.iter().find(|c| c.id == id).unwrap();
        assert_eq!(by_id("shortcut-4086832152").hero.as_deref(), Some("steam-art/userdata/2000/config/grid/4086832152_hero.jpg"));
        assert_eq!(by_id("shortcut-4086832152").loop_src.as_deref(), Some("loops/17552810437114855424.webm"));
        assert_eq!(by_id("steam-620").hero.as_deref(), Some("steam-art/appcache/librarycache/620/abc123/library_hero.jpg"));
        assert_eq!(by_id("steam-620").loop_src, None);
        assert_eq!(by_id("steam-400").hero, None);
    }

    #[test]
    fn library_cache_art_is_found_in_hash_subfolders() {
        let tree = fixture();
        fs::remove_file(tree.0.join("userdata/2000/config/grid/620p.jpg")).unwrap();
        let portal2 = import(&tree.0, None).into_iter().find(|c| c.id == "steam-620").unwrap();
        assert_eq!(portal2.art.as_deref(), Some("steam-art/appcache/librarycache/620/abc123/header.jpg"));
    }

    #[test]
    fn launcher_front_ends_are_recognized_by_their_names() {
        for name in ["Heroic", "Heroic Games Launcher", "Lutris", "Bottles", "EmuDeck", "EmuDeck Tools", "Steam ROM Manager"] {
            assert!(is_launcher_shortcut(name), "{name}");
        }
        for name in ["Fortnite", "LEGO Star Wars: The Skywalker Saga", "The Heroic Quest", "Heroism"] {
            assert!(!is_launcher_shortcut(name), "{name}");
        }
        assert!(is_moonlight_launcher("Moonlight", "run com.moonlight_stream.Moonlight"));
        assert!(!is_moonlight_launcher("Hogwarts Legacy", "run com.moonlight_stream.Moonlight stream R2-D2 Hogwarts"));
        assert!(is_disc_backend("/usr/bin/flatpak", "run org.DolphinEmu.dolphin-emu"));
        assert!(!is_disc_backend("/usr/bin/flatpak", "run org.DolphinEmu.dolphin-emu -e /games/game.iso"));
    }

    #[test]
    fn launcher_shortcuts_are_skipped_and_their_games_are_kept() {
        let tree = fixture();
        tree.write(
            "userdata/2000/config/shortcuts.vdf",
            shortcuts_vdf(&[
                (Some(1), "Heroic Games Launcher", "flatpak"),
                (Some(2), "Fortnite", "flatpak"),
                (Some(3), "Lutris", "lutris"),
                (Some(4), "LEGO Star Wars: The Skywalker Saga", "flatpak"),
                (Some(5), "Bottles", "bottles"),
                (Some(6), "EmuDeck", "emudeck"),
            ]),
        );
        let titles: Vec<_> = import(&tree.0, None)
            .into_iter()
            .filter(|c| c.id.starts_with("shortcut-"))
            .map(|c| c.title)
            .collect();
        assert_eq!(titles, ["Fortnite", "LEGO Star Wars: The Skywalker Saga"]);
    }

    #[test]
    fn missing_steam_files_import_nothing() {
        let tree = Tree::new();
        assert_eq!(import(&tree.0, None), []);
    }

    #[test]
    fn serves_only_images_under_grid_and_librarycache() {
        let tree = fixture();
        tree.write("userdata/2000/config/localconfig.vdf", "secret");
        tree.write("userdata/2000/config/grid/notes.txt", "x");
        let ok = |p: &str| art_path(&tree.0, p).is_some();
        assert!(ok("steam-art/userdata/2000/config/grid/4086832152.png"));
        assert!(ok("steam-art/appcache/librarycache/620/abc123/header.jpg"));
        for bad in [
            "steam-art/userdata/2000/config/localconfig.vdf",
            "steam-art/userdata/2000/config/grid/notes.txt",
            "steam-art/userdata/me/config/grid/a.png",
            "steam-art/config/loginusers.vdf",
            "steam-art/userdata/2000/config/grid/../shortcuts.vdf",
            "steam-art/appcache/librarycache/../../config/loginusers.vdf",
            "steam-art//etc/passwd",
            "steam-art/userdata/2000/config/grid/missing.png",
        ] {
            assert!(!ok(bad), "{bad}");
        }
    }

    #[test]
    fn a_symlink_out_of_the_art_folders_is_refused() {
        let tree = fixture();
        tree.write("outside/pic.png", b"png");
        std::os::unix::fs::symlink(tree.0.join("outside"), tree.0.join("appcache/librarycache/escape")).unwrap();
        assert!(art_path(&tree.0, "steam-art/appcache/librarycache/escape/pic.png").is_none());
    }

    #[test]
    fn moonlight_launcher_is_skipped_and_direct_streams_are_kept() {
        let tree = fixture();
        tree.write(
            "userdata/2000/config/shortcuts.vdf",
            shortcuts_vdf_opts(&[
                (Some(1), "Moonlight", "/usr/bin/flatpak", "run com.moonlight_stream.Moonlight"),
                (Some(2), "Hogwarts Legacy", "/usr/bin/flatpak", "run com.moonlight_stream.Moonlight stream R2-D2 \"Hogwarts Legacy\""),
                (Some(3), "Moonlight Split Fiction", "/usr/bin/flatpak", "run com.moonlight_stream.Moonlight stream R2-D2 \"Split Fiction\""),
                (Some(4), "Lutris", "lutris", ""),
            ]),
        );
        let titles: Vec<_> = import(&tree.0, None)
            .into_iter()
            .filter(|c| c.id.starts_with("shortcut-"))
            .map(|c| c.title)
            .collect();
        assert_eq!(titles, ["Hogwarts Legacy", "Moonlight Split Fiction"]);
    }

    #[test]
    fn the_disc_channel_uses_the_dolphin_launcher_and_hides_it_from_imports() {
        let tree = fixture();
        tree.write(
            "userdata/2000/config/shortcuts.vdf",
            shortcuts_vdf_opts(&[
                (Some(10), "Dolphin (GameCube/Wii)", "/usr/bin/flatpak", "run org.DolphinEmu.dolphin-emu"),
                (Some(11), "Mario Kart Wii", "/usr/bin/flatpak", "run org.DolphinEmu.dolphin-emu -u /tmp/dolphin -b -e /games/mkw.wbfs"),
                (Some(12), "Wii Sports", "/usr/bin/flatpak", "run org.DolphinEmu.dolphin-emu --exec=/games/sports.iso"),
            ]),
        );
        let imported: Vec<_> = import(&tree.0, None)
            .into_iter()
            .filter(|c| c.id.starts_with("shortcut-"))
            .map(|c| c.title)
            .collect();
        assert_eq!(imported, ["Mario Kart Wii", "Wii Sports"]);
        assert_eq!(disc_target(&tree.0), Some(format!("{RUN_GAME}{}", shortcut_game_id(10))));
    }

    #[test]
    #[ignore = "writes the demo tree used for screenshots: WIIDESK_DEMO_OUT=<dir> cargo test -- --ignored"]
    fn write_demo_tree() {
        let out = PathBuf::from(std::env::var_os("WIIDESK_DEMO_OUT").expect("WIIDESK_DEMO_OUT"));
        let tree = fixture();
        for (id, name) in [(1001, "Demo Kart"), (1002, "Block Builder"), (1003, "Space Shooter"), (1004, "Puzzle Box"), (1005, "Farm Sim"), (1006, "Tactics")] {
            tree.write(&format!("steamapps/appmanifest_{id}.acf"), manifest(id, name, 4));
            tree.write(&format!("appcache/librarycache/{id}_header.jpg"), b"jpg");
        }
        for entry in fs::read_dir(&tree.0).unwrap() {
            let entry = entry.unwrap();
            let status = std::process::Command::new("cp").arg("-a").arg(entry.path()).arg(&out).status().unwrap();
            assert!(status.success());
        }
    }
}
