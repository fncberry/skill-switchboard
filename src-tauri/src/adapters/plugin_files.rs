//! Reads what a plugin brings. The tools borrow the format of these files from each other.
//! They only differ in which files they look at.

use std::collections::BTreeSet;
use std::fs;
use std::path::{Path, PathBuf};

use jsonc_parser::ParseOptions;
use serde_json::Value;

use crate::config_file::{STRICT, parse_json, without_bom};
use crate::paths::below;
use crate::skill_file;

pub struct PluginFiles {
    pub root: PathBuf,
    /// Links in the plugin may lead to anything in this folder.
    pub limit: PathBuf,
}

impl PluginFiles {
    pub fn in_folder(root: PathBuf) -> Self {
        PluginFiles {
            limit: root.clone(),
            root,
        }
    }

    /// Nothing may send us somewhere else: no path in the plugin, and no link.
    pub fn inside(&self, path: &str) -> Option<PathBuf> {
        below(&self.root, path).filter(|path| self.allows(path))
    }

    pub fn allows(&self, path: &Path) -> bool {
        let (path, limit) = (path.canonicalize(), self.limit.canonicalize());
        path.is_ok_and(|path| limit.is_ok_and(|limit| path.starts_with(limit)))
    }

    /// Empty if there is no such file, or if the tool cannot read it.
    pub fn json(&self, path: &str, options: &ParseOptions) -> Value {
        self.inside(path)
            .map(|file| json_file(&file, options))
            .unwrap_or_default()
    }

    /// The files and folders named by one path or a list of paths.
    pub fn paths(&self, value: &Value) -> Vec<PathBuf> {
        let paths = one_or_more(value).filter_map(Value::as_str);
        paths.filter_map(|path| self.inside(path)).collect()
    }

    /// The names of commands or agents, which are Markdown files.
    pub fn markdown(&self, key: &str, sources: &[&Value]) -> Vec<String> {
        let mut names = Vec::new();
        for files in sources {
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

    /// Hooks by event, or servers and apps by name. They are in other files, and in
    /// plugin.json itself, all at once.
    pub fn declared(&self, key: &str, sources: &[&Value]) -> Vec<(String, Value)> {
        let mut files = Vec::new();
        let mut found = Vec::new();
        for source in sources.iter().flat_map(|source| one_or_more(source)) {
            let content = match source.as_str() {
                None => source.clone(),
                Some(file) if file.ends_with(".json") => match self.inside(file) {
                    // The usual file is often named once more.
                    Some(path) if !files.contains(&path) => {
                        let content = json_file(&path, &STRICT);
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

    /// Only the names of what is declared.
    pub fn names(&self, key: &str, sources: &[&Value]) -> Vec<String> {
        let found = self.declared(key, sources).into_iter();
        without_repeats(found.map(|(name, _)| name).collect())
    }
}

/// The event of every hook, so an event with three hooks is there three times.
pub fn each_hook(events: Vec<(String, Value)>) -> Vec<String> {
    let mut hooks = Vec::new();
    for (event, groups) in events {
        for group in one_or_more(&groups) {
            hooks.extend(one_or_more(&group["hooks"]).map(|_| event.clone()));
        }
    }
    hooks.sort();
    hooks
}

/// Many keys take one value or a list of them.
pub fn one_or_more(value: &Value) -> impl Iterator<Item = &Value> {
    let values = match value {
        Value::Null => &[],
        Value::Array(values) => values.as_slice(),
        one => std::slice::from_ref(one),
    };
    values.iter()
}

pub fn without_repeats(names: Vec<String>) -> Vec<String> {
    BTreeSet::from_iter(names).into_iter().collect()
}

pub fn name_of(path: &Path) -> String {
    path.file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .unwrap_or_default()
}

/// Every visible folder directly inside `root`.
pub fn folders(root: &Path) -> Vec<(String, PathBuf)> {
    let entries = fs::read_dir(root).into_iter().flatten().flatten();
    let mut folders: Vec<_> = entries
        .map(|entry| (name_of(&entry.path()), entry.path()))
        .filter(|(name, path)| !name.starts_with('.') && path.is_dir())
        .collect();
    folders.sort();
    folders
}

/// The names of the Markdown files right in this folder.
pub fn markdown_in(folder: &Path) -> Vec<String> {
    let entries = fs::read_dir(folder).into_iter().flatten().flatten();
    let files = entries.filter(|entry| entry.path().is_file());
    let names = files.filter_map(|file| Some(name_of(&file.path()).strip_suffix(".md")?.into()));
    without_repeats(names.collect())
}

fn json_file(path: &Path, options: &ParseOptions) -> Value {
    let text = fs::read_to_string(path).unwrap_or_default();
    if text.trim().is_empty() {
        return Value::Null;
    }
    parse_json(without_bom(&text), options).unwrap_or_default()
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
