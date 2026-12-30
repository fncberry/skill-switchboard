//! Everything the window is allowed to ask for. No command takes a path.

use std::sync::{Mutex, MutexGuard, PoisonError};

use tauri::{AppHandle, Manager, State, WebviewWindow};
use tauri_plugin_dialog::DialogExt;

use crate::model::{
    ChangeError, FolderError, Language, Overview, PresetError, Preview, Theme, ToolId,
};
use crate::paths::Places;
use crate::{adapters, backups, folders, memory, presets};

/// `async` runs this off the main thread, so a slow disk cannot freeze the window.
#[tauri::command(async)]
pub fn list_tools(app: AppHandle) -> Result<Overview, String> {
    Ok(overview(&app, &find_places(&app)?))
}

/// Takes the ID of a skill or plugin from `list_tools`, and returns the lists as they are
/// after the change.
#[tauri::command(async)]
pub fn set_enabled(app: AppHandle, id: String, on: bool) -> Result<Overview, ChangeError> {
    let places = find_places(&app).map_err(no_places)?;
    adapters::switch(&places, &id, on)?;
    Ok(overview(&app, &places))
}

/// Pins or unpins the skills and plugins with these IDs. Changes no settings of a tool.
#[tauri::command(async)]
pub fn set_pinned(app: AppHandle, ids: Vec<String>, on: bool) -> Result<Overview, ChangeError> {
    let places = find_places(&app).map_err(no_places)?;
    adapters::pin(&places, &ids, on)?;
    Ok(overview(&app, &places))
}

/// Brings the settings file of a tool back to its last backup.
#[tauri::command(async)]
pub fn restore_settings(app: AppHandle, tool: ToolId) -> Result<Overview, ChangeError> {
    let places = find_places(&app).map_err(no_places)?;
    adapters::restore(&places, tool)?;
    Ok(overview(&app, &places))
}

/// The lists, and where the preset that was loaded last can be undone.
fn overview(app: &AppHandle, places: &Places) -> Overview {
    let mut overview = adapters::overview(places);
    overview.can_undo_preset_in = loaded(app).tools_left();
    overview
}

/// What the last preset has changed since the app was opened.
fn loaded(app: &AppHandle) -> MutexGuard<'_, presets::Loaded> {
    let loaded = app.state::<Mutex<presets::Loaded>>().inner();
    loaded.lock().unwrap_or_else(PoisonError::into_inner)
}

/// The last preview the window has shown. A preset is only loaded if it still does that.
#[derive(Default)]
pub struct Shown(Mutex<Option<Preview>>);

impl Shown {
    fn replace(&self, preview: Option<Preview>) -> Option<Preview> {
        let mut shown = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        std::mem::replace(&mut *shown, preview)
    }
}

/// Saves the present state of these tools as a preset.
#[tauri::command(async)]
pub fn save_preset(
    app: AppHandle,
    name: String,
    tools: Vec<ToolId>,
) -> Result<Overview, PresetError> {
    let places = find_places(&app).map_err(no_places)?;
    presets::save(&places, &name, &tools)?;
    Ok(overview(&app, &places))
}

/// Takes the ID of a preset, like all of the following.
#[tauri::command(async)]
pub fn overwrite_preset(app: AppHandle, id: String) -> Result<Overview, PresetError> {
    let places = find_places(&app).map_err(no_places)?;
    presets::overwrite(&places, &id)?;
    Ok(overview(&app, &places))
}

#[tauri::command(async)]
pub fn rename_preset(app: AppHandle, id: String, name: String) -> Result<Overview, PresetError> {
    let places = find_places(&app).map_err(no_places)?;
    presets::rename(&places, &id, &name)?;
    Ok(overview(&app, &places))
}

#[tauri::command(async)]
pub fn delete_preset(app: AppHandle, id: String) -> Result<Overview, PresetError> {
    let places = find_places(&app).map_err(no_places)?;
    presets::delete(&places, &id)?;
    Ok(overview(&app, &places))
}

/// Says what `load_preset` would change. Changes nothing itself.
#[tauri::command(async)]
pub fn preview_preset(
    app: AppHandle,
    shown: State<Shown>,
    id: String,
) -> Result<Preview, PresetError> {
    let places = find_places(&app).map_err(no_places)?;
    let preview = presets::preview(&places, &id)?;
    shown.replace(Some(preview.clone()));
    Ok(preview)
}

