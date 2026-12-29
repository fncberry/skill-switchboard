//! Lists the skills installed for each tool and switches them on and off.

pub mod adapters;
pub mod backups;
mod commands;
pub mod config_file;
pub mod folders;
pub mod memory;
pub mod model;
pub mod paths;
pub mod safe_write;
pub mod skill_file;

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            commands::list_tools,
            commands::set_enabled,
            commands::set_pinned,
            commands::restore_settings,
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
