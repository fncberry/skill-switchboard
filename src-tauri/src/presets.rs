//! Presets: which skills and plugins are on and which are off, saved under a name. They
//! are kept in `<app data>/presets.json`, which has their IDs and nothing of the settings.

use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::adapters::{self, Change, Item, wait_for_turn};
use crate::backups;
use crate::config_file::{self, STRICT, SyntaxError, parse_json};
use crate::model::{
    ChangeError, ConfigError, Halt, PresetError, PresetInfo, PresetItem, PresetList, Preview,
    SettingsFile, ToolId, ToolPreview, ToolReport,
};
use crate::paths::Places;
use crate::safe_write::{Edit, Stopped, Versions, change_all_or_none, save_own_file};

const FILE: &str = "presets.json";
const LONGEST_NAME: usize = 60;

#[derive(Default, Serialize, Deserialize)]
struct Presets {
    /// Oldest first.
    presets: Vec<Preset>,
}

#[derive(Serialize, Deserialize)]
struct Preset {
    id: String,
    name: String,
    tools: BTreeMap<ToolId, States>,
}

/// The IDs of skills and plugins, and whether they are on.
type States = BTreeMap<String, bool>;

impl Presets {
    /// A file that cannot be read is an error, so that it is not replaced by an empty one.
    fn read(places: &Places) -> Result<Self, ConfigError> {
        config_file::read(places, &places.app_data.join(FILE), |text| {
            if text.trim().is_empty() {
                return Ok(Presets::default());
            }
            let wrong = |message: &str| SyntaxError {
                message: message.into(),
                offset: None,
            };
            let presets: Presets = serde_json::from_value(parse_json(text, &STRICT)?)
                .map_err(|_| wrong("not a list of presets"))?;
            // Someone copied one by hand. There is no telling which of them is meant.
            let ids: BTreeSet<_> = presets.presets.iter().map(|preset| &preset.id).collect();
            if ids.len() < presets.presets.len() {
                return Err(wrong("two presets with the same ID"));
            }
            Ok(presets)
        })
    }

    fn write(&self, places: &Places) -> Result<(), PresetError> {
        let text = serde_json::to_string_pretty(self).expect("plain strings are valid JSON");
        Ok(save_own_file(places, FILE, &text)?)
    }

    fn find(&mut self, id: &str) -> Result<&mut Preset, PresetError> {
        let mut presets = self.presets.iter_mut();
        presets
            .find(|preset| preset.id == id)
            .ok_or(PresetError::Gone)
    }

    /// The name without needless spaces, if the preset with this ID can have it.
    fn name_for(&self, id: &str, name: &str) -> Result<String, PresetError> {
        let name = name.split_whitespace().collect::<Vec<_>>().join(" ");
        let is_taken = self
            .presets
            .iter()
            .any(|other| other.id != id && other.name.to_lowercase() == name.to_lowercase());
        if name.is_empty() {
            Err(PresetError::NoName)
        } else if name.chars().count() > LONGEST_NAME {
            Err(PresetError::LongName)
        } else if is_taken {
            Err(PresetError::SameName)
        } else {
            Ok(name)
        }
    }
}

pub fn list(places: &Places) -> PresetList {
    let (presets, error) = match Presets::read(places) {
        Ok(Presets { presets }) => (presets, None),
        Err(error) => (Vec::new(), Some(error)),
    };
    let info = |preset: Preset| PresetInfo {
        size: preset.tools.values().map(BTreeMap::len).sum(),
        tools: preset.tools.into_keys().collect(),
        id: preset.id,
        name: preset.name,
    };
    PresetList {
        list: presets.into_iter().map(info).collect(),
        error,
    }
}

/// Saves the present state of these tools as a new preset.
pub fn save(places: &Places, name: &str, tools: &[ToolId]) -> Result<(), PresetError> {
    let _turn = wait_for_turn();
    let mut all = Presets::read(places)?;
    let id = backups::now();
    let name = all.name_for(&id, name)?;
    let tools = present_states(places, tools)?;
    if tools.is_empty() {
        return Err(PresetError::NoTools);
    }
    all.presets.push(Preset { id, name, tools });
    all.write(places)
}

