//! The plugins of Antigravity: https://antigravity.google/docs/plugins
//! Where it saves which ones are on: https://antigravity.google/docs/sidecars

use std::path::{Path, PathBuf};

use jsonc_parser::json;
use serde_json::Value;

use super::{excluded_names, matches};
use crate::adapters::plugin_files::{PluginFiles, folders, markdown_in, one_or_more};
use crate::adapters::read_skill;
use crate::config_file::{self, RELAXED, STRICT, SyntaxError, editable_json, parse_json};
use crate::model::{
    ChangeError, Plugin, PluginParts, ReadOnly, Refusal, Skill, SkillState, Source,
};
use crate::paths::Places;
use crate::skill_file;

/// To only show the plugins and never switch one, make this `Some(ReadOnly::ShownOnly)`.
const READ_ONLY: Option<ReadOnly> = None;

/// The user's plugins, and the skills in them. `config` is `None` if it cannot be read.
pub fn list(places: &Places, config: Option<&Value>) -> (Vec<Plugin>, Vec<Skill>) {
    let mut plugins = Vec::new();
    let mut skills = Vec::new();
    for found in installed(places) {
        let state = match config {
            None => SkillState::Unknown,
            Some(config) if found.is_on(config) => SkillState::On,
            Some(_) => SkillState::Off,
        };
        let waits = config.is_some_and(|config| found.waits_for_the_user(config));
        let waits = waits && state == SkillState::Off;
        for (folder, path) in found.skills() {
            let id = format!("antigravity/plugin/{}/{folder}", found.folder);
            let mut skill = read_skill(places, id, &folder, &path);
            skill.source = Source::Plugin;
            skill.plugin = Some(found.folder.clone());
            skill.state = state;
            skill.read_only = Some(ReadOnly::Plugin);
            skills.push(skill);
        }
        plugins.push(Plugin {
            id: format!("antigravity/plugins/{}", found.folder),
            name: found.folder.clone(),
            description: found.manifest["description"].as_str().map(str::to_string),
            state,
            read_only: READ_ONLY.or(waits.then_some(ReadOnly::NeedsSetup)),
            pinned: false,
            parts: found.parts(),
            // Antigravity plugins cannot need each other.
            missing: Vec::new(),
            needed_by: Vec::new(),
            location: places.display(&found.files.root),
            key: found.folder,
        });
    }
    (plugins, skills)
}

/// `config.json`. Antigravity ignores all of it if anything in it is not as it expects,
/// and then the plugins that were off are on again.
pub fn read_config(text: &str) -> Result<Value, SyntaxError> {
    let config = parse_json(text, &STRICT)?;
    let wrong = |what: &str| {
        Err(SyntaxError {
            message: format!("expected {what}"),
            offset: None,
        })
    };
    if let Some(offset) = config_file::repeated_key(text) {
        return Err(SyntaxError {
            message: "the same key is there twice".to_string(),
            offset: Some(offset),
        });
    }
    let entries = match &config["plugins"] {
        _ if !config.is_object() => return wrong("an object"),
        Value::Null => return Ok(config),
        Value::Object(entries) => entries.values(),
        _ => return wrong("an object in \"plugins\""),
    };
    for entry in entries {
        match &entry["enabled"] {
            _ if !entry.is_object() => return wrong("only objects in \"plugins\""),
            Value::Null | Value::Bool(_) => {}
            _ => return wrong("true or false for \"enabled\""),
        }
    }
    Ok(config)
}

/// The config with the `enabled` of these plugins changed.
pub fn switched(
    places: &Places,
    text: &str,
    wanted: &[(&Plugin, bool)],
) -> Result<String, Refusal> {
    let read = |text: &str| read_config(text).map_err(|_| ChangeError::UnexpectedShape);
    let (root, settings) = editable_json(text, &STRICT)?;
    let before = read(text)?;
    let installed = installed(places);

    let mut expected = before.clone();
    let mut new_text = text.to_string();
    for (plugin, on) in wanted {
        let about = |error| Refusal {
            item: Some(plugin.name.clone()),
            error,
        };
        let found = installed.iter().find(|found| found.folder == plugin.key);
        let found = found.ok_or_else(|| about(ChangeError::NotFound))?;
        if found.is_on(&before) == *on {
            continue;
        }
        if *on && found.waits_for_the_user(&before) {
            return Err(about(ChangeError::ReadOnly));
        }
        let entries = settings.object_value_or_create("plugins");
        let entry = entries.and_then(|entries| entries.object_value_or_create(&plugin.key));
        let entry = entry.ok_or_else(|| about(ChangeError::UnexpectedShape))?;
        match entry.get("enabled") {
            Some(enabled) => enabled.set_value(json!(*on)),
            None => {
                entry.append("enabled", json!(*on));
            }
        }
        new_text = root.to_string();
        expected["plugins"][&plugin.key]["enabled"] = Value::from(*on);
        if found.is_on(&expected) != *on {
            let file = places.display(&rules_file(places));
            return Err(about(ChangeError::OtherRule { file }));
        }
    }
    // The app keeps other settings in this file. None of them may be different.
    if read(&new_text)? != expected {
        return Err(ChangeError::UnexpectedShape.into());
    }
    Ok(new_text)
}

struct Installed {
    /// The key in `plugins`. The plugin can call itself something else.
    folder: String,
    files: PluginFiles,
    /// What the plugin says about itself.
    manifest: Value,
    /// Left out by a rule in plugins.json.
    excluded: bool,
}

