/// Desktop shell. The whole UI lives in apps/client; this hosts it in a native window
/// and adds desktop-only plugins.
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();

    // In-app updates: the UI checks GitHub Releases for a newer signed build,
    // installs it, then restarts via the process plugin.
    #[cfg(desktop)]
    let builder = builder
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init());

    builder
        .run(tauri::generate_context!())
        .expect("error while running Spanreed");
}
