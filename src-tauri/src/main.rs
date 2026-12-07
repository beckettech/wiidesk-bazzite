mod input;
mod keeper;
mod launch;
mod pack;
mod steam;
#[cfg(test)]
mod testutil;
mod vdf;
mod welcome;

fn main() {
    if let Some((game, home)) = keeper::request(std::env::args().skip(1)) {
        return keeper::run(game, home);
    }
    tauri::Builder::default()
        .register_uri_scheme_protocol("wiidesk", |ctx, request| pack::serve(ctx.app_handle(), request))
        .invoke_handler(tauri::generate_handler![launch::launch, steam::steam_import, steam::disc_launch_target, welcome::take_return_marker])
        .setup(|app| {
            if let Some(dir) = pack::dir(app.handle()) {
                eprintln!("wiidesk: local asset pack: {}", dir.display());
            }
            input::spawn(app.handle().clone());
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("failed to start WiiDesk");
}