/// Plugins in its `exclude` list are off, whatever config.json says.
fn rules_file(places: &Places) -> PathBuf {
    places.gemini.join("config").join("plugins.json")
}

/// `~/.gemini/config/plugins/<folder>/`
fn installed(places: &Places) -> Vec<Installed> {
    let rules = config_file::read(places, &rules_file(places), |text| {
        parse_json(text, &RELAXED)
    });
    let excluded = excluded_names(&rules.unwrap_or_default());
    let is_excluded =
        |folder: &str, path: &Path| excluded.iter().any(|name| matches(name, folder, path));

    let installed = folders(&places.gemini.join("config").join("plugins")).into_iter();
    installed
        .filter_map(|(folder, path)| {
            let excluded = is_excluded(&folder, &path);
            Installed::new(folder, path, excluded)
        })
        .collect()
}

impl Installed {
    /// `None` if there is no manifest that Antigravity accepts. It does not load such a
    /// plugin.
    fn new(folder: String, path: PathBuf, excluded: bool) -> Option<Self> {
        let files = PluginFiles::in_folder(path);
        let manifest = [
            ".antigravity-plugin/plugin.json",
            "plugin.json",
            ".gemini-plugin/plugin.json",
        ];
        let mut manifest = manifest.into_iter();
        let manifest = manifest.find(|file| files.root.join(file).is_file())?;
        let manifest = files.json(manifest, &RELAXED);
        manifest.is_object().then_some(Installed {
            folder,
            files,
            manifest,
            excluded,
        })
    }

    fn is_on(&self, config: &Value) -> bool {
        let enabled = config["plugins"][&self.folder]["enabled"].as_bool();
        let usually_on = || self.manifest["disabled"] != true && self.variables().is_empty();
        !self.excluded && enabled.unwrap_or_else(usually_on)
    }

    /// Antigravity does not switch these on before the user has filled something in, or has
    /// agreed to what they ask for. Our change to the file would skip that.
    fn waits_for_the_user(&self, config: &Value) -> bool {
        let entry = &config["plugins"][&self.folder];
        let is_empty = |(server, variable): &(String, String)| {
            let value = entry["mcp"][server]["variables"][variable].as_str();
            value.unwrap_or_default().is_empty()
        };
        entry["disabledForReview"] == true
            || self.variables().iter().any(is_empty)
            || self.sidecars().iter().any(|name| {
                let file = format!("sidecars/{name}/sidecar.json");
                let sidecar = self.files.json(&file, &RELAXED);
                !sidecar["agent_permissions"].is_null() || !sidecar["arguments"].is_null()
            })
    }

    /// What the user has to fill in, such as a key: the server and the name.
    fn variables(&self) -> Vec<(String, String)> {
        let mut variables = Vec::new();
        for (server, details) in self.servers() {
            for variable in one_or_more(&details["variables"]) {
                let name = variable["name"].as_str().unwrap_or_default();
                variables.push((server.clone(), name.to_string()));
            }
        }
        variables
    }

    fn servers(&self) -> Vec<(String, Value)> {
        let file = if self.is_agent_plugin() {
            "mcp.json"
        } else {
            "mcp_config.json"
        };
        let servers = self.files.json(file, &RELAXED);
        let servers = servers["mcpServers"].as_object().cloned();
        servers.into_iter().flatten().collect()
    }

    /// In the format of agent-plugins.org, which has other rules for where things are.
    fn is_agent_plugin(&self) -> bool {
        let schema = self.manifest["$schema"].as_str().unwrap_or_default();
        schema.starts_with("https://agent-plugins.org/schemas/")
    }

    /// Programs that run in the background as long as the plugin is on.
    fn sidecars(&self) -> Vec<String> {
        self.folders_with("sidecars", "sidecar.json")
    }

    fn folders_with(&self, folder: &str, file: &str) -> Vec<String> {
        let found = folders(&self.files.root.join(folder)).into_iter();
        found
            .filter(|(_, path)| self.files.allows(&path.join(file)))
            .map(|(name, _)| name)
            .collect()
    }

    fn parts(&self) -> PluginParts {
        let mut agents = markdown_in(&self.files.root.join("agents"));
        agents.extend(self.folders_with("agents", "agent.md"));
        let hooks = self.files.json("hooks.json", &RELAXED);
        PluginParts {
            agents,
            // Here every hook has a name.
            hooks: hooks
                .as_object()
                .into_iter()
                .flatten()
                .map(|(name, _)| name.clone())
                .collect(),
            mcp_servers: self.servers().into_iter().map(|(name, _)| name).collect(),
            rules: markdown_in(&self.files.root.join("rules")),
            sidecars: self.sidecars(),
            ..PluginParts::default()
        }
    }

    fn skills(&self) -> Vec<(String, PathBuf)> {
        let mut places = vec![self.files.root.join("skills")];
        if !self.is_agent_plugin() {
            places.extend(self.files.paths(&self.manifest["skills"]));
        }
        let mut skills: Vec<(String, PathBuf)> = Vec::new();
        for place in places {
            for (folder, path) in skill_file::folders_in(&place) {
                let known = skills.iter().any(|(known, _)| *known == folder);
                if !known && self.files.allows(&path) {
                    skills.push((folder, path));
                }
            }
        }
        skills
    }
}
