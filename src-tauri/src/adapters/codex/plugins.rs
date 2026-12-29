//! The plugins of Codex: https://learn.chatgpt.com/docs/build-plugins

use std::cmp::Ordering;
use std::fs;
use std::ops::Range;
use std::path::{Path, PathBuf};

use semver::Version;
use serde_json::Value;
use toml_edit::{Document, Item};

use super::{Rule, expect, find_skills, is_enabled, parse_again, with_slashes};
use crate::adapters::plugin_files::{PluginFiles, each_hook, folders, name_of, one_or_more};
use crate::adapters::read_skill;
use crate::config_file::{STRICT, SyntaxError};
use crate::model::{
    ChangeError, Plugin, PluginParts, ReadOnly, Refusal, Skill, SkillState, Source,
};
use crate::paths::Places;
use crate::skill_file::{self, FILE_NAME};

/// Plugins with this file were installed for the user's ChatGPT account.
const ACCOUNT_FILE: &str = ".codex-remote-plugin-install.json";

/// The user's plugins, and the skills in them. `config` and `rules` are `None` if the
/// settings cannot be read.
pub fn list(
    places: &Places,
    config: Option<&Document<String>>,
    rules: Option<&[Rule]>,
) -> (Vec<Plugin>, Vec<Skill>) {
    let installed = installed(places, config);
    let mut plugins = Vec::new();
    let mut skills = Vec::new();
    for found in &installed {
        let state = match config {
            Some(config) if !is_on(config, &found.key) => SkillState::Off,
            // The account can have switched it off, which no file says.
            Some(_) if !found.from_account => SkillState::On,
            _ => SkillState::Unknown,
        };
        let plugin = Plugin {
            id: format!("codex/plugins/{}", found.key),
            name: found.name(&installed),
            description: found.description(),
            state,
            read_only: found.from_account.then_some(ReadOnly::Account),
            pinned: false,
            parts: found.parts(),
            // Codex plugins cannot need each other.
            missing: Vec::new(),
            needed_by: Vec::new(),
            location: places.display(&found.files.root),
            key: found.key.clone(),
        };
        for path in found.skills() {
            let inside = path.strip_prefix(&found.files.root).unwrap_or(&path);
            let id = format!("codex/plugin/{}/{}", found.key, with_slashes(inside));
            let mut skill = read_skill(places, id, &name_of(&path), &path);
            skill.source = Source::Plugin;
            skill.plugin = Some(plugin.name.clone());
            // Codex puts the name that the plugin gives itself in front.
            let full_name = format!("{}:{}", found.own_name(), skill.name);
            let left_out = |rules| !is_enabled(rules, &path.join(FILE_NAME), &full_name);
            skill.state = if skill.problem.is_some() {
                SkillState::NotLoaded
            } else if rules.is_some_and(left_out) {
                SkillState::Off
            } else {
                state
            };
            skill.read_only = Some(ReadOnly::Plugin);
            skills.push(skill);
        }
        plugins.push(plugin);
    }
    (plugins, skills)
}

/// With one value of the wrong kind in here, Codex does not start at all.
pub fn check(config: &Document<String>) -> Result<(), SyntaxError> {
    let feature = config.get("features").and_then(|all| all.get("plugins"));
    expect(feature, Item::is_bool, "true or false in `features`")?;
    let plugins = config.get("plugins");
    expect(plugins, Item::is_table_like, "tables in `plugins`")?;
    let entries = plugins.and_then(Item::as_table_like);
    for (_, entry) in entries.into_iter().flat_map(|entries| entries.iter()) {
        expect(Some(entry), Item::is_table_like, "a table in `plugins`")?;
        let enabled = entry.get("enabled");
        expect(enabled, Item::is_bool, "true or false in `plugins`")?;
    }
    Ok(())
}

/// The config with the `enabled` of these plugins changed.
pub fn switched(text: &str, wanted: &[(&Plugin, bool)], file: &str) -> Result<String, Refusal> {
    let mut text = text.to_string();
    for (plugin, on) in wanted {
        let switched = with_value(&text, &plugin.key, *on, file);
        text = switched.map_err(|error| Refusal {
            item: Some(plugin.name.clone()),
            error,
        })?;
    }
    Ok(text)
}

