//! Claude Code: https://code.claude.com/docs/en/skills

mod plugins;

use std::fs;
use std::path::{Path, PathBuf};

use jsonc_parser::json;
use serde_json::Value;

use super::{Change, Item, Kind, Listing, ToolAdapter, read_skill};
use crate::config_file::{self, STRICT, SyntaxError, editable_json, parse_json};
use crate::memory;
use crate::model::{
    ChangeError, ConfigError, Plugin, ReadOnly, Refusal, Skill, SkillState, Source, ToolId,
};
use crate::paths::Places;
use crate::skill_file;

/// Reserved by Claude Code for skills and plugins downloaded from claude.ai.
const SYNCED: &str = "synced";

pub struct ClaudeCode;

impl ToolAdapter for ClaudeCode {
    fn id(&self) -> ToolId {
        ToolId::ClaudeCode
    }

    fn detect(&self, places: &Places) -> bool {
        places.claude.is_dir()
    }

    fn folder_contents(&self) -> &'static [&'static str] {
        &["settings.json", "plugins"]
    }

    fn settings_file(&self, places: &Places, _: Kind) -> PathBuf {
        settings_file(places)
    }

    fn list(&self, places: &Places) -> Listing {
        let settings = read_json(places, &settings_file(places));
        let known = settings.as_ref().ok();

        let mut skills = personal_skills(places, known);
        skills.extend(account_skills(places, known));
        let (plugins, plugin_skills) = plugins::list(places, known);
        skills.extend(plugin_skills);
        Listing {
            skills,
            plugins,
            config_errors: settings.err().into_iter().collect(),
        }
    }

    fn check(&self, _: Kind, text: &str) -> Result<(), SyntaxError> {
        parse_json(text, &STRICT).map(|_| ())
    }

    fn switch_skill(
        &self,
        places: &Places,
        text: &str,
        skill: &Skill,
        on: bool,
    ) -> Result<String, ChangeError> {
        let new_value = if on {
            memory::value_before_off(places, &settings_file(places), &skill.folder)
        } else {
            Some("off".to_string())
        };
        switched(text, &skill.folder, on, new_value)
    }

    fn switch_plugins(
        &self,
        places: &Places,
        text: &str,
        wanted: &[(&Plugin, bool)],
    ) -> Result<String, Refusal> {
        plugins::switched(places, text, wanted)
    }

    /// Remembers the values that "off" replaces. Before the file changes, so that they
    /// cannot get lost.
    fn before_change(
        &self,
        places: &Places,
        text: &str,
        changes: &[Change],
    ) -> Result<(), ChangeError> {
        let settings = parse_json(text, &STRICT).unwrap_or_default();
        let mut values = Vec::new();
        for change in changes {
            if let (Item::Skill(skill), false) = (change.item, change.on) {
                let value = settings["skillOverrides"][&skill.folder].as_str();
                values.push((skill.folder.as_str(), value));
            }
        }
        values.retain(|(_, value)| *value != Some("off"));
        memory::remember_before_off(places, &settings_file(places), &values)
    }
}

fn settings_file(places: &Places) -> PathBuf {
    places.claude.join("settings.json")
}

/// The settings with one entry of `skillOverrides` changed to this value, or without it.
fn switched(
    text: &str,
    folder: &str,
    on: bool,
    new_value: Option<String>,
) -> Result<String, ChangeError> {
    let (root, settings) = editable_json(text, &STRICT)?;
    let overrides = settings
        .object_value_or_create("skillOverrides")
        .ok_or(ChangeError::UnexpectedShape)?;
    let entry = overrides.get(folder);
    let value = match &entry {
        None => None,
        Some(entry) => Some(
            entry
                .value()
                .and_then(|value| value.as_string_lit()?.decoded_value().ok())
                .ok_or(ChangeError::UnexpectedShape)?,
        ),
    };
    if on != (value.as_deref() == Some("off")) {
        return Ok(text.to_string());
    }

    match (entry, new_value) {
        (Some(entry), Some(value)) => entry.set_value(json!(value)),
        (Some(entry), None) => entry.remove(),
        (None, Some(value)) => {
            overrides.append(folder, json!(value));
        }
        (None, None) => {}
    }
    if overrides.properties().is_empty()
        && let Some(empty) = settings.get("skillOverrides")
    {
        empty.remove();
    }

    // Read the result like Claude Code will. A key that is there twice, for
    // example, would make our change have no effect.
    let new_text = root.to_string();
    let result = parse_json(&new_text, &STRICT).ok();
    let is_on = override_state(result.as_ref(), folder) != SkillState::Off;
    if result.is_none() || is_on != on {
        return Err(ChangeError::UnexpectedShape);
    }
    Ok(new_text)
}

