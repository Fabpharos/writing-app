mod mirror;

/// Desktop shell. The whole UI lives in apps/client; this hosts it in a native window
/// and adds desktop-only features.
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default().invoke_handler(tauri::generate_handler![mirror::mirror_sync]);

    // In-app updates (checks GitHub Releases for a newer signed build, then restarts),
    // and the folder picker used by "Mirror to folder".
    #[cfg(desktop)]
    let builder = builder
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_dialog::init());

    builder
        .run(tauri::generate_context!())
        .expect("error while running Spanreed");
}
