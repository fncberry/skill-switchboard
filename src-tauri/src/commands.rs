//! Everything the window is allowed to ask for. No command takes a path.

use tauri::{AppHandle, Manager};

use crate::model::{ChangeError, Overview, ToolId};
use crate::paths::Places;
use crate::{adapters, backups};

/// `async` runs this off the main thread, so a slow disk cannot freeze the window.
#[tauri::command(async)]
pub fn list_tools(app: AppHandle) -> Result<Overview, String> {
    Ok(adapters::overview(&find_places(&app)?))
}

/// Takes the ID of a skill from `list_tools`, and returns the lists as they are
/// after the change.
#[tauri::command(async)]
pub fn set_enabled(app: AppHandle, id: String, on: bool) -> Result<Overview, ChangeError> {
    let places = find_places(&app).map_err(no_places)?;
    adapters::switch(&places, &id, on)?;
    Ok(adapters::overview(&places))
}

/// Brings the settings file of a tool back to its last backup.
#[tauri::command(async)]
pub fn restore_settings(app: AppHandle, tool: ToolId) -> Result<Overview, ChangeError> {
    let places = find_places(&app).map_err(no_places)?;
    adapters::restore(&places, tool)?;
    Ok(adapters::overview(&places))
}

/// Opens the folder of a tool's settings file with the file selected.
/// The window names the tool, never a path.
#[tauri::command(async)]
pub fn reveal_settings(app: AppHandle, tool: ToolId) -> Result<(), String> {
    let file = adapters::settings_file(&find_places(&app)?, tool);
    tauri_plugin_opener::reveal_item_in_dir(file).map_err(|error| error.to_string())
}

/// Opens the folder with the backups of a tool, or the closest one there is
/// as long as nothing has been backed up.
#[tauri::command(async)]
pub fn open_backups(app: AppHandle, tool: ToolId) -> Result<(), String> {
    let places = find_places(&app)?;
    let folder = backups::folder_for(&places, &adapters::settings_file(&places, tool));
    let existing = folder.ancestors().find(|path| path.is_dir());
    tauri_plugin_opener::open_path(existing.ok_or("no folder")?, None::<&str>)
        .map_err(|error| error.to_string())
}

/// The language of the operating system, such as "ko-KR".
#[tauri::command]
pub fn os_language() -> Option<String> {
    sys_locale::get_locale()
}

fn no_places(message: String) -> ChangeError {
    ChangeError::Failed {
        file: String::new(),
        message,
    }
}

fn find_places(app: &AppHandle) -> Result<Places, String> {
    let home = app.path().home_dir().map_err(|error| error.to_string())?;

    // Development builds can point the app at a made-up home (see scripts/demo.mjs).
    // The real CLAUDE_CONFIG_DIR and CODEX_HOME are ignored in that case.
    #[cfg(debug_assertions)]
    if let Some(test_home) = std::env::var_os("SKILL_SWITCHBOARD_HOME") {
        return Places::in_test_home(test_home.into(), &home)
            .ok_or("SKILL_SWITCHBOARD_HOME is not a home folder made for tests".into());
    }

    // The local folder, because Windows may copy the other one to other computers,
    // and backups can contain secrets.
    let app_data = app
        .path()
        .app_local_data_dir()
        .map_err(|error| error.to_string())?;
    Ok(Places::detect(home, app_data, |name| {
        std::env::var_os(name)
    }))
}