fn read_json(places: &Places, path: &Path) -> Result<Value, ConfigError> {
    config_file::read(places, path, |text| parse_json(text, &STRICT))
}

fn personal_skills(places: &Places, settings: Option<&Value>) -> Vec<Skill> {
    skill_file::folders_in(&places.claude.join("skills"))
        .into_iter()
        .filter(|(folder, _)| !folder.eq_ignore_ascii_case(SYNCED))
        .map(|(folder, path)| {
            let id = format!("claude-code/personal/{folder}");
            let mut skill = read_skill(places, id, &folder, &path);
            skill.state = override_state(settings, &folder);
            skill
        })
        .collect()
}

/// `skillOverrides` is keyed by folder name. The `name` in SKILL.md is ignored.
fn override_state(settings: Option<&Value>, folder: &str) -> SkillState {
    let Some(settings) = settings else {
        return SkillState::Unknown;
    };
    match settings["skillOverrides"][folder].as_str() {
        Some("off") => SkillState::Off,
        Some("name-only" | "user-invocable-only") => SkillState::Partial,
        _ => SkillState::On,
    }
}

/// `skills/synced/<account>/<skill>/SKILL.md`
fn account_skills(places: &Places, settings: Option<&Value>) -> Vec<Skill> {
    let mut skills: Vec<Skill> = Vec::new();
    for (_, account) in folders(&places.claude.join("skills").join(SYNCED)) {
        let from_anthropic = made_by_anthropic(&account);
        for (folder, path) in skill_file::folders_in(&account) {
            // Someone who switched accounts has the same skill more than once.
            if skills.iter().any(|skill| skill.folder == folder) {
                continue;
            }
            let id = format!("claude-code/account/{folder}");
            let mut skill = read_skill(places, id, &folder, &path);
            skill.source = if from_anthropic.contains(&folder) {
                Source::Anthropic
            } else {
                Source::Account
            };
            skill.state = account_state(settings, &folder);
            skill.read_only = Some(ReadOnly::Account);
            skills.push(skill);
        }
    }
    skills
}

/// The folders that the list next to them says are Anthropic's own skills. The
/// docs do not describe this list, so without it, or when it looks different, we
/// claim nothing.
fn made_by_anthropic(account: &Path) -> Vec<String> {
    let list: Value = fs::read(account.join("manifest.json"))
        .ok()
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        .unwrap_or_default();
    let text = |entry: &Value, key: &str| entry[key].as_str().unwrap_or_default().to_string();
    list["skills"]
        .as_array()
        .into_iter()
        .flatten()
        // "anthropic" and "anthropic-example" have been seen.
        .filter(|entry| {
            let source = text(entry, "source");
            source == "anthropic" || source.starts_with("anthropic-")
        })
        .map(|entry| text(entry, "skillId"))
        .collect()
}

fn account_state(settings: Option<&Value>, folder: &str) -> SkillState {
    let Some(settings) = settings else {
        return SkillState::Unknown;
    };
    // Claude Code stops syncing and clears out what it already downloaded.
    if settings["syncClaudeAiSkills"] == false {
        return SkillState::Off;
    }
    // The docs do not say whether an override reaches these skills, so when
    // there is one we do not guess.
    let overrides = &settings["skillOverrides"];
    let full_name = format!("anthropic-skills:{folder}");
    if overrides.get(folder).or(overrides.get(full_name)).is_some() {
        return SkillState::Unknown;
    }
    SkillState::On
}

/// Every visible folder directly inside `root`.
fn folders(root: &Path) -> Vec<(String, PathBuf)> {
    let Ok(entries) = fs::read_dir(root) else {
        return Vec::new();
    };
    let mut folders: Vec<_> = entries
        .flatten()
        .map(|entry| {
            (
                entry.file_name().to_string_lossy().into_owned(),
                entry.path(),
            )
        })
        .filter(|(name, path)| !name.starts_with('.') && path.is_dir())
        .collect();
    folders.sort();
    folders
}
