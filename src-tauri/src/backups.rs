//! Finds the backups that `safe_write.rs` makes. Nothing here writes to disk.

use std::fs;
use std::path::{Component, Path, PathBuf};

use time::OffsetDateTime;

use crate::paths::{Places, real_path};

/// What the name of a backup looks like, before its extension. Sorting by name
/// is sorting by time.
const NAME: &str = "0000-00-00T00-00-00.000000Z";

/// The name, before its extension, of the file as it was before the app first
/// changed it. `list` leaves it out, so it is never deleted.
pub const ORIGINAL: &str = "original";
/// Kept instead when there was no file before.
pub const NO_ORIGINAL: &str = "original-no-file.txt";

pub struct Backup {
    /// When it was made, such as `2026-01-31T09:30:00.000000Z`.
    pub time: String,
    pub text: String,
}

/// The backups of one file. The folders mirror where the file really is, so
/// `~/.claude/settings.json` has them in `backups/~/.claude/settings.json/`.
pub fn folder_for(places: &Places, file: &Path) -> PathBuf {
    let mut folder = places.app_data.join("backups");
    let file = real_path(file);
    if let Ok(inside) = file.strip_prefix(real_path(&places.home)) {
        return folder.join("~").join(inside);
    }
    for part in file.components() {
        match part {
            // `D:` is not allowed as the name of a folder.
            Component::Prefix(drive) => folder.push(
                drive
                    .as_os_str()
                    .to_string_lossy()
                    .replace(|c: char| !c.is_alphanumeric(), ""),
            ),
            Component::Normal(name) => folder.push(name),
            _ => {}
        }
    }
    folder
}

/// The folder with the backups of all these files: their own one, or the one around those.
pub fn folder_for_all(places: &Places, files: &[PathBuf]) -> PathBuf {
    let folders: Vec<_> = files.iter().map(|file| folder_for(places, file)).collect();
    let mut around = folders[0].clone();
    while !folders.iter().all(|folder| folder.starts_with(&around)) {
        around.pop();
    }
    around
}

/// Oldest first. Leaves out anything the app did not put there.
pub fn list(folder: &Path) -> Vec<PathBuf> {
    let mut backups: Vec<PathBuf> = fs::read_dir(folder)
        .into_iter()
        .flatten()
        .flatten()
        .map(|entry| entry.path())
        .filter(|path| time_of(path).is_some())
        .collect();
    backups.sort();
    backups
}

/// The newest backup that `wanted` accepts.
pub fn newest(places: &Places, file: &Path, wanted: impl Fn(&str) -> bool) -> Option<Backup> {
    list(&folder_for(places, file))
        .iter()
        .rev()
        .find_map(|path| {
            let text = fs::read_to_string(path).ok()?;
            let time = time_of(path)?;
            wanted(&text).then_some(Backup { time, text })
        })
}

/// The time as it is written in the name of a backup.
pub fn now() -> String {
    let now = OffsetDateTime::now_utc();
    format!(
        "{}T{:02}-{:02}-{:02}.{:06}Z",
        now.date(),
        now.hour(),
        now.minute(),
        now.second(),
        now.microsecond()
    )
}

/// It keeps the extension, so that the file opens in the right program.
pub fn name_for(file: &Path, time: &str) -> String {
    with_extension_of(file, time)
}

/// What a settings file says that means the same as no file.
pub fn nothing_set(file: &Path) -> &'static str {
    match file.extension() {
        Some(extension) if extension == "json" => "{}\n",
        _ => "",
    }
}

/// Such as `original.json`.
pub fn original_name(file: &Path) -> String {
    with_extension_of(file, ORIGINAL)
}

fn with_extension_of(file: &Path, name: &str) -> String {
    let extension = file.extension().unwrap_or_default().to_string_lossy();
    format!("{name}.{extension}")
}

fn time_of(backup: &Path) -> Option<String> {
    let name = backup.file_stem()?.to_str()?;
    let fits = name.len() == NAME.len()
        && name.bytes().zip(NAME.bytes()).all(|(letter, wanted)| {
            if wanted == b'0' {
                letter.is_ascii_digit()
            } else {
                letter == wanted
            }
        });
    let (date, time) = name.split_once('T')?;
    // File names cannot have colons on Windows.
    fits.then(|| format!("{date}T{}", time.replace('-', ":")))
}
