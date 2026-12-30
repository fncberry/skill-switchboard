//! The only file in the app that writes to disk.
//!
//! A change goes: read, edit in memory, write a draft next to the file, back up, read
//! the file once more, then swap the draft in. With several files every step is done
//! for all of them before the first draft is swapped in.

use std::fs;
use std::io::{self, ErrorKind, Write};
use std::path::{Path, PathBuf};

use tempfile::NamedTempFile;

use crate::adapters;
use crate::backups;
use crate::model::{ChangeError, Refusal};
use crate::paths::{Places, real_path};

const BACKUPS_PER_FILE: usize = 10;
const ATTEMPTS: usize = 3;

/// What should become of one settings file.
pub trait Edit {
    fn file(&self) -> &Path;

    /// The new text. It must fail, and so leave the file alone, when it cannot parse the
    /// old one. It can run several times, and must not write anything itself.
    fn new_text(&self, old: &str) -> Result<String, Refusal>;

    /// Runs when nothing is in the way any more, right before the file changes.
    fn before_change(&self, _old: &str) -> Result<(), ChangeError> {
        Ok(())
    }
}

/// Why it did not go on. Nothing was changed, unless the problem only showed while the
/// files were swapped. Then `written` has the ones that were changed before.
#[derive(Debug)]
pub struct Stopped {
    /// The file with the problem. It is as it was.
    pub file: PathBuf,
    pub refusal: Refusal,
    pub written: Vec<PathBuf>,
    /// The ones that would have been next.
    pub left: Vec<PathBuf>,
}

/// Finds the problem `change_files` would stop at, without writing anything.
pub fn check_files(places: &Places, edits: &[&dyn Edit]) -> Result<(), Box<Stopped>> {
    for edit in edits {
        read_and_edit(places, *edit).map_err(|refusal| stopped(*edit, refusal))?;
    }
    Ok(())
}

/// Changes these settings files, each with a single write. The backups made for this all
/// have the same time, so that `adapters::restore` can tell that they belong together.
/// `done` gets what was changed, also if there is a problem halfway.
pub fn change_files(
    places: &Places,
    edits: &[&dyn Edit],
    done: &mut Vec<Versions>,
) -> Result<(), Box<Stopped>> {
    let time = backups::now();
    let mut drafts = Vec::new();
    for edit in edits {
        let draft = Draft::new(places, *edit).map_err(|refusal| stopped(*edit, refusal))?;
        drafts.extend(draft.map(|draft| (*edit, draft)));
    }
    for (edit, draft) in &drafts {
        draft
            .back_up(places, &time)
            .map_err(|error| stopped(*edit, error.into()))?;
    }

    let mut written = Vec::new();
    let mut drafts = drafts.into_iter();
    while let Some((edit, draft)) = drafts.next() {
        match draft.swap_in(places, edit, &time) {
            Ok(versions) => done.extend(versions),
            Err(refusal) => {
                let mut stopped = stopped(edit, refusal);
                stopped.written = written;
                stopped.left = drafts.map(|(edit, _)| edit.file().to_path_buf()).collect();
                return Err(stopped);
            }
        }
        written.push(edit.file().to_path_buf());
    }
    Ok(())
}

/// Like `change_files`, but for files that belong together. If there is a problem with one
/// of them, those before it become what they were. `written` then has the ones where even
/// that did not work.
pub fn change_all_or_none(places: &Places, edits: &[&dyn Edit]) -> Result<(), Box<Stopped>> {
    let mut done = Vec::new();
    change_files(places, edits, &mut done).map_err(|mut stopped| {
        let files = |list: Vec<Versions>| list.into_iter().map(|versions| versions.file);
        let (back, changed) = done.into_iter().partition(Versions::put_back);
        stopped.left.splice(..0, files(back));
        stopped.written = files(changed).collect();
        stopped
    })
}