/// Cuts and pastes text, like for the skills, so that all the rest stays the same.
fn with_value(text: &str, key: &str, on: bool, file: &str) -> Result<String, ChangeError> {
    let config = parse_again(text)?;
    if is_on(&config, key) == on {
        return Ok(text.to_string());
    }
    let entry = config.get("plugins").and_then(|plugins| plugins.get(key));
    // Without an entry it is not installed any more.
    let entry = entry.ok_or(ChangeError::NotFound)?;
    let (place, value) = value_in(text, entry, on).ok_or(ChangeError::UnexpectedShape)?;
    let mut new_text = text.to_string();
    new_text.replace_range(place, &value);

    if is_on(&parse_again(&new_text)?, key) != on {
        return Err(ChangeError::OtherRule {
            file: file.to_string(),
            rule: Some("[features] plugins = false".to_string()),
        });
    }
    Ok(new_text)
}

/// Which part of the text to replace, and with what. `None` for shapes that Codex itself
/// does not write.
fn value_in(text: &str, entry: &Item, on: bool) -> Option<(Range<usize>, String)> {
    if let Some(enabled) = entry.get("enabled") {
        return Some((enabled.span()?, on.to_string()));
    }
    let start = entry.span()?.start;
    if let Some(table) = entry.as_inline_table() {
        let comma = if table.is_empty() { " " } else { "," };
        let at = start + 1;
        return Some((at..at, format!(" enabled = {on}{comma}")));
    }
    // The line below `[plugins."name@market"]`.
    if !text[start..].starts_with('[') {
        return None;
    }
    let eol = if text.contains("\r\n") { "\r\n" } else { "\n" };
    Some(match text[start..].find('\n') {
        Some(newline) => {
            let at = start + newline + 1;
            (at..at, format!("enabled = {on}{eol}"))
        }
        None => (text.len()..text.len(), format!("{eol}enabled = {on}{eol}")),
    })
}

/// The value of the plugin, or else `plugins._default`, or else on.
fn is_on(config: &Document<String>, key: &str) -> bool {
    let plugins = config.get("plugins");
    let enabled = |key| plugins?.get(key)?.get("enabled")?.as_bool();
    let feature = config.get("features").and_then(|all| all.get("plugins"));
    let all_off = feature.and_then(Item::as_bool) == Some(false);
    !all_off && enabled(key).or(enabled("_default")).unwrap_or(true)
}

struct Installed {
    /// What the config calls it, such as `tools@my-market`.
    key: String,
    files: PluginFiles,
    /// What the plugin says about itself.
    manifest: Value,
    /// In the format of agent-plugins.org, which has other rules for where things are.
    agent_plugin: bool,
    from_account: bool,
}

/// `plugins/cache/<market>/<plugin>/<version>/`. A plugin without an entry in the config
/// is left over there, unless it came from the account.
fn installed(places: &Places, config: Option<&Document<String>>) -> Vec<Installed> {
    let has_entry = |key: &str| {
        config.is_none_or(|config| {
            let plugins = config.get("plugins");
            plugins.is_some_and(|plugins| plugins.get(key).is_some())
        })
    };
    let mut installed = Vec::new();
    for (market, folder) in folders(&places.codex.join("plugins").join("cache")) {
        for (name, folder) in folders(&folder) {
            let key = format!("{name}@{market}");
            let from_account = folder.join(ACCOUNT_FILE).is_file();
            if !from_account && !has_entry(&key) {
                continue;
            }
            let version = newest_version(&folder);
            installed.extend(version.and_then(|root| Installed::new(key, root, from_account)));
        }
    }
    installed
}

/// The version that Codex uses if there are several: `local`, or else the highest.
fn newest_version(plugin: &Path) -> Option<PathBuf> {
    // Codex passes over all others, such as "1.0.0 - Copy".
    let allowed = |letter: char| letter.is_ascii_alphanumeric() || "-_.+".contains(letter);
    let entries = fs::read_dir(plugin).ok()?.flatten();
    entries
        // And over links.
        .filter(|entry| entry.file_type().is_ok_and(|kind| kind.is_dir()))
        .map(|entry| entry.path())
        .filter(|path| name_of(path).chars().all(allowed))
        .max_by(|one, other| {
            let (one, other) = (name_of(one), name_of(other));
            let is_local = (one == "local").cmp(&(other == "local"));
            is_local.then_with(|| compare_versions(&one, &other))
        })
}

fn compare_versions(one: &str, other: &str) -> Ordering {
    match (Version::parse(one), Version::parse(other)) {
        (Ok(one), Ok(other)) => one.cmp(&other),
        _ => one.cmp(other),
    }
}

