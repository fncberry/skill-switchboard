//! One adapter per tool. To support a new tool, add a file here, implement
//! `ToolAdapter`, and list it in `all()`.

mod antigravity;
mod claude_code;
mod codex;

use std::path::{Path, PathBuf};
use std::sync::{Mutex, PoisonError};

use crate::model::{
    ConfigError, Overview, Problem, ReadOnly, Skill, SkillState, Source, SwitchError, ToolId,
    ToolReport,
};
use crate::paths::Places;
use crate::skill_file;

pub trait ToolAdapter {
    fn id(&self) -> ToolId;

    /// Is the tool set up on this computer?
    fn detect(&self, places: &Places) -> bool;

    /// The file that says which skills are off. It may not exist yet.
    fn settings_file(&self, places: &Places) -> PathBuf;

    /// Every global skill of the tool, with its current state.
    fn list(&self, places: &Places) -> Listing;

    /// Switches one skill from `list` by editing the settings file, and nothing
    /// else. Must go through `safe_write::edit_settings`.
    fn switch(&self, places: &Places, skill: &Skill, on: bool) -> Result<(), SwitchError>;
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
    Overview {
        test_home: places
            .test_home
            .then(|| places.home.to_string_lossy().into_owned()),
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
    ToolReport {
        tool: adapter.id(),
        installed,
        skills: listing.skills,
        settings_file: places.display(&adapter.settings_file(places)),
        config_error: listing.config_error,
    }
}

/// Switches the skill with this ID, if this version may switch it at all.
pub fn switch(places: &Places, id: &str, on: bool) -> Result<(), SwitchError> {
    // `safe_write` refuses as well. This only makes sure it is the first answer.
    if !places.test_home {
        return Err(SwitchError::TestOnly);
    }
    // Two quick clicks must not edit the same file at the same time.
    static ONE_AT_A_TIME: Mutex<()> = Mutex::new(());
    let _turn = ONE_AT_A_TIME.lock().unwrap_or_else(PoisonError::into_inner);

    for adapter in all() {
        let report = report(adapter.as_ref(), places);
        let Some(skill) = report.skills.iter().find(|skill| skill.id == id) else {
            continue;
        };
        return match (skill.read_only, report.config_error) {
            (None, _) => adapter.switch(places, skill, on),
            (Some(ReadOnly::BrokenSettings), Some(error)) => {
                Err(SwitchError::BrokenSettings(error))
            }
            (Some(_), _) => Err(SwitchError::ReadOnly),
        };
    }
    Err(SwitchError::NotFound)
}

/// The settings file of one tool, to show it in the file manager.
pub fn settings_file(places: &Places, tool: ToolId) -> Option<PathBuf> {
    all()
        .iter()
        .find(|adapter| adapter.id() == tool)
        .map(|adapter| adapter.settings_file(places))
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
        paths: vec![path.to_path_buf()],
    }
}
