//! The plugins of Claude Code: https://code.claude.com/docs/en/plugins/loading

use std::collections::BTreeSet;
use std::fs;
use std::path::{Path, PathBuf};

use jsonc_parser::cst::CstObject;
use jsonc_parser::json;
use serde_json::Value;

use super::{SYNCED, folders, read_json};
use crate::adapters::read_skill;
use crate::config_file::{STRICT, editable_json, parse_json, without_bom};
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
            location: places.display(&found.root),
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
    root: PathBuf,
    /// Links in the plugin may lead to anything in this folder.
    limit: PathBuf,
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
            let (root, limit) = in_market.unwrap_or((copy.clone(), copy));
            Some(Installed::new(key.clone(), root, limit, entry))
        })
        .collect()
}

/// Claude Code reads the plugins of a marketplace on this computer from there, not from
/// its own copy. Returns the folder of the plugin and that of the marketplace.
fn folder_in_market(markets: &Value, key: &str, entry: &Value) -> Option<(PathBuf, PathBuf)> {
    let (_, market) = key.split_once('@')?;
    let market = &markets[market];
    // Added by its folder, or by the path of its marketplace.json.
    let kind = market["source"]["source"].as_str()?;
    if !["directory", "file"].contains(&kind) {
        return None;
    }
    let market = PathBuf::from(market["installLocation"].as_str()?);
    let folder = below(&market, entry["relativeSource"].as_str()?)?;
    folder.is_dir().then_some((folder, market))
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
                ..Installed::new(key, root.clone(), root, Value::Null)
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

    fn new(key: String, root: PathBuf, limit: PathBuf, entry: Value) -> Self {
        let mut plugin = Installed {
            key,
            root,
            limit,
            synced: false,
            own: entry,
            added: Value::Null,
            needs: Vec::new(),
        };
        let manifest = plugin.inside(".claude-plugin/plugin.json");
        let manifest = manifest.map(|file| json_file(&file)).unwrap_or_default();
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
            let found = self.declared(key, &[&Value::from(usual_file), &self.own[key]]);
            without_repeats(found.into_iter().map(|(name, _)| name).collect())
        };
        PluginParts {
            commands: self.files("commands"),
            agents: self.files("agents"),
            hooks: self.hooks(),
            mcp_servers: servers("mcpServers", ".mcp.json"),
            lsp_servers: servers("lspServers", ".lsp.json"),
        }
    }

    /// The names of commands or agents, which are Markdown files. Their usual folder only
    /// counts when the plugin does not say where they are.
    fn files(&self, key: &str) -> Vec<String> {
        let usual = Value::from(key);
        let own = Some(&self.own[key]).filter(|own| !own.is_null());
        let mut names = Vec::new();
        for files in [own.unwrap_or(&usual), &self.added[key]] {
            match files {
                Value::Object(by_name) => names.extend(by_name.keys().cloned()),
                paths => {
                    for path in self.paths(paths) {
                        if path.is_dir() {
                            files_in(&path, "", key, &mut names);
                        } else {
                            names.extend(file_name(&path, key));
                        }
                    }
                }
            }
        }
        without_repeats(names)
    }

    /// The event of every hook, so an event with three hooks is there three times.
    fn hooks(&self) -> Vec<String> {
        let usual_file = Value::from("hooks/hooks.json");
        let mut events = self.declared("hooks", &[&usual_file, &self.own["hooks"]]);
        let added = self.declared("hooks", &[&self.added["hooks"]]);
        // What the marketplace says about an event replaces what the plugin says.
        events.retain(|(event, _)| !added.iter().any(|(other, _)| other == event));
        events.extend(added);

        let mut hooks = Vec::new();
        for (event, groups) in events {
            for group in one_or_more(&groups) {
                hooks.extend(one_or_more(&group["hooks"]).map(|_| event.clone()));
            }
        }
        hooks.sort();
        hooks
    }

    /// Hooks by event, or servers by name. They are in their usual file, in other
    /// files, and in plugin.json itself, all at once.
    fn declared(&self, key: &str, sources: &[&Value]) -> Vec<(String, Value)> {
        let mut files = Vec::new();
        let mut found = Vec::new();
        for source in sources.iter().flat_map(|source| one_or_more(source)) {
            let content = match source.as_str() {
                None => source.clone(),
                Some(file) if file.ends_with(".json") => match self.inside(file) {
                    // The usual file is often named once more.
                    Some(path) if !files.contains(&path) => {
                        let content = json_file(&path);
                        files.push(path);
                        content
                    }
                    _ => continue,
                },
                // A packed MCP server. Its name is inside, so show the file.
                Some(bundle) => {
                    let name = bundle.rsplit('/').next().unwrap_or(bundle);
                    found.push((name.to_string(), Value::Null));
                    continue;
                }
            };
            let by_name = content.get(key).unwrap_or(&content).as_object();
            found.extend(by_name.cloned().into_iter().flatten());
        }
        found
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
            skill_file::folders_in(&self.root.join("skills"))
        };
        let own = self.paths(&self.own["skills"]);
        for folder in own.into_iter().chain(self.paths(&self.added["skills"])) {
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
        if skills.is_empty() && self.root.join(skill_file::FILE_NAME).is_file() {
            skills.push((self.skill_name(&self.root), self.root.clone()));
        }
        skills.retain(|(_, folder)| self.allows(folder));
        skills
    }

    /// The folder of the plugin itself is often called after its version, which changes.
    fn skill_name(&self, folder: &Path) -> String {
        if folder == self.root {
            self.short_name().to_string()
        } else {
            name_of(folder)
        }
    }

    /// The files and folders named by one path or a list of paths.
    fn paths(&self, value: &Value) -> Vec<PathBuf> {
        let paths = one_or_more(value).filter_map(Value::as_str);
        paths.filter_map(|path| self.inside(path)).collect()
    }

    /// Nothing may send us somewhere else: no path in the plugin, and no link.
    fn inside(&self, path: &str) -> Option<PathBuf> {
        below(&self.root, path).filter(|path| self.allows(path))
    }

    fn allows(&self, path: &Path) -> bool {
        let (path, limit) = (path.canonicalize(), self.limit.canonicalize());
        path.is_ok_and(|path| limit.is_ok_and(|limit| path.starts_with(limit)))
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

/// Many keys take one value or a list of them.
fn one_or_more(value: &Value) -> impl Iterator<Item = &Value> {
    let values = match value {
        Value::Null => &[],
        Value::Array(values) => values.as_slice(),
        one => std::slice::from_ref(one),
    };
    values.iter()
}

fn without_repeats(names: Vec<String>) -> Vec<String> {
    BTreeSet::from_iter(names).into_iter().collect()
}

/// Empty if there is no such file, or if it is broken.
fn json_file(path: &Path) -> Value {
    let text = fs::read_to_string(path).unwrap_or_default();
    serde_json::from_str(without_bom(&text)).unwrap_or_default()
}

/// Adds the names of all commands or agents in a folder. As in Claude Code, those deeper
/// in it are called `folder:name`, and links to other folders are not followed.
fn files_in(path: &Path, folder: &str, key: &str, names: &mut Vec<String>) {
    let in_folder = |name: String| match folder {
        "" => name,
        _ => format!("{folder}:{name}"),
    };
    for entry in fs::read_dir(path).into_iter().flatten().flatten() {
        let path = entry.path();
        if !path.is_dir() {
            names.extend(file_name(&path, key).map(in_folder));
        } else if path.is_symlink() {
            continue;
        } else if key == "commands" && path.join(skill_file::FILE_NAME).is_file() {
            // This is a skill, whatever else is in the folder.
            names.push(in_folder(name_of(&path)));
        } else {
            files_in(&path, &in_folder(name_of(&path)), key, names);
        }
    }
}

/// `None` if it is not a Markdown file. An agent can have another name in its text.
fn file_name(path: &Path, key: &str) -> Option<String> {
    let name = name_of(path).strip_suffix(".md")?.to_string();
    let own_name = if key == "agents" {
        skill_file::name_in(path)
    } else {
        None
    };
    Some(own_name.unwrap_or(name))
}

fn name_of(path: &Path) -> String {
    path.file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .unwrap_or_default()
}
