//! The only file in the app that writes to disk.
//!
//! A change goes: read, edit in memory, back up, write a draft next to the
//! file, read the file once more, then swap the draft in.

use std::fs;
use std::io::{self, ErrorKind, Write};
use std::path::{Path, PathBuf};

use tempfile::NamedTempFile;

use crate::adapters;
use crate::backups;
use crate::config_file::without_bom;
use crate::model::ChangeError;
use crate::paths::{Places, real_path};

const BACKUPS_PER_FILE: usize = 10;
const ATTEMPTS: usize = 3;

/// Changes one settings file. `edit` gets the current text and returns the new
/// one. It must fail, and so leave the file alone, when it cannot parse the text.
pub fn edit_settings(
    places: &Places,
    file: &Path,
    edit: impl Fn(&str) -> Result<String, ChangeError>,
) -> Result<(), ChangeError> {
    change(places, file, |old| {
        let text = without_bom(old);
        let bom = &old[..old.len() - text.len()];
        Ok(format!("{bom}{}", edit(text)?))
    })
}

/// Puts an older version of a settings file back, exactly as it was. `check` must
/// fail, and so leave the file alone, when the current text cannot be parsed.
pub fn restore_settings(
    places: &Places,
    file: &Path,
    older: &str,
    check: impl Fn(&str) -> Result<(), ChangeError>,
) -> Result<(), ChangeError> {
    change(places, file, |old| {
        check(without_bom(old))?;
        Ok(older.to_string())
    })
}

fn change(
    places: &Places,
    file: &Path,
    new_version: impl Fn(&str) -> Result<String, ChangeError>,
) -> Result<(), ChangeError> {
    let shown = places.display(file);
    let failed = |error: io::Error| ChangeError::Failed {
        file: shown.clone(),
        message: reason(&error),
    };
    let target = settings_target(places, file)?;

    for _ in 0..ATTEMPTS {
        let before = read_if_there(&target).map_err(failed)?;
        let old = before.as_deref().unwrap_or_default();
        let new = new_version(old)?;
        if new == old {
            return Ok(());
        }

        if before.is_some() {
            back_up(places, &target, old)?;
        }
        let draft = write_draft(&target, &new).map_err(failed)?;

        // Another program may have saved the file while we worked. Start over
        // from its version instead of overwriting it.
        if read_if_there(&target).map_err(failed)? != before {
            continue;
        }
        let original = keep_original(places, &target, before.as_deref())?;
        let swapped = if before.is_some() {
            draft.persist(&target)
        } else {
            draft.persist_noclobber(&target)
        };
        match swapped {
            Ok(_) => return Ok(()),
            Err(error) => {
                // Nothing was changed, so the first change is still to come.
                if let Some(original) = original {
                    let _ = fs::remove_file(original);
                }
                if error.error.kind() != ErrorKind::AlreadyExists {
                    return Err(failed(error.error));
                }
            }
        }
    }
    Err(ChangeError::ChangedMeanwhile)
}

/// Saves one of the app's own files. These are not backed up.
pub fn save_own_file(places: &Places, name: &str, text: &str) -> Result<(), ChangeError> {
    let file = places.app_data.join(name);
    let target = own_target(places, &file)?;
    write_file(&target, text).map_err(|error| ChangeError::Failed {
        file: places.display(&file),
        message: reason(&error),
    })
}

/// `tempfile` adds the full path of the draft, which has the name of the user in it. People
/// send these errors to others, and the app already names the file next to the reason.
fn reason(error: &io::Error) -> String {
    let text = error.to_string();
    let end = text.find(" at path \"").unwrap_or(text.len());
    text[..end].to_string()
}

/// Only the settings file of a tool may be changed, and only where the user would
/// expect it. Returns the real file, so that a linked settings file stays a link.
fn settings_target(places: &Places, file: &Path) -> Result<PathBuf, ChangeError> {
    let is_settings_file = adapters::all()
        .iter()
        .any(|adapter| adapter.settings_file(places) == file);
    let folder = match file.parent() {
        Some(folder) if is_settings_file && file.is_absolute() => folder,
        _ => return Err(ChangeError::NotAllowed),
    };

    let target = real_path(file);
    if target.is_symlink() {
        return Err(ChangeError::Failed {
            file: places.display(file),
            message: "This link leads to a file that does not exist.".into(),
        });
    }
    let home = real_path(&places.home);
    // An environment variable or the user can name a folder outside the home
    // folder. That is fine as long as the path does not lead through the home
    // folder, because then it is a link that leads out of it. A test never may.
    let is_outside = !places.test_home
        && !folder
            .ancestors()
            .any(|path| real_path(path).starts_with(&home));
    if target.starts_with(&home) || is_outside && target.starts_with(real_path(folder)) {
        Ok(target)
    } else {
        Err(ChangeError::LeadsOutside {
            // Without the mark Windows puts in front of a resolved path.
            target: target.to_string_lossy().trim_start_matches(r"\\?\").into(),
        })
    }
}

/// The app's own files have to stay in its own folder.
fn own_target(places: &Places, file: &Path) -> Result<PathBuf, ChangeError> {
    let target = real_path(file);
    if target.starts_with(real_path(&places.app_data)) {
        Ok(target)
    } else {
        Err(ChangeError::NotAllowed)
    }
}

fn read_if_there(file: &Path) -> io::Result<Option<String>> {
    match fs::read_to_string(file) {
        Ok(text) => Ok(Some(text)),
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error),
    }
}

/// Replaces a file in one step, without looking at what is in it.
fn write_file(target: &Path, text: &str) -> io::Result<()> {
    let draft = write_draft(target, text)?;
    draft.persist(target).map_err(|error| error.error)?;
    Ok(())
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

/// Keeps the newest copies of each file. See `backups.rs` for where.
fn back_up(places: &Places, file: &Path, text: &str) -> Result<(), ChangeError> {
    let shown = places.display(&backups::folder_for(places, file));
    let folder = own_target(places, &backups::folder_for(places, file))?;
    let copies = backups::list(&folder);
    // Failed attempts must not push the useful copies out.
    if let Some(newest) = copies.last()
        && fs::read_to_string(newest).is_ok_and(|copy| copy == text)
    {
        return Ok(());
    }

    // A draft can only be read by its owner, and so can the backup made from it.
    write_file(&folder.join(backups::new_name(file)), text).map_err(|error| {
        ChangeError::Failed {
            file: shown,
            message: reason(&error),
        }
    })?;
    let extra = (copies.len() + 1).saturating_sub(BACKUPS_PER_FILE);
    for old in &copies[..extra] {
        // One too many is better than a skill that cannot be switched.
        let _ = fs::remove_file(old);
    }
    Ok(())
}

/// Keeps the file as it is before the app changes it for the first time. This
/// copy is not one of the ten, and is never replaced. `text` is `None` when there
/// is no file yet. Returns what was written, if anything was.
fn keep_original(
    places: &Places,
    file: &Path,
    text: Option<&str>,
) -> Result<Option<PathBuf>, ChangeError> {
    let folder = own_target(places, &backups::folder_for(places, file))?;
    let original = folder.join(backups::original_name(file));
    let no_original = folder.join(backups::NO_ORIGINAL);
    if original.exists() || no_original.exists() {
        return Ok(None);
    }
    let (kept, text) = match text {
        Some(text) => (original, text),
        None => (
            no_original,
            "There was no such file before Skill Switchboard first changed it.\n",
        ),
    };
    write_file(&kept, text).map_err(|error| ChangeError::Failed {
        file: places.display(&kept),
        message: reason(&error),
    })?;
    Ok(Some(kept))
}
