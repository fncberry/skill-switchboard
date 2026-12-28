//! The only file in the app that writes to disk.
//!
//! A change goes: read, edit in memory, back up, write a draft next to the
//! original, read the original once more, then swap the draft in.

use std::fs;
use std::io::{self, ErrorKind, Write};
use std::path::{Path, PathBuf};

use tempfile::NamedTempFile;
use time::OffsetDateTime;

use crate::model::SwitchError;
use crate::paths::Places;

const BACKUPS_PER_FILE: usize = 10;
const ATTEMPTS: usize = 3;
const BOM: char = '\u{feff}';

/// Changes one settings file. `edit` gets the current text and returns the new
/// one. It must fail, and so leave the file alone, when it cannot parse the text.
pub fn edit_settings(
    places: &Places,
    file: &Path,
    edit: impl Fn(&str) -> Result<String, SwitchError>,
) -> Result<(), SwitchError> {
    let shown = places.display(file);
    let failed = |error: io::Error| SwitchError::Failed {
        file: shown.clone(),
        message: error.to_string(),
    };
    let target = allowed_target(places, file)?;

    for _ in 0..ATTEMPTS {
        let before = read_if_there(&target).map_err(failed)?;
        let old = before.as_deref().unwrap_or_default();
        let old_text = old.trim_start_matches(BOM);
        let new_text = edit(old_text)?;
        if new_text == old_text {
            return Ok(());
        }
        let bom = &old[..old.len() - old_text.len()];

        if before.is_some() {
            back_up(places, &target, old).map_err(failed)?;
        }
        let draft = write_draft(&target, &format!("{bom}{new_text}")).map_err(failed)?;

        // Another program may have saved the file while we worked. Start over
        // from its version instead of overwriting it.
        if read_if_there(&target).map_err(failed)? != before {
            continue;
        }
        let swapped = if before.is_some() {
            draft.persist(&target)
        } else {
            draft.persist_noclobber(&target)
        };
        match swapped {
            Ok(_) => return Ok(()),
            Err(error) if error.error.kind() == ErrorKind::AlreadyExists => continue,
            Err(error) => return Err(failed(error.error)),
        }
    }
    Err(SwitchError::ChangedMeanwhile)
}

/// Saves one of the app's own files. These are not backed up.
pub fn save_own_file(places: &Places, name: &str, text: &str) -> Result<(), SwitchError> {
    let file = places.app_data.join(name);
    let target = allowed_target(places, &file)?;
    write_draft(&target, text)
        .and_then(|draft| draft.persist(&target).map_err(|error| error.error))
        .map(|_| ())
        .map_err(|error| SwitchError::Failed {
            file: places.display(&file),
            message: error.to_string(),
        })
}

/// Refuses everything outside a test home, also when a link leads out of it.
/// Returns the real file, so that a linked settings file stays a link.
fn allowed_target(places: &Places, file: &Path) -> Result<PathBuf, SwitchError> {
    if !places.test_home {
        return Err(SwitchError::TestOnly);
    }
    let target = file.canonicalize().unwrap_or_else(|_| file.to_path_buf());
    // The file or its folder may not exist yet, so check the closest one that does.
    let existing = target.ancestors().find_map(|path| path.canonicalize().ok());
    match (existing, places.home.canonicalize()) {
        (Some(existing), Ok(home)) if existing.starts_with(&home) => Ok(target),
        _ => Err(SwitchError::TestOnly),
    }
}

fn read_if_there(file: &Path) -> io::Result<Option<String>> {
    match fs::read_to_string(file) {
        Ok(text) => Ok(Some(text)),
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error),
    }
}

/// The draft is in the same folder, because only then is the swap a single step.
/// It deletes itself if it is never swapped in.
fn write_draft(target: &Path, text: &str) -> io::Result<NamedTempFile> {
    let folder = target.parent().ok_or(ErrorKind::InvalidInput)?;
    fs::create_dir_all(folder)?;
    let mut draft = tempfile::Builder::new()
        .prefix(".skill-switchboard-")
        .tempfile_in(folder)?;
    draft.write_all(text.as_bytes())?;
    draft.as_file().sync_all()?;
    if let Ok(original) = fs::metadata(target) {
        fs::set_permissions(draft.path(), original.permissions())?;
    }
    Ok(draft)
}

/// Keeps the newest copies of each file in `<app data>/backups/<file>/`.
fn back_up(places: &Places, target: &Path, text: &str) -> io::Result<()> {
    let folder = backup_folder(places, target);
    fs::create_dir_all(&folder)?;
    let mut copies: Vec<PathBuf> = fs::read_dir(&folder)?
        .flatten()
        .map(|entry| entry.path())
        .collect();
    copies.sort();
    // Failed attempts must not push the useful copies out.
    if let Some(newest) = copies.last()
        && fs::read_to_string(newest).is_ok_and(|copy| copy == text)
    {
        return Ok(());
    }

    let now = OffsetDateTime::now_utc();
    let (date, time) = (now.date(), now.time());
    // Sorting by name is sorting by time.
    let name = format!(
        "{date}T{:02}-{:02}-{:02}.{:06}Z",
        time.hour(),
        time.minute(),
        time.second(),
        time.microsecond()
    );
    let copy = folder.join(name);
    // A draft can only be read by its owner, and so can the backup made from it.
    write_draft(&copy, text)?
        .persist(&copy)
        .map_err(|error| error.error)?;
    copies.push(copy);

    let extra = copies.len().saturating_sub(BACKUPS_PER_FILE);
    for old in &copies[..extra] {
        fs::remove_file(old)?;
    }
    Ok(())
}

/// `~/.claude/settings.json` becomes `backups/~_.claude_settings.json`.
pub fn backup_folder(places: &Places, target: &Path) -> PathBuf {
    let home = places.home.canonicalize();
    let inside = home.ok().and_then(|home| {
        let rest = target.strip_prefix(home).ok()?;
        Some(Path::new("~").join(rest))
    });
    let name: String = inside
        .as_deref()
        .unwrap_or(target)
        .to_string_lossy()
        .chars()
        .map(|c| if "\\/:?*\"<>|".contains(c) { '_' } else { c })
        .collect();
    places.app_data.join("backups").join(name)
}
