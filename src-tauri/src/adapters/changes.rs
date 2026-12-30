//! Switches skills and plugins, and goes back to a backup. However much is switched at
//! once, every settings file is written a single time.

use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard, PoisonError};

use super::{Kind, ToolAdapter, all, find, report};
use crate::backups::{self, Backup};
use crate::config_file::{describe, without_bom};
use crate::model::{ChangeError, Plugin, ReadOnly, Refusal, Skill, SkillState, ToolId, ToolReport};
use crate::paths::Places;
use crate::safe_write::{
    Edit, Stopped, Versions, change_all_or_none, change_files, check_files, read_if_there,
};

/// A skill or plugin from `list`, and whether it should be on.
#[derive(Clone, Copy)]
pub struct Change<'a> {
    pub item: Item<'a>,
    pub on: bool,
}

#[derive(Clone, Copy)]
pub enum Item<'a> {
    Skill(&'a Skill),
    Plugin(&'a Plugin),
}

impl Item<'_> {
    fn kind(&self) -> Kind {
        match self {
            Item::Skill(_) => Kind::Skills,
            Item::Plugin(_) => Kind::Plugins,
        }
    }

    pub fn id(&self) -> &str {
        match self {
            Item::Skill(skill) => &skill.id,
            Item::Plugin(plugin) => &plugin.id,
        }
    }

    pub fn name(&self) -> &str {
        match self {
            Item::Skill(skill) => &skill.name,
            Item::Plugin(plugin) => &plugin.name,
        }
    }

    pub fn read_only(&self) -> Option<ReadOnly> {
        match self {
            Item::Skill(skill) => skill.read_only,
            Item::Plugin(plugin) => plugin.read_only,
        }
    }

    /// Partly on counts as on. `None` if there is no telling.
    pub fn is_on(&self) -> Option<bool> {
        let state = match self {
            Item::Skill(skill) => skill.state,
            Item::Plugin(plugin) => plugin.state,
        };
        match state {
            SkillState::On | SkillState::Partial => Some(true),
            SkillState::Off => Some(false),
            SkillState::NotLoaded | SkillState::Unknown => None,
        }
    }
}

impl ToolReport {
    pub fn items(&self) -> impl Iterator<Item = Item<'_>> {
        let skills = self.skills.iter().map(Item::Skill);
        skills.chain(self.plugins.iter().map(Item::Plugin))
    }
}

/// Two quick clicks must not change the same file at the same time.
pub fn wait_for_turn() -> MutexGuard<'static, ()> {
    static ONE_AT_A_TIME: Mutex<()> = Mutex::new(());
    ONE_AT_A_TIME.lock().unwrap_or_else(PoisonError::into_inner)
}

/// Switches the skill or plugin with this ID, if this version may switch it at all.
pub fn switch(places: &Places, id: &str, on: bool) -> Result<(), ChangeError> {
    let _turn = wait_for_turn();
    for adapter in all() {
        let report = report(adapter.as_ref(), places);
        let Some(item) = report.items().find(|item| item.id() == id) else {
            continue;
        };
        if let Some(reason) = item.read_only() {
            return Err(
                match broken_file(places, adapter.as_ref(), &report, &item) {
                    Some(error) if reason == ReadOnly::BrokenSettings => error,
                    _ => ChangeError::ReadOnly,
                },
            );
        }
        let changes = [(report.tool, vec![Change { item, on }])];
        return make(places, &changes, &mut Vec::new()).map_err(|stopped| stopped.refusal.error);
    }
    Err(ChangeError::NotFound)
}

/// What is wrong with the settings file of this skill or plugin.
fn broken_file(
    places: &Places,
    adapter: &dyn ToolAdapter,
    report: &ToolReport,
    item: &Item,
) -> Option<ChangeError> {
    let file = places.display(&adapter.settings_file(places, item.kind()));
    let mut errors = report.config_errors.iter();
    let error = errors.find(|error| error.file == file)?;
    Some(ChangeError::BrokenSettings(error.clone()))
}

/// Makes all of these changes. If there is a problem with any of them, it makes none.
/// `done` gets the files that were changed.
pub fn make(
    places: &Places,
    changes: &[(ToolId, Vec<Change>)],
    done: &mut Vec<Versions>,
) -> Result<(), Box<Stopped>> {
    let edits = switches(places, changes);
    change_files(places, &as_edits(&edits), done)
}

/// Finds the problem `make` would stop at, without writing anything.
pub fn check(places: &Places, changes: &[(ToolId, Vec<Change>)]) -> Result<(), Box<Stopped>> {
    let edits = switches(places, changes);
    check_files(places, &as_edits(&edits))
}

fn as_edits<E: Edit>(edits: &[E]) -> Vec<&dyn Edit> {
    edits.iter().map(|edit| edit as &dyn Edit).collect()
}