/// Replaces what a preset has by the present state of the same tools.
pub fn overwrite(places: &Places, id: &str) -> Result<(), PresetError> {
    let _turn = wait_for_turn();
    let mut all = Presets::read(places)?;
    let preset = all.find(id)?;
    let tools: Vec<_> = preset.tools.keys().copied().collect();
    // Tools that are not there keep what they have.
    preset.tools.extend(present_states(places, &tools)?);
    all.write(places)
}

pub fn rename(places: &Places, id: &str, name: &str) -> Result<(), PresetError> {
    let _turn = wait_for_turn();
    let mut all = Presets::read(places)?;
    let name = all.name_for(id, name)?;
    all.find(id)?.name = name;
    all.write(places)
}

pub fn delete(places: &Places, id: &str) -> Result<(), PresetError> {
    let _turn = wait_for_turn();
    let mut all = Presets::read(places)?;
    all.find(id)?;
    all.presets.retain(|preset| preset.id != id);
    all.write(places)
}

/// What can be switched in the app, for each of these tools that is there.
fn present_states(
    places: &Places,
    tools: &[ToolId],
) -> Result<BTreeMap<ToolId, States>, PresetError> {
    let mut states = BTreeMap::new();
    for report in adapters::reports(places) {
        if !report.installed || !tools.contains(&report.tool) {
            continue;
        }
        if let Some(error) = report.config_errors.first() {
            return Err(error.clone().into());
        }
        let items = report.items().filter(|item| item.read_only().is_none());
        let state = |item: Item| Some((item.id().to_string(), item.is_on()?));
        states.insert(report.tool, items.filter_map(state).collect());
    }
    Ok(states)
}

/// What loading a preset would do. Changes nothing.
pub fn preview(places: &Places, id: &str) -> Result<Preview, PresetError> {
    let _turn = wait_for_turn();
    let mut all = Presets::read(places)?;
    let reports = adapters::reports(places);
    Ok(plan(places, all.find(id)?, &reports).0)
}

/// The files that a loaded preset has changed, and what they said. This stays in memory,
/// because settings can have keys in them.
#[derive(Default)]
pub struct Loaded(Vec<(SettingsFile, Versions)>);

impl Loaded {
    /// The files that are not as they were before the preset was loaded.
    fn left(&self) -> impl Iterator<Item = &(SettingsFile, Versions)> {
        self.0.iter().filter(|(_, versions)| !versions.is_undone())
    }

    /// The tools that these files belong to.
    pub fn tools_left(&self) -> Vec<ToolId> {
        let mut tools: Vec<_> = self.left().map(|(about, _)| about.tool).collect();
        // One has two files, next to each other in the list.
        tools.dedup();
        tools
    }

    /// The tool and name of a file at that time. It is no longer a settings file of a tool
    /// if the user has picked another folder since.
    fn about(&self, file: &Path) -> SettingsFile {
        let mut files = self.0.iter();
        let found = files.find(|(_, versions)| versions.file == file);
        found.expect("only these files are undone").0.clone()
    }
}

/// Switches everything the way it is in the preset, but only if that is what the user has
/// been `shown`. Every settings file is written once, or none if one has a problem.
/// `loaded` gets what has to be known to undo it, also if it stops halfway.
pub fn load(
    places: &Places,
    id: &str,
    shown: Option<&Preview>,
    loaded: &mut Loaded,
) -> Result<(), PresetError> {
    let _turn = wait_for_turn();
    let mut all = Presets::read(places)?;
    let reports = adapters::reports(places);
    let (preview, changes) = plan(places, all.find(id)?, &reports);
    if shown != Some(&preview) {
        return Err(PresetError::Outdated);
    }
    if let Some(problem) = preview.problem {
        return Err(PresetError::Halted(Box::new(problem)));
    }
    let mut done = Vec::new();
    let result = adapters::make(places, &changes, &mut done);
    if !done.is_empty() {
        let about = |versions: Versions| (settings_file(places, &versions.file), versions);
        *loaded = Loaded(done.into_iter().map(about).collect());
    }
    result.map_err(|stopped| {
        let halt = halted(*stopped, |file| settings_file(places, file));
        PresetError::Halted(Box::new(halt))
    })
}