impl Installed {
    /// `None` if there is no manifest that Codex accepts. It does not load such a plugin.
    fn new(key: String, root: PathBuf, from_account: bool) -> Option<Self> {
        let files = PluginFiles::in_folder(root);
        let agent_plugin = files.json("plugin.json", &STRICT);
        let schema = agent_plugin["$schema"].as_str().unwrap_or_default();
        let is_agent_plugin = schema.starts_with("https://agent-plugins.org/schemas/");
        let manifest = if is_agent_plugin {
            agent_plugin
        } else {
            let folders = [".codex-plugin", ".claude-plugin", ".cursor-plugin"];
            let mut manifests = folders
                .map(|folder| format!("{folder}/plugin.json"))
                .into_iter();
            files.json(
                &manifests.find(|file| files.root.join(file).is_file())?,
                &STRICT,
            )
        };
        manifest.is_object().then_some(Installed {
            key,
            files,
            manifest,
            agent_plugin: is_agent_plugin,
            from_account,
        })
    }

    /// Without the marketplace, unless two marketplaces have a plugin of that name.
    fn name(&self, installed: &[Installed]) -> String {
        let short = self.short_name();
        let same_name = installed.iter().filter(|other| other.short_name() == short);
        let name = if same_name.count() == 1 {
            short
        } else {
            &self.key
        };
        name.to_string()
    }

    fn short_name(&self) -> &str {
        self.key.split('@').next().unwrap_or(&self.key)
    }

    fn own_name(&self) -> &str {
        let name = self.manifest["name"].as_str().unwrap_or_default();
        if name.is_empty() {
            self.short_name()
        } else {
            name
        }
    }

    fn description(&self) -> Option<String> {
        let text = &self.manifest["description"];
        let text = text
            .as_str()
            .or(self.manifest["interface"]["shortDescription"].as_str());
        text.map(str::to_string)
    }

    fn parts(&self) -> PluginParts {
        let names = |found: Vec<(String, Value)>| found.into_iter().map(|(name, _)| name);
        if self.agent_plugin {
            let extension = &self.manifest["extensions"]["com.openai"];
            let servers = Value::from("mcp.json");
            return PluginParts {
                hooks: each_hook(self.files.declared("hooks", &accepted(extension, "hooks"))),
                mcp_servers: names(self.files.declared("mcpServers", &[&servers])).collect(),
                ..PluginParts::default()
            };
        }
        // What the manifest says replaces the usual file.
        let declared = |key: &str, usual_file: &str| {
            let usual = Value::from(usual_file);
            let mut own = accepted(&self.manifest, key);
            if own.is_empty() {
                own.push(&usual);
            }
            self.files.declared(key, &own)
        };
        PluginParts {
            hooks: each_hook(declared("hooks", "hooks/hooks.json")),
            mcp_servers: names(declared("mcpServers", ".mcp.json")).collect(),
            apps: names(declared("apps", ".app.json")).collect(),
            ..PluginParts::default()
        }
    }

    fn skills(&self) -> Vec<PathBuf> {
        let usual = self.files.root.join("skills");
        if self.agent_plugin {
            let found = skill_file::folders_in(&usual).into_iter();
            return found
                .map(|(_, path)| path)
                .filter(|path| self.files.allows(path))
                .collect();
        }
        let own = accepted(&self.manifest, "skills");
        let mut roots = if own.is_empty() {
            vec![usual]
        } else {
            let own = own.into_iter().flat_map(|path| self.files.paths(path));
            own.collect()
        };
        // Codex makes skills of the commands of a plugin when it installs it.
        roots.extend(self.files.inside(".codex-plugin/migrated-command-skills"));
        let mut skills = Vec::new();
        for root in roots {
            if !self.files.allows(&root) {
                continue;
            }
            if root.join(FILE_NAME).is_file() {
                skills.push(root.clone());
            }
            skills.extend(find_skills(&root, |folder| self.files.allows(folder)));
        }
        skills.sort();
        skills.dedup();
        skills
    }
}

/// What a manifest says under this key, without what Codex passes over: paths that do not
/// start with `./` or that lead out of the plugin, and values of another kind.
fn accepted<'a>(manifest: &'a Value, key: &str) -> Vec<&'a Value> {
    let value = &manifest[key];
    if value.is_array() && !["skills", "hooks"].contains(&key) {
        return Vec::new();
    }
    let is_accepted = |value: &&Value| match value {
        Value::Object(_) => ["hooks", "mcpServers"].contains(&key),
        Value::String(path) => path.strip_prefix("./").is_some_and(|path| {
            let mut folders = path.split(['/', '\\']);
            !path.is_empty() && folders.all(|folder| folder != "..")
        }),
        _ => false,
    };
    one_or_more(value).filter(is_accepted).collect()
}
