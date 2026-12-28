//! Antigravity: https://antigravity.google/docs/customization-discovery

use std::path::{Path, PathBuf};

use serde_json::Value;

use super::{Listing, ToolAdapter, read_skill};
use crate::config_file::{self, RELAXED, parse_json};
use crate::model::{ReadOnly, Skill, SkillState, Source, ToolId};
use crate::paths::Places;
use crate::skill_file;

pub struct Antigravity;

/// A folder Antigravity reads skills from.
struct Root {
    path: PathBuf,
    /// False for the older and CLI-only folders, which this version only shows.
    switchable: bool,
}

impl ToolAdapter for Antigravity {
    fn id(&self) -> ToolId {
        ToolId::Antigravity
    }

    /// `~/.gemini` alone is not enough, because Gemini CLI uses it too.
    fn detect(&self, places: &Places) -> bool {
        ["config", "antigravity", "antigravity-cli"]
            .iter()
            .any(|folder| places.gemini.join(folder).is_dir())
    }

    fn settings_file(&self, places: &Places) -> PathBuf {
        places.gemini.join("config").join("skills.json")
    }

    fn list(&self, places: &Places) -> Listing {
        let manifest = config_file::read(places, &self.settings_file(places), |text| {
            parse_json(text, &RELAXED)
        });
        let excluded = manifest.as_ref().ok().map(excluded_names);

        let mut skills: Vec<Skill> = Vec::new();
        for root in roots(places) {
            for (folder, path) in skill_file::folders_in(&root.path) {
                let state = match &excluded {
                    None => SkillState::Unknown,
                    Some(names) if names.iter().any(|name| matches(name, &folder, &path)) => {
                        SkillState::Off
                    }
                    Some(_) => SkillState::On,
                };
                // `exclude` hides a folder name everywhere, so the same name in
                // several places is one row. The first place wins, as in Antigravity.
                if let Some(row) = skills.iter_mut().find(|skill| skill.folder == folder) {
                    row.locations.push(places.display(&path));
                    if places.is_shared(&path) {
                        row.source = Source::Shared;
                    }
                    // Only a hand-written path pattern can split a row like this.
                    if root.switchable && row.state != state {
                        row.state = SkillState::Partial;
                    }
                    continue;
                }
                let id = format!("antigravity/{folder}");
                let mut skill = read_skill(places, id, &folder, &path);
                skill.state = state;
                skill.read_only = (!root.switchable).then_some(ReadOnly::OtherFolder);
                skills.push(skill);
            }
        }
        Listing {
            skills,
            config_error: manifest.err(),
        }
    }
}

/// In the order Antigravity prefers them.
fn roots(places: &Places) -> Vec<Root> {
    let gemini = &places.gemini;
    let root = |path, switchable| Root { path, switchable };
    vec![
        root(gemini.join("config").join("skills"), true),
        root(places.shared_skills.clone(), true),
        root(gemini.join("antigravity-cli").join("skills"), false),
        root(gemini.join("skills"), false),
        root(gemini.join("antigravity").join("skills"), false),
    ]
}

/// The top-level `exclude` list of skills.json.
fn excluded_names(manifest: &Value) -> Vec<String> {
    manifest["exclude"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|name| name.as_str().map(str::to_string))
        .collect()
}

/// A plain entry is an exact folder name. An entry with a slash is the end of a path.
fn matches(entry: &str, folder: &str, path: &Path) -> bool {
    if entry.contains('/') {
        path.to_string_lossy().replace('\\', "/").ends_with(entry)
    } else {
        entry == folder
    }
}