fn stopped(edit: &dyn Edit, refusal: Refusal) -> Box<Stopped> {
    Box::new(Stopped {
        file: edit.file().to_path_buf(),
        refusal,
        written: Vec::new(),
        left: Vec::new(),
    })
}

/// A settings file as it was, and as the app wants it or has written it.
pub struct Versions {
    pub file: PathBuf,
    /// Where the file really is, if it is a link.
    target: PathBuf,
    /// `None` if there is no file yet.
    before: Option<String>,
    after: String,
}

impl Versions {
    fn old(&self) -> &str {
        self.before.as_deref().unwrap_or_default()
    }

    /// Undoes a change, unless another program has saved the file since. Did it work?
    fn put_back(&self) -> bool {
        if !read_if_there(&self.target).is_ok_and(|now| now.as_ref() == Some(&self.after)) {
            return false;
        }
        let done = match &self.before {
            Some(text) => write_file(&self.target, text),
            None => fs::remove_file(&self.target),
        };
        done.is_ok()
    }

    /// Is the file as it was before the app changed it?
    pub fn is_undone(&self) -> bool {
        read_if_there(&self.target).is_ok_and(|now| self.was(now.as_deref()))
    }

    /// Has the user or another program changed the file since? Not if it only became what it
    /// was before.
    pub fn is_changed_since(&self) -> bool {
        read_if_there(&self.target)
            .is_ok_and(|now| now.as_ref() != Some(&self.after) && !self.was(now.as_deref()))
    }

    /// Restoring makes a file that says nothing where there was none.
    fn was(&self, now: Option<&str>) -> bool {
        now == self.before.as_deref() || now == Some(self.undone())
    }

    fn undone(&self) -> &str {
        let nothing_set = backups::nothing_set(&self.target);
        self.before.as_deref().unwrap_or(nothing_set)
    }
}

/// Undoes the change, with a backup. It never replaces what someone else has saved since.
impl Edit for Versions {
    fn file(&self) -> &Path {
        &self.file
    }

    fn new_text(&self, old: &str) -> Result<String, Refusal> {
        if old == self.after {
            Ok(self.undone().into())
        } else if old == self.old() || old == self.undone() {
            Ok(old.into())
        } else {
            Err(ChangeError::ChangedMeanwhile.into())
        }
    }
}

fn read_and_edit(places: &Places, edit: &dyn Edit) -> Result<Versions, Refusal> {
    let target = settings_target(places, edit.file())?;
    let before = read_if_there(&target).map_err(|error| failed(places, edit.file(), &error))?;
    let after = edit.new_text(before.as_deref().unwrap_or_default())?;
    let versions = Versions {
        file: edit.file().to_path_buf(),
        target,
        before,
        after,
    };
    if versions.after != versions.old() && cannot_be_replaced(&versions.target) {
        let message = "The file is read-only.".into();
        let file = places.display(edit.file());
        return Err(ChangeError::Failed { file, message }.into());
    }
    Ok(versions)
}

/// Only Windows refuses this, and only when the draft is swapped in. That is too late if
/// other files were changed before.
fn cannot_be_replaced(file: &Path) -> bool {
    cfg!(windows) && fs::metadata(file).is_ok_and(|file| file.permissions().readonly())
}

/// The new version of a file, in a file next to it.
struct Draft {
    versions: Versions,
    file: NamedTempFile,
}

impl Draft {
    /// `None` if nothing would be different.
    fn new(places: &Places, edit: &dyn Edit) -> Result<Option<Self>, Refusal> {
        let versions = read_and_edit(places, edit)?;
        if versions.after == versions.old() {
            return Ok(None);
        }
        let file = write_draft(&versions.target, &versions.after)
            .map_err(|error| failed(places, edit.file(), &error))?;
        Ok(Some(Draft { versions, file }))
    }

    /// Where there is no file yet, the backup says that nothing is set. So restoring goes
    /// back to that, too.
    fn back_up(&self, places: &Places, time: &str) -> Result<(), ChangeError> {
        let Versions { target, before, .. } = &self.versions;
        let text = before.as_deref().unwrap_or(backups::nothing_set(target));
        back_up(places, target, text, time)
    }

