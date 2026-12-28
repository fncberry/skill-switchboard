//! One adapter per tool. To support a new tool, add a file here, implement
//! `ToolAdapter`, and list it in `all()`.

mod antigravity;
mod claude_code;
mod codex;

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard, PoisonError};

use crate::backups::{self, Backup};
use crate::config_file::{self, SyntaxError, without_bom};
use crate::memory;
use crate::model::{
    ChangeError, ConfigError, Overview, Problem, ReadOnly, Skill, SkillState, Source, ToolId,
    ToolReport,
};
use crate::paths::Places;
use crate::safe_write::restore_settings;
use crate::skill_file;

pub trait ToolAdapter {
    fn id(&self) -> ToolId;

    /// Is the tool set up on this computer?
    fn detect(&self, places: &Places) -> bool;

    /// Files and folders that only a folder of this tool would have. They tell a
    /// folder picked by the user from a wrong one.
    fn folder_contents(&self) -> &'static [&'static str];

    /// The file that says which skills are off. It may not exist yet. The app
    /// writes to no other file of the tool.
    fn settings_file(&self, places: &Places) -> PathBuf;

    /// Every global skill of the tool, with its current state.
    fn list(&self, places: &Places) -> Listing;

    /// Can the tool read a settings file with this text?
    fn check(&self, text: &str) -> Result<(), SyntaxError>;

    /// Switches one skill from `list` by editing the settings file, and nothing
    /// else. Must go through `safe_write::edit_settings`.
    fn switch(&self, places: &Places, skill: &Skill, on: bool) -> Result<(), ChangeError>;
}

pub struct Listing {
    pub skills: Vec<Skill>,
    /// Set when the settings file is broken. The skills are still listed.
    pub config_error: Option<ConfigError>,
}

/// In the order the tabs are shown.
pub fn all() -> Vec<Box<dyn ToolAdapter>> {
    vec![
        Box::new(claude_code::ClaudeCode),
        Box::new(antigravity::Antigravity),
        Box::new(codex::Codex),
    ]
}

pub fn overview(places: &Places) -> Overview {
    let memory = memory::load(places);
    Overview {
        test_home: places
            .test_home
            .then(|| places.home.to_string_lossy().into_owned()),
        language: memory.language,
        theme: memory.theme,
        shared_folder: places.display(&places.shared_skills),
        tools: all()
            .iter()
            .map(|adapter| report(adapter.as_ref(), places))
            .collect(),
    }
}

fn report(adapter: &dyn ToolAdapter, places: &Places) -> ToolReport {
    let installed = adapter.detect(places);
    let mut listing = if installed {
        adapter.list(places)
    } else {
        Listing {
            skills: Vec::new(),
            config_error: None,
        }
    };
    for skill in &mut listing.skills {
        skill.read_only = skill.read_only.or(match skill.state {
            SkillState::NotLoaded => Some(ReadOnly::NotLoaded),
            SkillState::Unknown => Some(ReadOnly::BrokenSettings),
            _ => None,
        });
    }
    listing
        .skills
        .sort_by_cached_key(|skill| (skill.name.to_lowercase(), skill.id.clone()));
    let (folder, folder_source) = places.folder(adapter.id());
    ToolReport {
        tool: adapter.id(),
        installed,
        folder: places.display(folder),
        folder_source,
        skills: listing.skills,
        settings_file: places.display(&adapter.settings_file(places)),
        config_error: listing.config_error,
        last_backup: last_backup(adapter, places).map(|backup| backup.time),
    }
}

/// The newest version of the settings that differs from the current one. A backup
/// made just before a failed change, for example, would bring nothing back.
fn last_backup(adapter: &dyn ToolAdapter, places: &Places) -> Option<Backup> {
    let file = adapter.settings_file(places);
    let current = fs::read_to_string(&file).ok();
    backups::newest(places, &file, |text| {
        current.as_deref() != Some(text) && adapter.check(without_bom(text)).is_ok()
    })
}

/// Brings the settings of one tool back to `last_backup`. The current version is
/// backed up first, so doing this twice changes nothing.
pub fn restore(places: &Places, tool: ToolId) -> Result<(), ChangeError> {
    let _turn = wait_for_turn();
    let adapter = find(tool);
    let file = adapter.settings_file(places);
    let backup = last_backup(adapter.as_ref(), places).ok_or(ChangeError::NoBackup)?;
    restore_settings(places, &file, &backup.text, |current| {
        adapter
            .check(current)
            .map_err(|error| config_file::describe(places, &file, current, error))
            .map_err(ChangeError::BrokenSettings)
    })
}

/// Two quick clicks must not change the same file at the same time.
pub fn wait_for_turn() -> MutexGuard<'static, ()> {
    static ONE_AT_A_TIME: Mutex<()> = Mutex::new(());
    ONE_AT_A_TIME.lock().unwrap_or_else(PoisonError::into_inner)
}

/// Switches the skill with this ID, if this version may switch it at all.
pub fn switch(places: &Places, id: &str, on: bool) -> Result<(), ChangeError> {
    let _turn = wait_for_turn();
    for adapter in all() {
        let report = report(adapter.as_ref(), places);
        let Some(skill) = report.skills.iter().find(|skill| skill.id == id) else {
            continue;
        };
        return match (skill.read_only, report.config_error) {
            (None, _) => adapter.switch(places, skill, on),
            (Some(ReadOnly::BrokenSettings), Some(error)) => {
                Err(ChangeError::BrokenSettings(error))
            }
            (Some(_), _) => Err(ChangeError::ReadOnly),
        };
    }
    Err(ChangeError::NotFound)
}

/// The settings file of one tool.
pub fn settings_file(places: &Places, tool: ToolId) -> PathBuf {
    find(tool).settings_file(places)
}

pub fn folder_contents(tool: ToolId) -> Vec<&'static str> {
    find(tool).folder_contents().to_vec()
}

fn find(tool: ToolId) -> Box<dyn ToolAdapter> {
    all()
        .into_iter()
        .find(|adapter| adapter.id() == tool)
        .expect("every tool has an adapter")
}

/// Reads one skill folder. The adapter then fills in what only it knows.
fn read_skill(places: &Places, id: String, folder: &str, path: &Path) -> Skill {
    let details = skill_file::read(path);
    Skill {
        id,
        folder: folder.to_string(),
        name: details.name.unwrap_or_else(|| folder.to_string()),
        description: details.description,
        source: if places.is_shared(path) {
            Source::Shared
        } else {
            Source::Personal
        },
        plugin: None,
        state: if details.problem == Some(Problem::Unreadable) {
            SkillState::NotLoaded
        } else {
            SkillState::On
        },
        read_only: None,
        problem: details.problem,
        locations: vec![places.display(path)],
        versions: details.fingerprint.into_iter().collect(),
        paths: vec![path.to_path_buf()],
    }
}
