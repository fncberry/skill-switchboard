//! Claude Code: https://code.claude.com/docs/en/skills

use std::fs;
use std::path::{Path, PathBuf};

use jsonc_parser::json;
use serde_json::Value;

use super::{Listing, ToolAdapter, read_skill};
use crate::config_file::{self, STRICT, SyntaxError, editable_json, parse_json};
use crate::memory;
use crate::model::{ChangeError, ConfigError, ReadOnly, Skill, SkillState, Source, ToolId};
use crate::paths::Places;
use crate::safe_write::edit_settings;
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

    fn settings_file(&self, places: &Places) -> PathBuf {
        places.claude.join("settings.json")
    }

    fn list(&self, places: &Places) -> Listing {
        let settings = read_json(places, &self.settings_file(places));
        let known = settings.as_ref().ok();

        let mut skills = personal_skills(places, known);
        skills.extend(account_skills(places, known));
        skills.extend(plugin_skills(places, known));
        Listing {
            skills,
            config_error: settings.err(),
        }
    }

    fn check(&self, text: &str) -> Result<(), SyntaxError> {
        parse_json(text, &STRICT).map(|_| ())
    }

    fn switch(&self, places: &Places, skill: &Skill, on: bool) -> Result<(), ChangeError> {
        let file = self.settings_file(places);
        edit_settings(places, &file, |text| {
            switched(places, &file, text, &skill.folder, on)
        })
    }
}

/// The settings with one entry of `skillOverrides` changed.
fn switched(
    places: &Places,
    file: &Path,
    text: &str,
    folder: &str,
    on: bool,
) -> Result<String, ChangeError> {
    let (root, settings) = editable_json(places, file, text, &STRICT)?;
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

    let new_value = if on {
        memory::value_before_off(places, file, folder)
    } else {
        // Saved before the file changes, so the old value cannot get lost.
        memory::remember_before_off(places, file, folder, value.as_deref())?;
        Some("off".to_string())
    };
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

fn plugin_skills(places: &Places, settings: Option<&Value>) -> Vec<Skill> {
    let mut skills = Vec::new();
    let mut plugins = marketplace_plugins(places);
    plugins.extend(synced_plugins(places));
    for plugin in &plugins {
        // Two marketplaces can have a plugin of the same name.
        let same_name = plugins.iter().filter(|other| other.name == plugin.name);
        let name = if same_name.count() > 1 {
            &plugin.key
        } else {
            &plugin.name
        };
        let sync_is_off = settings.is_some_and(|all| all["syncClaudeAiPlugins"] == false);
        let state = match settings.map(|settings| &settings["enabledPlugins"][&plugin.key]) {
            None => SkillState::Unknown,
            Some(_) if plugin.synced && sync_is_off => SkillState::Off,
            Some(Value::Bool(true)) => SkillState::On,
            Some(Value::Bool(false)) => SkillState::Off,
            // A marketplace plugin without an entry is off, a synced one is on.
            Some(_) if plugin.synced => SkillState::On,
            Some(_) => SkillState::Off,
        };
        for (folder, path) in skills_of_plugin(&plugin.root) {
            let id = format!("claude-code/plugin/{}/{folder}", plugin.key);
            let mut skill = read_skill(places, id, &folder, &path);
            skill.source = Source::Plugin;
            skill.plugin = Some(name.clone());
            skill.state = state;
            skill.read_only = Some(ReadOnly::Plugin);
            skills.push(skill);
        }
    }
    skills
}

struct Plugin {
    /// The key in `enabledPlugins`, such as `tools@my-market`.
    key: String,
    name: String,
    root: PathBuf,
    /// Downloaded from the user's claude.ai account.
    synced: bool,
}

/// Plugins recorded in `installed_plugins.json` for the user, not for a project.
fn marketplace_plugins(places: &Places) -> Vec<Plugin> {
    let file = places.claude.join("plugins").join("installed_plugins.json");
    // This is Claude Code's own record, not a settings file. If it cannot be
    // read we list no plugins instead of failing the whole tab.
    let record = read_json(places, &file).unwrap_or_default();
    let Some(plugins) = record["plugins"].as_object() else {
        return Vec::new();
    };
    plugins
        .iter()
        .filter_map(|(key, installs)| {
            let install = installs
                .as_array()?
                .iter()
                .find(|install| install["scope"] == "user")?;
            Some(Plugin {
                key: key.clone(),
                name: key.split('@').next().unwrap_or(key).to_string(),
                root: PathBuf::from(install["installPath"].as_str()?),
                synced: false,
            })
        })
        .collect()
}

/// `plugins/synced/<account>/<plugin>/`
fn synced_plugins(places: &Places) -> Vec<Plugin> {
    let mut plugins: Vec<Plugin> = Vec::new();
    for (_, account) in folders(&places.claude.join("plugins").join(SYNCED)) {
        for (name, root) in folders(&account) {
            let key = format!("{name}@{SYNCED}");
            if plugins.iter().any(|plugin| plugin.key == key) {
                continue;
            }
            plugins.push(Plugin {
                key,
                name,
                root,
                synced: true,
            });
        }
    }
    plugins
}

/// Skills in `skills/`, in the folders the manifest adds, or at the plugin root.
fn skills_of_plugin(root: &Path) -> Vec<(String, PathBuf)> {
    let mut skills = skill_file::folders_in(&root.join("skills"));
    for folder in manifest_skill_folders(root) {
        let found = if folder.join(skill_file::FILE_NAME).is_file() {
            vec![(name_of(&folder), folder)]
        } else {
            skill_file::folders_in(&folder)
        };
        for (name, path) in found {
            if !skills.iter().any(|(known, _)| *known == name) {
                skills.push((name, path));
            }
        }
    }
    if skills.is_empty() && root.join(skill_file::FILE_NAME).is_file() {
        skills.push((name_of(root), root.to_path_buf()));
    }
    skills
}

/// The `skills` key of plugin.json is one path or a list of paths.
fn manifest_skill_folders(root: &Path) -> Vec<PathBuf> {
    let text = fs::read_to_string(root.join(".claude-plugin").join("plugin.json"));
    let manifest: Value = text
        .ok()
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_default();
    let paths = match &manifest["skills"] {
        Value::Array(paths) => paths.iter().filter_map(Value::as_str).collect(),
        Value::String(path) => vec![path.as_str()],
        _ => Vec::new(),
    };
    let Ok(real_root) = root.canonicalize() else {
        return Vec::new();
    };
    paths
        .into_iter()
        .map(|path| root.join(path.trim_start_matches("./")))
        // A manifest must not send us outside its own plugin.
        .filter(|path| {
            path.canonicalize()
                .is_ok_and(|real| real.starts_with(&real_root))
        })
        .collect()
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

fn name_of(folder: &Path) -> String {
    folder
        .file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .unwrap_or_default()
}