/// One for each settings file that has to change.
fn switches<'a>(places: &'a Places, changes: &[(ToolId, Vec<Change<'a>>)]) -> Vec<Switches<'a>> {
    let mut edits: Vec<Switches> = Vec::new();
    for (tool, changes) in changes {
        for change in changes {
            let kind = change.item.kind();
            let file = find(*tool).settings_file(places, kind);
            match edits.iter_mut().find(|edit| edit.file == file) {
                Some(edit) => edit.changes.push(*change),
                None => edits.push(Switches {
                    places,
                    adapter: find(*tool),
                    kind,
                    file,
                    changes: vec![*change],
                }),
            }
        }
    }
    edits
}

/// Everything that is to be switched in one settings file.
struct Switches<'a> {
    places: &'a Places,
    adapter: Box<dyn ToolAdapter>,
    kind: Kind,
    file: PathBuf,
    changes: Vec<Change<'a>>,
}

impl Edit for Switches<'_> {
    fn file(&self) -> &Path {
        &self.file
    }

    fn new_text(&self, old: &str) -> Result<String, Refusal> {
        let text = without_bom(old);
        let bom = &old[..old.len() - text.len()];
        readable(
            self.places,
            self.adapter.as_ref(),
            self.kind,
            &self.file,
            old,
        )?;

        let mut skills = Vec::new();
        let mut plugins = Vec::new();
        for Change { item, on } in &self.changes {
            match item {
                Item::Skill(skill) => skills.push((*skill, *on)),
                Item::Plugin(plugin) => plugins.push((*plugin, *on)),
            }
        }
        let mut text = text.to_string();
        if !skills.is_empty() {
            text = self.adapter.switch_skills(self.places, &text, &skills)?;
        }
        if !plugins.is_empty() {
            text = self.adapter.switch_plugins(self.places, &text, &plugins)?;
        }
        Ok(format!("{bom}{text}"))
    }

    fn before_change(&self, old: &str) -> Result<(), ChangeError> {
        self.adapter
            .before_change(self.places, without_bom(old), &self.changes)
    }
}

/// Fails if the tool could not read this text, so that the file is left alone.
fn readable(
    places: &Places,
    adapter: &dyn ToolAdapter,
    kind: Kind,
    file: &Path,
    text: &str,
) -> Result<(), ChangeError> {
    let text = without_bom(text);
    adapter
        .check(kind, text)
        .map_err(|error| ChangeError::BrokenSettings(describe(places, file, text, error)))
}

/// An older version of one settings file.
pub struct Older<'a> {
    places: &'a Places,
    tool: ToolId,
    kind: Kind,
    pub file: PathBuf,
    pub backup: Backup,
}

impl Edit for Older<'_> {
    fn file(&self) -> &Path {
        &self.file
    }

    fn new_text(&self, old: &str) -> Result<String, Refusal> {
        let adapter = find(self.tool);
        readable(self.places, adapter.as_ref(), self.kind, &self.file, old)?;
        Ok(self.backup.text.clone())
    }
}

/// What `restore` brings back: the newest version of the settings that differs from the
/// current one. A backup made just before a failed change, for example, would bring
/// nothing back. With two files, both of them if they were last changed together.
///
/// A file that cannot be read counts, too. If it was changed last, the other file must not
/// go back in its place. It is not replaced either: see `readable`.
pub fn last_backup<'a>(adapter: &dyn ToolAdapter, places: &'a Places) -> Vec<Older<'a>> {
    let mut found: Vec<Older> = adapter
        .files(places)
        .into_iter()
        .filter_map(|(kind, file)| {
            let current = read_if_there(&file).ok();
            let nothing_set = || backups::nothing_set(&file).to_string();
            let current = current.map(|text| text.unwrap_or_else(nothing_set));
            let works = |text: &str| adapter.check(kind, without_bom(text)).is_ok();
            let backup = backups::newest(places, &file, |text| {
                current.as_deref() != Some(text) && works(text)
            })?;
            Some(Older {
                places,
                tool: adapter.id(),
                kind,
                file,
                backup,
            })
        })
        .collect();
    let newest = found.iter().map(|older| older.backup.time.clone()).max();
    found.retain(|older| Some(&older.backup.time) == newest.as_ref());
    found
}

/// Brings the settings of one tool back to `last_backup`. The current version is
/// backed up first, so doing this twice changes nothing.
pub fn restore(places: &Places, tool: ToolId) -> Result<(), ChangeError> {
    let _turn = wait_for_turn();
    let adapter = find(tool);
    let backups = last_backup(adapter.as_ref(), places);
    if backups.is_empty() {
        let error = report(adapter.as_ref(), places)
            .config_errors
            .into_iter()
            .next();
        return Err(error.map_or(ChangeError::NoBackup, ChangeError::BrokenSettings));
    }
    change_all_or_none(places, &as_edits(&backups)).map_err(|stopped| stopped.refusal.error)
}
