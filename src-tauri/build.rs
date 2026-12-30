fn main() {
    // Listing the commands here makes Tauri refuse any command that is not
    // also allowed in capabilities/default.json.
    let commands = tauri_build::AppManifest::new().commands(&[
        "list_tools",
        "set_enabled",
        "set_pinned",
        "restore_settings",
        "save_preset",
        "overwrite_preset",
        "rename_preset",
        "delete_preset",
        "preview_preset",
        "load_preset",
        "undo_preset",
        "reveal_settings",
        "open_backups",
        "pick_folder",
        "forget_folder",
        "set_language",
        "set_theme",
        "os_language",
    ]);
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(commands))
        .expect("failed to run tauri-build");
}