/// Makes every file what it was before the preset was loaded. If one of them was changed
/// since, or there is another problem, all of them stay as they are.
pub fn undo(places: &Places, loaded: &mut Loaded) -> Result<(), PresetError> {
    let _turn = wait_for_turn();
    let changed = loaded.left().filter(|(_, file)| file.is_changed_since());
    let files: Vec<_> = changed.map(|(about, _)| about.clone()).collect();
    if !files.is_empty() {
        return Err(PresetError::ChangedSince { files });
    }
    let edits: Vec<_> = loaded.left().map(|(_, file)| file as &dyn Edit).collect();
    if let Err(stopped) = change_all_or_none(places, &edits) {
        let halt = halted(*stopped, |file| loaded.about(file));
        // Someone was quicker than the look at the files above.
        if halt.error == ChangeError::ChangedMeanwhile && halt.written.is_empty() {
            return Err(PresetError::ChangedSince {
                files: vec![halt.at],
            });
        }
        return Err(PresetError::Halted(Box::new(halt)));
    }
    *loaded = Loaded::default();
    Ok(())
}

type Changes<'a> = Vec<(ToolId, Vec<Change<'a>>)>;

fn plan<'a>(places: &Places, preset: &Preset, reports: &'a [ToolReport]) -> (Preview, Changes<'a>) {
    let mut tools = Vec::new();
    let mut changes = Vec::new();
    let mut problem = None;
    for report in reports {
        let Some(states) = preset.tools.get(&report.tool) else {
            continue;
        };
        match report.config_errors.first() {
            Some(error) => {
                tools.push(ToolPreview::new(report, false));
                problem = problem.or_else(|| Some(unreadable(report.tool, error)));
            }
            None => {
                let (tool, wanted) = compare(report, states);
                tools.push(tool);
                changes.push((report.tool, wanted));
            }
        }
    }
    // Looks at every file with all the changes made, for plugins that need each other.
    let problem = problem.or_else(|| {
        let stopped = adapters::check(places, &changes).err()?;
        Some(halted(*stopped, |file| settings_file(places, file)))
    });
    let preview = Preview {
        id: preset.id.clone(),
        tools,
        problem,
    };
    (preview, changes)
}

/// What has to be switched in one tool, and what is left alone.
fn compare<'a>(report: &'a ToolReport, states: &States) -> (ToolPreview, Vec<Change<'a>>) {
    let mut shown = ToolPreview::new(report, true);
    let mut changes = Vec::new();
    let mut states = states.clone();
    for item in report.items() {
        let about = PresetItem {
            id: item.id().to_string(),
            name: item.name().to_string(),
            plugin: matches!(item, Item::Plugin(_)),
        };
        let can_change = item.read_only().is_none();
        match states.remove(item.id()) {
            None if can_change => shown.added.push(about),
            None => {}
            Some(on) if item.is_on() == Some(on) => {}
            Some(_) if !can_change => shown.locked.push(about),
            Some(on) => {
                let list = if on {
                    &mut shown.turn_on
                } else {
                    &mut shown.turn_off
                };
                list.push(about);
                changes.push(Change { item, on });
            }
        }
    }
    // Nothing is left of these but their ID, which ends in the name of the folder.
    let missing = states.into_keys().map(|id| PresetItem {
        name: id.rsplit('/').next().unwrap_or(&id).to_string(),
        plugin: id.split('/').nth(1) == Some("plugins") && id.split('/').count() == 3,
        id,
    });
    shown.missing = missing.collect();
    (shown, changes)
}

fn unreadable(tool: ToolId, error: &ConfigError) -> Halt {
    let file = error.file.clone();
    let error = ChangeError::BrokenSettings(error.clone());
    Halt::new(SettingsFile { tool, file }, error)
}

fn halted(stopped: Stopped, about: impl Fn(&Path) -> SettingsFile) -> Halt {
    let all = |files: &[PathBuf]| files.iter().map(|file| about(file)).collect();
    Halt {
        at: about(&stopped.file),
        item: stopped.refusal.item,
        error: stopped.refusal.error,
        written: all(&stopped.written),
        left: all(&stopped.left),
    }
}

fn settings_file(places: &Places, file: &Path) -> SettingsFile {
    SettingsFile {
        tool: adapters::tool_of(places, file),
        file: places.display(file),
    }
}
