/// Desktop shell. The whole UI lives in apps/client; this only hosts it in a native window.
/// Plugins (updater, folder mirror, etc.) get added here in later phases.
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("error while running Spanreed");
}
