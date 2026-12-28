//! Everything the window is allowed to ask for. No command takes a path.

use tauri::{AppHandle, Manager};

use crate::adapters;
use crate::model::ToolReport;
use crate::paths::Places;

/// `async` runs this off the main thread, so a slow disk cannot freeze the window.
#[tauri::command(async)]
pub fn list_tools(app: AppHandle) -> Result<Vec<ToolReport>, String> {
    Ok(adapters::report(&find_places(&app)?))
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
