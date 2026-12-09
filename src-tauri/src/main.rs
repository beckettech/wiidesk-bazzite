mod input;
mod launch;
mod pack;
mod steam;
#[cfg(test)]
mod testutil;
mod vdf;
mod watch;

fn main() {
    tauri::Builder::default()
        .register_uri_scheme_protocol("wiidesk", |ctx, request| pack::serve(ctx.app_handle(), request))
        .invoke_handler(tauri::generate_handler![launch::launch, steam::steam_import, steam::disc_launch_target])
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
