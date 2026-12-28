//! Codex: https://learn.chatgpt.com/docs/build-skills

use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};

use toml_edit::{DocumentMut, Item, TableLike};

use super::{Listing, ToolAdapter, read_skill};
use crate::config_file::{self, parse_toml};
use crate::model::{ReadOnly, Skill, SkillState, Source, ToolId};
use crate::paths::Places;
use crate::skill_file::{self, FILE_NAME};

/// The same limits Codex uses when it looks for skills.
const MAX_DEPTH: usize = 6;
const MAX_FOLDERS: usize = 2000;

pub struct Codex;

impl ToolAdapter for Codex {
    fn id(&self) -> ToolId {
        ToolId::Codex
    }

    fn detect(&self, places: &Places) -> bool {
        places.codex.is_dir()
    }

    fn settings_file(&self, places: &Places) -> PathBuf {
        places.codex.join("config.toml")
    }

    fn list(&self, places: &Places) -> Listing {
        let config = config_file::read(places, &self.settings_file(places), parse_toml);
        let known = config.as_ref().ok();
        let rules = known.map(read_rules);

        let own_skills = places.codex.join("skills");
        let mut skills = Vec::new();
        // Codex follows links, and loads a skill once even if two folders lead to it.
        let mut seen = HashSet::new();
        for (label, root) in [("shared", &places.shared_skills), ("personal", &own_skills)] {
            for path in find_skills(root) {
                if seen.insert(real_path(&path)) {
                    let inside = path.strip_prefix(root).unwrap_or(&path);
                    let id = format!("codex/{label}/{}", with_slashes(inside));
                    skills.push(codex_skill(places, id, &path, rules.as_deref()));
                }
            }
        }

        let bundled_off = known.is_some_and(bundled_skills_are_off);
        for (folder, path) in skill_file::folders_in(&own_skills.join(".system")) {
            let id = format!("codex/system/{folder}");
            let mut skill = codex_skill(places, id, &path, rules.as_deref());
            skill.source = Source::System;
            skill.read_only = Some(ReadOnly::System);
            if bundled_off {
                skill.state = SkillState::Off;
            }
            skills.push(skill);
        }

        Listing {
            skills,
            config_error: config.err(),
        }
    }
}

fn codex_skill(places: &Places, id: String, path: &Path, rules: Option<&[Rule]>) -> Skill {
    let folder = path
        .file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .unwrap_or_default();
    let mut skill = read_skill(places, id, &folder, path);
    skill.state = if skill.problem.is_some() {
        // Codex refuses a skill without valid frontmatter and a description.
        SkillState::NotLoaded
    } else {
        match rules {
            None => SkillState::Unknown,
            Some(rules) if is_enabled(rules, &path.join(FILE_NAME), &skill.name) => SkillState::On,
            Some(_) => SkillState::Off,
        }
    };
    skill
}

/// Unlike the other tools, Codex also finds skills in nested folders.
fn find_skills(root: &Path) -> Vec<PathBuf> {
    let mut found = Vec::new();
    // Guards against links that lead back to a parent folder.
    let mut visited = HashSet::new();
    let mut queue = vec![(root.to_path_buf(), 0)];
    while let Some((folder, depth)) = queue.pop() {
        if visited.len() >= MAX_FOLDERS || !visited.insert(real_path(&folder)) {
            continue;
        }
        if depth > 0 && folder.join(FILE_NAME).is_file() {
            found.push(folder.clone());
        }
        if depth == MAX_DEPTH {
            continue;
        }
        for entry in fs::read_dir(&folder).into_iter().flatten().flatten() {
            let hidden = entry.file_name().to_string_lossy().starts_with('.');
            if !hidden && entry.path().is_dir() {
                queue.push((entry.path(), depth + 1));
            }
        }
    }
    found.sort();
    found
}

/// One `[[skills.config]]` entry.
struct Rule {
    selector: Selector,
    enabled: bool,
}

enum Selector {
    /// A SKILL.md, with links resolved.
    Path(PathBuf),
    Name(String),
}

fn read_rules(config: &DocumentMut) -> Vec<Rule> {
    let entries = config.get("skills").and_then(|skills| skills.get("config"));
    let tables: Vec<&dyn TableLike> = match entries {
        Some(Item::ArrayOfTables(tables)) => tables.iter().map(|t| t as &dyn TableLike).collect(),
        Some(item) => item
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|value| value.as_inline_table())
            .map(|table| table as &dyn TableLike)
            .collect(),
        None => Vec::new(),
    };
    tables.into_iter().filter_map(read_rule).collect()
}

/// Codex ignores an entry that has both a path and a name, or neither.
fn read_rule(table: &dyn TableLike) -> Option<Rule> {
    let text = |key| table.get(key).and_then(Item::as_str);
    let selector = match (text("path"), text("name")) {
        (Some(path), None) => Selector::Path(real_path(Path::new(path))),
        (None, Some(name)) => Selector::Name(name.to_string()),
        _ => return None,
    };
    let enabled = table.get("enabled").and_then(Item::as_bool)?;
    Some(Rule { selector, enabled })
}

/// The last matching rule wins. Without a rule a skill is on.
fn is_enabled(rules: &[Rule], skill_md: &Path, name: &str) -> bool {
    let skill_md = real_path(skill_md);
    rules
        .iter()
        .rev()
        .find(|rule| match &rule.selector {
            Selector::Path(path) => *path == skill_md,
            Selector::Name(wanted) => wanted == name,
        })
        .is_none_or(|rule| rule.enabled)
}

/// `[skills.bundled] enabled = false`
fn bundled_skills_are_off(config: &DocumentMut) -> bool {
    config
        .get("skills")
        .and_then(|skills| skills.get("bundled"))
        .and_then(|bundled| bundled.get("enabled"))
        .and_then(Item::as_bool)
        == Some(false)
}

/// Resolves links, and on Windows also letter case and slashes.
fn real_path(path: &Path) -> PathBuf {
    path.canonicalize().unwrap_or_else(|_| path.to_path_buf())
}

fn with_slashes(path: &Path) -> String {
    path.to_string_lossy().replace('\\', "/")
}
