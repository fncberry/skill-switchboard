//! Everything the window is allowed to ask for. No command takes a path.

use tauri::{AppHandle, Manager};

use crate::adapters;
use crate::model::{ToolId, ToolReport};
use crate::paths::Places;

/// `async` runs this off the main thread, so a slow disk cannot freeze the window.
#[tauri::command(async)]
pub fn list_tools(app: AppHandle) -> Result<Vec<ToolReport>, String> {
    Ok(adapters::report(&find_places(&app)?))
}

/// Opens the folder of a tool's settings file with the file selected.
/// The window names the tool, never a path.
#[tauri::command(async)]
pub fn reveal_settings(app: AppHandle, tool: ToolId) -> Result<(), String> {
    let file = adapters::settings_file(&find_places(&app)?, tool).ok_or("unknown tool")?;
    tauri_plugin_opener::reveal_item_in_dir(file).map_err(|error| error.to_string())
}

/// The language of the operating system, such as "ko-KR".
#[tauri::command]
pub fn os_language() -> Option<String> {
    sys_locale::get_locale()
}

fn find_places(app: &AppHandle) -> Result<Places, String> {
    // Development builds can point the app at a fake home (see scripts/demo.mjs).
    // The real CLAUDE_CONFIG_DIR and CODEX_HOME are ignored in that case.
    #[cfg(debug_assertions)]
    if let Some(home) = std::env::var_os("SKILL_SWITCHBOARD_HOME") {
        return Ok(Places::in_home(home.into()));
    }

    let home = app.path().home_dir().map_err(|error| error.to_string())?;
    Ok(Places::detect(home, |name| std::env::var_os(name)))
}
