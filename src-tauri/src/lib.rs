//! Lists the skills installed for each tool and switches them on and off.

pub mod adapters;
pub mod backups;
mod commands;
pub mod config_file;
pub mod folders;
pub mod memory;
pub mod model;
pub mod paths;
pub mod presets;
pub mod safe_write;
pub mod skill_file;
#[cfg(windows)]
mod window_icon;

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(commands::Shown::default())
        .manage(std::sync::Mutex::new(presets::Loaded::default()))
        .setup(|_app| {
            // Without it, the icon is only a little blurred, so the app starts anyway.
            #[cfg(windows)]
            if let Some(window) = tauri::Manager::get_webview_window(_app, "main") {
                let _ = window.hwnd().map(window_icon::set);
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::list_tools,
            commands::set_enabled,
            commands::set_pinned,
            commands::restore_settings,
            commands::save_preset,
            commands::overwrite_preset,
            commands::rename_preset,
            commands::delete_preset,
            commands::preview_preset,
            commands::load_preset,
            commands::undo_preset,
            commands::reveal_settings,
            commands::open_backups,
            commands::pick_folder,
            commands::forget_folder,
            commands::set_language,
            commands::set_theme,
            commands::os_language
        ])
        .run(tauri::generate_context!())
        .expect("error while running Skill Switchboard");
}
