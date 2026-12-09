use std::path::Path;
use std::process::Command;
use std::thread;

use tauri::{AppHandle, Emitter, Manager, Url};

use crate::{input, watch};

pub const RUN_GAME: &str = "steam://rungameid/";

// The living-room "YouTube" non-Steam shortcut, which runs /usr/local/bin/youtube-tv.
// why: docs/adr/0005-youtube-tv-brave.md
pub const YOUTUBE_TV_SHORTCUT: u64 = 15_348_856_846_869_856_256;

#[derive(Debug, PartialEq)]
pub enum Target {
    Steam(u64),
    Web(Url),
}

pub fn parse(target: &str) -> Result<Target, String> {
    if let Some(id) = target.strip_prefix(RUN_GAME) {
        if id.is_empty() || !id.bytes().all(|b| b.is_ascii_digit()) {
            return Err(format!("not a Steam game id: {id:?}"));
        }
        return id
            .parse()
            .map(Target::Steam)
            .map_err(|_| format!("Steam game id out of range: {id}"));
    }
    let url = Url::parse(target).map_err(|err| format!("not a valid link: {err}"))?;
    if url.scheme() != "https" || url.host().is_none() || !url.username().is_empty() || url.password().is_some() {
        return Err(format!("only steam://rungameid/<id> and https:// links can be opened, got {target:?}"));
    }
    Ok(Target::Web(url))
}

pub fn is_youtube_tv(url: &Url) -> bool {
    matches!(url.host_str(), Some("www.youtube.com") | Some("youtube.com"))
        && (url.path() == "/tv" || url.path().starts_with("/tv/"))
}

fn run(command: &mut Command) -> Result<(), String> {
    let status = command.status().map_err(|err| format!("could not start {command:?}: {err}"))?;
    status.success().then_some(()).ok_or_else(|| format!("{command:?} failed: {status}"))
}

fn hold_menu(app: &AppHandle, id: u64) -> Result<(), String> {
    // why: docs/adr/0006-hidden-menu-while-playing.md
    run(Command::new("systemd-run").args(["--user", "--collect", "--quiet", "steam"]).arg(format!("{RUN_GAME}{id}")))?;
    input::pause(true);
    let app = app.clone();
    thread::spawn(move || {
        let proc = Path::new("/proc");
        let window = app.get_webview_window("main");
        let started = watch::wait_for_start(proc, watch::app_id(id), watch::START_TIMEOUT, watch::POLL);
        if started {
            if let Some(window) = &window {
                let _ = window.hide();
            }
            watch::wait_for_exit(proc, watch::app_id(id), watch::POLL);
        }
        if let Some(window) = &window {
            let _ = window.show();
            let _ = window.set_focus();
        }
        input::pause(false);
        let _ = app.emit("game-over", started);
    });
    Ok(())
}

#[tauri::command]
pub async fn launch(app: AppHandle, target: String) -> Result<(), String> {
    match parse(&target)? {
        Target::Steam(id) => hold_menu(&app, id)?,
        // why: docs/adr/0005-youtube-tv-brave.md
        Target::Web(url) if is_youtube_tv(&url) => hold_menu(&app, YOUTUBE_TV_SHORTCUT)?,
        Target::Web(url) => run(Command::new("steam").arg(format!("steam://openurl/{url}")))?,
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_store_app_ids() {
        assert_eq!(parse("steam://rungameid/1145360"), Ok(Target::Steam(1_145_360)));
    }

    #[test]
    fn accepts_64_bit_shortcut_ids() {
        assert_eq!(
            parse("steam://rungameid/17552810440947990528"),
            Ok(Target::Steam(17_552_810_440_947_990_528))
        );
        assert_eq!(parse("steam://rungameid/18446744073709551615"), Ok(Target::Steam(u64::MAX)));
    }

    #[test]
    fn rejects_ids_that_are_not_plain_digits_or_overflow() {
        for bad in [
            "steam://rungameid/",
            "steam://rungameid/+12",
            "steam://rungameid/-12",
            "steam://rungameid/12 34",
            "steam://rungameid/12;reboot",
            "steam://rungameid/12/extra",
            "steam://rungameid/0x1f",
            "steam://rungameid/18446744073709551616",
        ] {
            assert!(parse(bad).is_err(), "{bad} should be rejected");
        }
    }

    #[test]
    fn accepts_https_links() {
        assert_eq!(
            parse("https://www.youtube.com/tv"),
            Ok(Target::Web(Url::parse("https://www.youtube.com/tv").unwrap()))
        );
    }

    #[test]
    fn youtube_tv_links_are_the_couch_shortcut_and_other_sites_are_not() {
        let tv = |s: &str| is_youtube_tv(&Url::parse(s).unwrap());
        assert!(tv("https://www.youtube.com/tv"));
        assert!(tv("https://youtube.com/tv"));
        assert!(tv("https://www.youtube.com/tv/"));
        assert!(!tv("https://www.youtube.com/"));
        assert!(!tv("https://www.youtube.com/watch?v=dQw4w9WgXcQ"));
        assert!(!tv("https://duckduckgo.com"));
        assert_eq!(YOUTUBE_TV_SHORTCUT, 15_348_856_846_869_856_256);
    }

    #[test]
    fn rejects_every_other_scheme_and_shape() {
        for bad in [
            "http://example.com",
            "file:///etc/passwd",
            "javascript:alert(1)",
            "steam://open/games",
            "steam://rungameid",
            "C:\\Windows\\explorer.exe",
            "/usr/bin/steam",
            "https://user:pw@example.com",
            "",
        ] {
            assert!(parse(bad).is_err(), "{bad} should be rejected");
        }
    }
}