    /// Returns what was changed. `None` if another program already did the same.
    fn swap_in(
        self,
        places: &Places,
        edit: &dyn Edit,
        time: &str,
    ) -> Result<Option<Versions>, Refusal> {
        let failed = |error: io::Error| failed(places, edit.file(), &error);
        let mut draft = self;
        for attempt in 1.. {
            let Draft { versions, file } = draft;
            let Versions { target, before, .. } = &versions;
            edit.before_change(versions.old())?;
            // Another program may have saved the file while we worked. Start over from its
            // version instead of overwriting it.
            if read_if_there(target).map_err(failed)? == *before {
                let original = keep_original(places, target, before.as_deref())?;
                let swapped = if before.is_some() {
                    file.persist(target)
                } else {
                    file.persist_noclobber(target)
                };
                let Err(error) = swapped else {
                    return Ok(Some(versions));
                };
                // Nothing was changed, so the first change is still to come.
                if let Some(original) = original {
                    let _ = fs::remove_file(original);
                }
                if error.error.kind() != ErrorKind::AlreadyExists {
                    return Err(failed(error.error).into());
                }
            }
            if attempt == ATTEMPTS {
                break;
            }
            match Draft::new(places, edit)? {
                None => return Ok(None),
                Some(next) => draft = next,
            }
            draft.back_up(places, time)?;
        }
        Err(ChangeError::ChangedMeanwhile.into())
    }
}

/// Saves one of the app's own files. These are not backed up.
pub fn save_own_file(places: &Places, name: &str, text: &str) -> Result<(), ChangeError> {
    let file = places.app_data.join(name);
    let target = own_target(places, &file)?;
    write_file(&target, text).map_err(|error| failed(places, &file, &error))
}

fn failed(places: &Places, file: &Path, error: &io::Error) -> ChangeError {
    ChangeError::Failed {
        file: places.display(file),
        message: reason(error),
    }
}

/// `tempfile` adds the full path of the draft, which has the name of the user in it. People
/// send these errors to others, and the app already names the file next to the reason.
fn reason(error: &io::Error) -> String {
    let text = error.to_string();
    let end = text.find(" at path \"").unwrap_or(text.len());
    text[..end].to_string()
}

/// Only the settings files of a tool may be changed, and only where the user would
/// expect them. Returns the real file, so that a linked settings file stays a link.
fn settings_target(places: &Places, file: &Path) -> Result<PathBuf, ChangeError> {
    let is_settings_file = adapters::all()
        .iter()
        .flat_map(|adapter| adapter.files(places))
        .any(|(_, settings_file)| settings_file == file);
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

/// `None` if there is no file. A file that cannot be read is an error, and never the same.
pub fn read_if_there(file: &Path) -> io::Result<Option<String>> {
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
fn back_up(places: &Places, file: &Path, text: &str, time: &str) -> Result<(), ChangeError> {
    let folder = backups::folder_for(places, file);
    let failed = |error: io::Error| failed(places, &folder, &error);
    let own_folder = own_target(places, &folder)?;
    let newest = backups::list(&own_folder).pop();
    let copy = own_folder.join(backups::name_for(file, time));
    // A draft can only be read by its owner, and so can the backup made from it.
    write_file(&copy, text).map_err(failed)?;

    // The same text once is enough: failed attempts must not push the useful copies out.
    // The new copy is the one to keep, because its time says what it belongs to.
    if let Some(newest) = newest
        && newest != copy
        && fs::read_to_string(&newest).is_ok_and(|text_before| text_before == text)
    {
        let _ = fs::remove_file(newest);
    }
    let copies = backups::list(&own_folder);
    for old in &copies[..copies.len().saturating_sub(BACKUPS_PER_FILE)] {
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
    write_file(&kept, text).map_err(|error| failed(places, &kept, &error))?;
    Ok(Some(kept))
}