/// Does what `preview_preset` said last. If that would be something else by now, it does
/// nothing.
#[tauri::command(async)]
pub fn load_preset(
    app: AppHandle,
    shown: State<Shown>,
    id: String,
) -> Result<Overview, PresetError> {
    let places = find_places(&app).map_err(no_places)?;
    let shown = shown.replace(None);
    presets::load(&places, &id, shown.as_ref(), &mut loaded(&app))?;
    Ok(overview(&app, &places))
}

/// Goes back to how all settings files were before the last `load_preset`, or changes none
/// of them.
#[tauri::command(async)]
pub fn undo_preset(app: AppHandle) -> Result<Overview, PresetError> {
    let places = find_places(&app).map_err(no_places)?;
    presets::undo(&places, &mut loaded(&app))?;
    Ok(overview(&app, &places))
}

/// Opens the folder of a tool's settings files with the files selected.
/// The window names the tool, never a path.
#[tauri::command(async)]
pub fn reveal_settings(app: AppHandle, tool: ToolId) -> Result<(), String> {
    let mut files = adapters::settings_files(&find_places(&app)?, tool);
    files.retain(|file| file.exists());
    tauri_plugin_opener::reveal_items_in_dir(files).map_err(|error| error.to_string())
}

/// Opens the folder with the backups of a tool, or the closest one there is
/// as long as nothing has been backed up.
#[tauri::command(async)]
pub fn open_backups(app: AppHandle, tool: ToolId) -> Result<(), String> {
    let places = find_places(&app)?;
    let folder = backups::folder_for_all(&places, &adapters::settings_files(&places, tool));
    let existing = folder.ancestors().find(|path| path.is_dir());
    tauri_plugin_opener::open_path(existing.ok_or("no folder")?, None::<&str>)
        .map_err(|error| error.to_string())
}

/// Lets the user pick the folder of a tool. The dialog is opened from here, so the
/// window only learns whether something was picked.
#[tauri::command(async)]
pub fn pick_folder(window: WebviewWindow, tool: ToolId) -> Result<bool, FolderError> {
    let failed = |message| FolderError::Failed { message };
    let places = find_places(window.app_handle()).map_err(failed)?;
    let (current, _) = places.folder(tool);
    let start = if current.is_dir() {
        current
    } else {
        &places.home
    };
    let dialog = window.dialog().file().set_parent(&window);
    let Some(picked) = dialog.set_directory(start).blocking_pick_folder() else {
        return Ok(false);
    };
    let folder = picked
        .into_path()
        .map_err(|error| failed(error.to_string()))?;
    folders::pick(&places, tool, &folder)?;
    Ok(true)
}

/// Goes back to finding the folder of a tool automatically.
#[tauri::command(async)]
pub fn forget_folder(app: AppHandle, tool: ToolId) -> Result<(), FolderError> {
    let places = find_places(&app).map_err(|message| FolderError::Failed { message })?;
    folders::forget(&places, tool)
}

/// `None` follows the operating system.
#[tauri::command(async)]
pub fn set_language(app: AppHandle, language: Option<Language>) -> Result<(), ChangeError> {
    let places = find_places(&app).map_err(no_places)?;
    let _turn = adapters::wait_for_turn();
    memory::change(&places, |memory| memory.language = language)
}

#[tauri::command(async)]
pub fn set_theme(app: AppHandle, theme: Theme) -> Result<(), ChangeError> {
    let places = find_places(&app).map_err(no_places)?;
    let _turn = adapters::wait_for_turn();
    memory::change(&places, |memory| memory.theme = theme)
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
            .map(folders::with_picked)
            .ok_or("SKILL_SWITCHBOARD_HOME is not a home folder made for tests".into());
    }

    // The local folder, because Windows may copy the other one to other computers,
    // and backups can contain secrets.
    let app_data = app
        .path()
        .app_local_data_dir()
        .map_err(|error| error.to_string())?;
    let places = Places::detect(home, app_data, |name| std::env::var_os(name));
    Ok(folders::with_picked(places))
}
