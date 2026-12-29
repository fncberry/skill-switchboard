//! The plugins of Claude Code: https://code.claude.com/docs/en/plugins/loading

use std::collections::BTreeSet;
use std::path::{Path, PathBuf};

use jsonc_parser::cst::CstObject;
use jsonc_parser::json;
use serde_json::Value;

use super::{SYNCED, read_json};
use crate::adapters::plugin_files::{
    PluginFiles, each_hook, folders, name_of, one_or_more, without_repeats,
};
use crate::adapters::read_skill;
use crate::config_file::{STRICT, editable_json, parse_json};
use crate::model::{
    ChangeError, Plugin, PluginParts, ReadOnly, Refusal, Skill, SkillState, Source,
};
use crate::paths::{Places, below};
use crate::skill_file;

/// The plugins of the user, and the skills in them.
pub fn list(places: &Places, settings: Option<&Value>) -> (Vec<Plugin>, Vec<Skill>) {
    let installed = Installed::all(places);
    let mut plugins = Vec::new();
    let mut skills = Vec::new();
    for found in &installed {
        let state = found.state(settings);
        let plugin = Plugin {
            id: format!("claude-code/plugins/{}", found.key),
            name: found.name(&installed),
            description: found.own["description"].as_str().map(str::to_string),
            state,
            read_only: found.synced.then_some(ReadOnly::Account),
            pinned: false,
            parts: found.parts(),
            missing: found.missing(&installed, settings),
            needed_by: found.needed_by(&installed, settings),
            location: places.display(&found.files.root),
            key: found.key.clone(),
        };
        for (folder, path) in found.skills() {
            let id = format!("claude-code/plugin/{}/{folder}", found.key);
            let mut skill = read_skill(places, id, &folder, &path);
            skill.source = Source::Plugin;
            skill.plugin = Some(plugin.name.clone());
            skill.state = if state == SkillState::On && !plugin.missing.is_empty() {
                SkillState::NotLoaded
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

/// The settings with the values of these plugins in `enabledPlugins` changed.
pub fn switched(
    places: &Places,
    text: &str,
    wanted: &[(&Plugin, bool)],
) -> Result<String, Refusal> {
    let read = |text: &str| parse_json(text, &STRICT).map_err(|_| ChangeError::UnexpectedShape);
    let (root, settings) = editable_json(text, &STRICT)?;
    let before = read(text)?;
    let installed = Installed::all(places);

    let mut changed = Vec::new();
    for (plugin, on) in wanted {
        let about = |error| Refusal {
            item: Some(plugin.name.clone()),
            error,
        };
        let found = installed.iter().find(|found| found.key == plugin.key);
        let found = found.ok_or_else(|| about(ChangeError::NotFound))?;
        // From the text as it is now, because Claude Code may have saved it meanwhile.
        if *on != (found.state(Some(&before)) == SkillState::On) {
            set_value(&settings, &plugin.key, *on).map_err(about)?;
            changed.push((plugin, found, *on));
        }
    }
    if changed.is_empty() {
        return Ok(text.to_string());
    }

    // Read the result like Claude Code will.
    let new_text = root.to_string();
    let after = read(&new_text)?;
    for (plugin, found, on) in changed {
        let missing = found.missing(&installed, Some(&after));
        let needed_by = found.needed_by(&installed, Some(&after));
        let error = if after["enabledPlugins"][&plugin.key] != on {
            // A key that is there twice, for example, makes our change have no effect.
            ChangeError::UnexpectedShape
        } else if on && !missing.is_empty() {
            // Claude Code would not load this plugin.
            ChangeError::NeedsPlugins { plugins: missing }
        } else if !on && !needed_by.is_empty() {
            // It would no longer load the others.
            ChangeError::NeededByPlugins { plugins: needed_by }
        } else {
            continue;
        };
        return Err(Refusal {
            item: Some(plugin.name.clone()),
            error,
        });
    }
    Ok(new_text)
}

fn set_value(settings: &CstObject, key: &str, on: bool) -> Result<(), ChangeError> {
    let values = settings.object_value_or_create("enabledPlugins");
    let values = values.ok_or(ChangeError::UnexpectedShape)?;
    match values.get(key) {
        Some(entry) => {
            let old = entry.value().and_then(|value| value.as_boolean_lit());
            old.ok_or(ChangeError::UnexpectedShape)?;
            entry.set_value(json!(on));
        }
        None => {
            values.append(key, json!(on));
        }
    }
    Ok(())
}

struct Installed {
    /// The key in `enabledPlugins`, such as `tools@my-market`.
    key: String,
    files: PluginFiles,
    /// Downloaded from the user's claude.ai account.
    synced: bool,
    /// What the plugin says about itself: plugin.json, or else its marketplace entry.
    own: Value,
    /// What the marketplace entry adds to plugin.json.
    added: Value,
    /// Keys of the plugins that this one does not load without.
    needs: Vec<String>,
}

/// Plugins recorded in `installed_plugins.json` for the user, not for a project.
fn marketplace_plugins(places: &Places) -> Vec<Installed> {
    let file = places.claude.join("plugins").join("installed_plugins.json");
    // This is Claude Code's own record, not a settings file. If it cannot be
    // read we list no plugins instead of failing the whole tab.
    let record = read_json(places, &file).unwrap_or_default();
    let Some(plugins) = record["plugins"].as_object() else {
        return Vec::new();
    };
    let markets = read_json(places, &file.with_file_name("known_marketplaces.json"));
    let markets = markets.unwrap_or_default();
    plugins
        .iter()
        .filter_map(|(key, installs)| {
            let install = installs
                .as_array()?
                .iter()
                .find(|install| install["scope"] == "user")?;
            let copy = PathBuf::from(install["installPath"].as_str()?);
            let entry = install["entryDeclarations"].clone();
            let in_market = folder_in_market(&markets, key, &entry);
            let files = in_market.unwrap_or_else(|| PluginFiles::in_folder(copy));
            Some(Installed::new(key.clone(), files, entry))
        })
        .collect()
}

/// Claude Code reads the plugins of a marketplace on this computer from there, not from
/// its own copy. Links in the plugin can then lead to all of the marketplace.
fn folder_in_market(markets: &Value, key: &str, entry: &Value) -> Option<PluginFiles> {
    let (_, market) = key.split_once('@')?;
    let market = &markets[market];
    // Added by its folder, or by the path of its marketplace.json.
    let kind = market["source"]["source"].as_str()?;
    if !["directory", "file"].contains(&kind) {
        return None;
    }
    let market = PathBuf::from(market["installLocation"].as_str()?);
    let folder = below(&market, entry["relativeSource"].as_str()?)?;
    folder.is_dir().then_some(PluginFiles {
        root: folder,
        limit: market,
    })
}

/// `plugins/synced/<account>/<plugin>/`
fn synced_plugins(places: &Places) -> Vec<Installed> {
    let mut plugins: Vec<Installed> = Vec::new();
    for (_, account) in folders(&places.claude.join("plugins").join(SYNCED)) {
        for (name, root) in folders(&account) {
            let key = format!("{name}@{SYNCED}");
            if plugins.iter().any(|plugin| plugin.key == key) {
                continue;
            }
            plugins.push(Installed {
                synced: true,
                // Those can come from claude.ai too, which we cannot tell.
                needs: Vec::new(),
                ..Installed::new(key, PluginFiles::in_folder(root), Value::Null)
            });
        }
    }
    plugins
}

impl Installed {
    fn all(places: &Places) -> Vec<Self> {
        let mut installed = marketplace_plugins(places);
        installed.extend(synced_plugins(places));
        installed
    }

    fn new(key: String, files: PluginFiles, entry: Value) -> Self {
        let mut plugin = Installed {
            key,
            files,
            synced: false,
            own: entry,
            added: Value::Null,
            needs: Vec::new(),
        };
        let manifest = plugin.files.json(".claude-plugin/plugin.json", &STRICT);
        if manifest.is_object() {
            // The marketplace then only adds to it.
            plugin.added = std::mem::replace(&mut plugin.own, manifest);
        }
        plugin.needs = dependencies(&plugin.key, &[&plugin.own, &plugin.added]);
        plugin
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

    /// What has to be switched on before Claude Code loads this plugin: what it needs, and
    /// what those plugins need in turn. Empty if we do not know what is on.
    fn missing(&self, installed: &[Installed], settings: Option<&Value>) -> Vec<String> {
        let Some(settings) = settings else {
            return Vec::new();
        };
        let mut to_check = self.needs.clone();
        let mut checked = BTreeSet::new();
        let mut missing = Vec::new();
        while let Some(key) = to_check.pop() {
            if !checked.insert(key.clone()) {
                continue;
            }
            let needed = installed.iter().find(|other| other.key == key);
            if settings["enabledPlugins"][&key] != true {
                missing.push(needed.map_or(key, |needed| needed.name(installed)));
            } else if let Some(needed) = needed {
                to_check.extend(needed.needs.clone());
            }
            // Another one that is on is no problem. It is of a kind that we do not list, or
            // Claude Code still has to download it.
        }
        without_repeats(missing)
    }

    /// The plugins that are on and do not load without this one.
    fn needed_by(&self, installed: &[Installed], settings: Option<&Value>) -> Vec<String> {
        let need_it = installed.iter().filter(|other| {
            other.state(settings) == SkillState::On && other.needs.contains(&self.key)
        });
        need_it.map(|other| other.name(installed)).collect()
    }

    fn short_name(&self) -> &str {
        self.key.split('@').next().unwrap_or(&self.key)
    }

    fn state(&self, settings: Option<&Value>) -> SkillState {
        let Some(settings) = settings else {
            return SkillState::Unknown;
        };
        if self.synced && settings["syncClaudeAiPlugins"] == false {
            return SkillState::Off;
        }
        match settings["enabledPlugins"][&self.key] {
            Value::Bool(true) => SkillState::On,
            Value::Bool(false) => SkillState::Off,
            // A marketplace plugin without a value is off. A synced one is on, unless
            // it says otherwise.
            _ if self.synced && self.own["defaultEnabled"] != false => SkillState::On,
            _ => SkillState::Off,
        }
    }

    fn parts(&self) -> PluginParts {
        let servers = |key, usual_file| {
            let usual_file = Value::from(usual_file);
            self.files.names(key, &[&usual_file, &self.own[key]])
        };
        // Their usual folder only counts when the plugin does not say where they are.
        let markdown = |key| {
            let usual = Value::from(key);
            let own = Some(&self.own[key]).filter(|own| !own.is_null());
            let sources = [own.unwrap_or(&usual), &self.added[key]];
            self.files.markdown(key, &sources)
        };
        PluginParts {
            commands: markdown("commands"),
            agents: markdown("agents"),
            hooks: self.hooks(),
            mcp_servers: servers("mcpServers", ".mcp.json"),
            lsp_servers: servers("lspServers", ".lsp.json"),
            ..PluginParts::default()
        }
    }

    fn hooks(&self) -> Vec<String> {
        let usual_file = Value::from("hooks/hooks.json");
        let own = [&usual_file, &self.own["hooks"]];
        let mut events = self.files.declared("hooks", &own);
        let added = self.files.declared("hooks", &[&self.added["hooks"]]);
        // What the marketplace says about an event replaces what the plugin says.
        events.retain(|(event, _)| !added.iter().any(|(other, _)| other == event));
        events.extend(added);
        each_hook(events)
    }

    /// Skills in `skills/`, in the folders the plugin adds, or at the plugin root.
    fn skills(&self) -> Vec<(String, PathBuf)> {
        // Several plugins can share the folder of their marketplace. Each then only
        // has the skills listed in its entry.
        let entry = if self.added.is_null() {
            &self.own
        } else {
            &self.added
        };
        let shares_folder = entry["relativeSource"] == "./" && !entry["skills"].is_null();
        let mut skills = if shares_folder {
            Vec::new()
        } else {
            skill_file::folders_in(&self.files.root.join("skills"))
        };
        let own = self.files.paths(&self.own["skills"]);
        let added = self.files.paths(&self.added["skills"]);
        for folder in own.into_iter().chain(added) {
            let found = if folder.join(skill_file::FILE_NAME).is_file() {
                vec![(self.skill_name(&folder), folder)]
            } else {
                skill_file::folders_in(&folder)
            };
            for (name, path) in found {
                if !skills.iter().any(|(known, _)| *known == name) {
                    skills.push((name, path));
                }
            }
        }
        let root = &self.files.root;
        if skills.is_empty() && root.join(skill_file::FILE_NAME).is_file() {
            skills.push((self.skill_name(root), root.clone()));
        }
        skills.retain(|(_, folder)| self.files.allows(folder));
        skills
    }

    /// The folder of the plugin itself is often called after its version, which changes.
    fn skill_name(&self, folder: &Path) -> String {
        if folder == self.files.root {
            self.short_name().to_string()
        } else {
            name_of(folder)
        }
    }
}

/// The keys of what is listed as `"name"`, `"name@market"` or
/// `{"name": "…", "marketplace": "…"}`.
fn dependencies(key: &str, sources: &[&Value]) -> Vec<String> {
    let own_market = key.split_once('@').map_or("", |(_, market)| market);
    let entries = sources
        .iter()
        .flat_map(|source| one_or_more(&source["dependencies"]));
    let keys = entries.filter_map(|entry| {
        let name = entry.as_str().or(entry["name"].as_str())?;
        // "base@^1.2" and "base@market@^1.2" ask for a version, which we do not check.
        let name = name.split("@^").next()?;
        let market = entry["marketplace"].as_str().unwrap_or(own_market);
        Some(if name.contains('@') {
            name.to_string()
        } else {
            format!("{name}@{market}")
        })
    });
    without_repeats(keys.collect())
}
