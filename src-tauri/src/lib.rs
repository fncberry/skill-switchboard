//! Reads the skills installed for each tool and hands them to the window.

pub mod adapters;
mod commands;
pub mod config_file;
pub mod model;
pub mod paths;
pub mod skill_file;

pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            commands::list_tools,
            commands::reveal_settings,
            commands::os_language
        ])
        .run(tauri::generate_context!())
        .expect("error while running Skill Switchboard");
}
