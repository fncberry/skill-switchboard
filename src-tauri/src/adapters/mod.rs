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
    ChangeError, ConfigError, Overview, Plugin, Problem, ReadOnly, Skill, SkillState, Source,
    ToolId, ToolReport,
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

    /// Like `switch`, for a plugin from `list`. Only for tools that list plugins.
    fn switch_plugin(&self, _: &Places, _: &Plugin, _on: bool) -> Result<(), ChangeError> {
        Err(ChangeError::ReadOnly)
    }
}

#[derive(Default)]
pub struct Listing {
    pub skills: Vec<Skill>,
    /// Bundles that are switched as a whole, also those without skills.
    pub plugins: Vec<Plugin>,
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
    let mut tools: Vec<_> = all()
        .iter()
        .map(|adapter| report(adapter.as_ref(), places))
        .collect();
    for ToolReport {
        skills, plugins, ..
    } in &mut tools
    {
        for skill in skills {
            skill.pinned = memory.pins.skills.contains(&skill.folder);
        }
        for plugin in plugins {
            plugin.pinned = memory.pins.plugins.contains(&plugin.id);
        }
    }
    Overview {
        test_home: places
            .test_home
            .then(|| places.home.to_string_lossy().into_owned()),
        language: memory.language,
        theme: memory.theme,
        shared_folder: places.display(&places.shared_skills),
        tools,
    }
}

fn report(adapter: &dyn ToolAdapter, places: &Places) -> ToolReport {
    let installed = adapter.detect(places);
    let mut listing = if installed {
        adapter.list(places)
    } else {
        Listing::default()
    };
    for skill in &mut listing.skills {
        skill.read_only = skill.read_only.or(match skill.state {
            SkillState::NotLoaded => Some(ReadOnly::NotLoaded),
            SkillState::Unknown => Some(ReadOnly::BrokenSettings),
            _ => None,
        });
    }
    for plugin in &mut listing.plugins {
        if plugin.state == SkillState::Unknown {
            plugin.read_only = Some(ReadOnly::BrokenSettings);
        }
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
        plugins: listing.plugins,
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

/// Switches the skill or plugin with this ID, if this version may switch it at all.
pub fn switch(places: &Places, id: &str, on: bool) -> Result<(), ChangeError> {
    let _turn = wait_for_turn();
    for adapter in all() {
        let report = report(adapter.as_ref(), places);
        let may_switch = |read_only: Option<ReadOnly>| match (read_only, &report.config_error) {
            (None, _) => Ok(()),
            (Some(ReadOnly::BrokenSettings), Some(error)) => {
                Err(ChangeError::BrokenSettings(error.clone()))
            }
            (Some(_), _) => Err(ChangeError::ReadOnly),
        };
        if let Some(skill) = report.skills.iter().find(|skill| skill.id == id) {
            may_switch(skill.read_only)?;
            return adapter.switch(places, skill, on);
        }
        if let Some(plugin) = report.plugins.iter().find(|plugin| plugin.id == id) {
            may_switch(plugin.read_only)?;
            return adapter.switch_plugin(places, plugin, on);
        }
    }
    Err(ChangeError::NotFound)
}

/// Keeps the skills and plugins with these IDs at the top of the lists, or no
/// longer. This is only remembered by the app.
pub fn pin(places: &Places, ids: &[String], on: bool) -> Result<(), ChangeError> {
    let _turn = wait_for_turn();
    let mut skills = Vec::new();
    let mut plugins = Vec::new();
    for adapter in all() {
        let report = report(adapter.as_ref(), places);
        let found = report
            .skills
            .into_iter()
            .filter(|skill| ids.contains(&skill.id));
        skills.extend(found.map(|skill| skill.folder));
        let found = report
            .plugins
            .into_iter()
            .filter(|plugin| ids.contains(&plugin.id));
        plugins.extend(found.map(|plugin| plugin.id));
    }
    if skills.is_empty() && plugins.is_empty() {
        return Err(ChangeError::NotFound);
    }
    memory::change(places, |memory| {
        let pins = &mut memory.pins;
        for (pinned, names) in [(&mut pins.skills, skills), (&mut pins.plugins, plugins)] {
            if on {
                pinned.extend(names);
            } else {
                pinned.retain(|name| !names.contains(name));
            }
        }
    })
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
        pinned: false,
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
