//! One adapter per tool. To support a new tool, add a file here, implement
//! `ToolAdapter`, and list it in `all()`.

mod antigravity;
mod changes;
mod claude_code;
mod codex;
mod plugin_files;

use std::path::{Path, PathBuf};

pub use changes::{Change, Item, check, make, restore, switch, wait_for_turn};

use crate::config_file::SyntaxError;
use crate::memory;
use crate::model::{
    ChangeError, ConfigError, LastBackup, Overview, Plugin, Problem, ReadOnly, Refusal,
    SettingsFiles, Skill, SkillState, Source, ToolId, ToolReport,
};
use crate::paths::Places;
use crate::presets;
use crate::skill_file;

/// What a settings file is about. A tool can keep the two in different files.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Kind {
    Skills,
    Plugins,
}

pub trait ToolAdapter {
    fn id(&self) -> ToolId;

    /// Is the tool set up on this computer?
    fn detect(&self, places: &Places) -> bool;

    /// Files and folders that only a folder of this tool would have. They tell a
    /// folder picked by the user from a wrong one.
    fn folder_contents(&self) -> &'static [&'static str];

    /// The file that says which skills or plugins are off. It may not exist yet. The app
    /// writes to no other files of the tool.
    fn settings_file(&self, places: &Places, kind: Kind) -> PathBuf;

    /// Both settings files, or the one that is used for both.
    fn files(&self, places: &Places) -> Vec<(Kind, PathBuf)> {
        let mut files = vec![(Kind::Skills, self.settings_file(places, Kind::Skills))];
        let plugins = self.settings_file(places, Kind::Plugins);
        if plugins != files[0].1 {
            files.push((Kind::Plugins, plugins));
        }
        files
    }

    /// Every global skill of the tool, with its current state.
    fn list(&self, places: &Places) -> Listing;

    /// Can the tool read a settings file with this text?
    fn check(&self, kind: Kind, text: &str) -> Result<(), SyntaxError>;

    /// The text of the settings file with these skills from `list` switched, and nothing
    /// else different. It must not write anything: the app calls it to look for problems, too.
    fn switch_skills(
        &self,
        places: &Places,
        text: &str,
        skills: &[(&Skill, bool)],
    ) -> Result<String, Refusal>;

    /// The same for plugins. They can need each other, and only what is on in the end counts.
    fn switch_plugins(
        &self,
        places: &Places,
        text: &str,
        plugins: &[(&Plugin, bool)],
    ) -> Result<String, Refusal>;

    /// Runs right before the settings file is changed. `text` is what it still says.
    fn before_change(&self, _: &Places, _text: &str, _: &[Change]) -> Result<(), ChangeError> {
        Ok(())
    }
}

#[derive(Default)]
pub struct Listing {
    pub skills: Vec<Skill>,
    /// Bundles that are switched as a whole, also those without skills.
    pub plugins: Vec<Plugin>,
    /// For each settings file that is broken. The skills and plugins are still listed.
    pub config_errors: Vec<ConfigError>,
}

/// In the order the tabs are shown.
pub fn all() -> Vec<Box<dyn ToolAdapter>> {
    vec![
        Box::new(claude_code::ClaudeCode),
        Box::new(codex::Codex),
        Box::new(antigravity::Antigravity),
    ]
}

/// Every tool as it is now, without the pins.
pub fn reports(places: &Places) -> Vec<ToolReport> {
    let adapters = all();
    let reports = adapters
        .iter()
        .map(|adapter| report(adapter.as_ref(), places));
    reports.collect()
}

pub fn overview(places: &Places) -> Overview {
    let memory = memory::load(places);
    let mut tools = reports(places);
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
        presets: presets::list(places),
        // Only `commands.rs` knows what was loaded.
        can_undo_preset_in: Vec::new(),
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
            plugin.read_only = plugin.read_only.or(Some(ReadOnly::BrokenSettings));
        }
    }
    listing
        .skills
        .sort_by_cached_key(|skill| (skill.name.to_lowercase(), skill.id.clone()));
    let (folder, folder_source) = places.folder(adapter.id());
    let shown = |kind| places.display(&adapter.settings_file(places, kind));
    let mut backups = changes::last_backup(adapter, places);
    let is_broken = |file: &PathBuf| {
        let file = places.display(file);
        listing.config_errors.iter().any(|error| error.file == file)
    };
    if backups.iter().any(|older| is_broken(&older.file)) {
        // The user has to repair that file first.
        backups.clear();
    }
    ToolReport {
        tool: adapter.id(),
        installed,
        folder: places.display(folder),
        folder_source,
        skills: listing.skills,
        plugins: listing.plugins,
        settings_files: SettingsFiles {
            skills: shown(Kind::Skills),
            plugins: shown(Kind::Plugins),
        },
        config_errors: listing.config_errors,
        last_backup: backups.first().map(|newest| LastBackup {
            time: newest.backup.time.clone(),
            files: backups
                .iter()
                .map(|older| places.display(&older.file))
                .collect(),
        }),
    }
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

/// The settings files of one tool.
pub fn settings_files(places: &Places, tool: ToolId) -> Vec<PathBuf> {
    let files = find(tool).files(places);
    files.into_iter().map(|(_, file)| file).collect()
}

/// The tool that this settings file belongs to.
pub fn tool_of(places: &Places, settings_file: &Path) -> ToolId {
    all()
        .iter()
        .find(|adapter| {
            adapter
                .files(places)
                .iter()
                .any(|(_, file)| file == settings_file)
        })
        .expect("every settings file belongs to a tool")
        .id()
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
