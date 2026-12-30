//! Antigravity: https://antigravity.google/docs/customization-discovery

mod plugins;

use std::path::{Path, PathBuf};

use jsonc_parser::cst::CstNode;
use jsonc_parser::json;
use serde_json::Value;

use super::{Kind, Listing, ToolAdapter, read_skill};
use crate::config_file::{self, RELAXED, SyntaxError, editable_json, parse_json};
use crate::model::{ChangeError, Plugin, ReadOnly, Refusal, Skill, SkillState, Source, ToolId};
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
        self.folder_contents()
            .iter()
            .any(|folder| places.gemini.join(folder).is_dir())
    }

    fn folder_contents(&self) -> &'static [&'static str] {
        &["config", "antigravity", "antigravity-cli"]
    }

    fn settings_file(&self, places: &Places, kind: Kind) -> PathBuf {
        places.gemini.join("config").join(match kind {
            Kind::Skills => "skills.json",
            Kind::Plugins => "config.json",
        })
    }

    fn list(&self, places: &Places) -> Listing {
        let manifest =
            config_file::read(places, &self.settings_file(places, Kind::Skills), |text| {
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
                    let version = skill_file::read(&path).fingerprint;
                    row.versions
                        .extend(version.filter(|version| !row.versions.contains(version)));
                    if places.is_shared(&path) {
                        row.source = Source::Shared;
                    }
                    if root.switchable {
                        // Only a hand-written path pattern can split a row like this.
                        if row.state != state {
                            row.state = SkillState::Partial;
                        }
                        row.paths.push(path);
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

        let config_json = self.settings_file(places, Kind::Plugins);
        let config = config_file::read(places, &config_json, plugins::read_config);
        let (plugins, plugin_skills) = plugins::list(places, config.as_ref().ok());
        skills.extend(plugin_skills);
        Listing {
            skills,
            plugins,
            config_errors: manifest.err().into_iter().chain(config.err()).collect(),
        }
    }

    fn check(&self, kind: Kind, text: &str) -> Result<(), SyntaxError> {
        let read = match kind {
            Kind::Skills => parse_json(text, &RELAXED),
            Kind::Plugins => plugins::read_config(text),
        };
        read.map(|_| ())
    }

    fn switch_skills(
        &self,
        places: &Places,
        text: &str,
        wanted: &[(&Skill, bool)],
    ) -> Result<String, Refusal> {
        let file = places.display(&self.settings_file(places, Kind::Skills));
        let mut text = text.to_string();
        for (skill, on) in wanted {
            text = switched(&text, skill, *on, &file)
                .map_err(|error| Refusal::about(&skill.name, error))?;
        }
        Ok(text)
    }

    fn switch_plugins(
        &self,
        places: &Places,
        text: &str,
        wanted: &[(&Plugin, bool)],
    ) -> Result<String, Refusal> {
        plugins::switched(places, text, wanted)
    }
}

/// The manifest with one folder name added to `exclude`, or taken out of it.
fn switched(text: &str, skill: &Skill, on: bool, file: &str) -> Result<String, ChangeError> {
    let (root, manifest) = editable_json(text, &RELAXED)?;
    let exclude = manifest
        .array_value_or_create("exclude")
        .ok_or(ChangeError::UnexpectedShape)?;
    let is_this_skill = |entry: &CstNode| {
        entry
            .as_string_lit()
            .is_some_and(|name| name.decoded_value().is_ok_and(|name| name == skill.folder))
    };
    let entries: Vec<CstNode> = exclude
        .elements()
        .into_iter()
        .filter(is_this_skill)
        .collect();

    let mut new_text = text.to_string();
    if on != entries.is_empty() {
        if on {
            entries.into_iter().for_each(CstNode::remove);
        } else {
            exclude.append(json!(skill.folder.as_str()));
        }
        // Not if the user has a comment in there.
        let has_comment = exclude.children().iter().any(CstNode::is_comment);
        if exclude.elements().is_empty()
            && !has_comment
            && let Some(empty) = manifest.get("exclude")
        {
            empty.remove();
        }
        new_text = root.to_string();
    }

    // Read the result like Antigravity will.
    let result = parse_json(&new_text, &RELAXED).map_err(|_| ChangeError::UnexpectedShape)?;
    let names = excluded_names(&result);
    let hidden = |path: &PathBuf| {
        names
            .iter()
            .any(|name| matches(name, &skill.folder, path.as_path()))
    };
    match (on, skill.paths.iter().all(hidden)) {
        // A path pattern the user wrote still hides it.
        (true, true) => Err(ChangeError::OtherRule {
            file: file.into(),
            rule: None,
        }),
        (false, false) => Err(ChangeError::UnexpectedShape),
        _ => Ok(new_text),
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

/// The top-level `exclude` list of skills.json or plugins.json.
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
