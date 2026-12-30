//! Codex: https://learn.chatgpt.com/docs/build-skills

mod plugins;

use std::collections::{HashMap, HashSet};
use std::fs;
use std::ops::Range;
use std::path::{Path, PathBuf};

use toml_edit::{Document, Item, TableLike, Value};

use super::{Kind, Listing, ToolAdapter, read_skill};
use crate::config_file::{self, SyntaxError, parse_toml};
use crate::model::{ChangeError, Plugin, ReadOnly, Refusal, Skill, SkillState, Source, ToolId};
use crate::paths::{Places, real_path};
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

    fn folder_contents(&self) -> &'static [&'static str] {
        &["config.toml", "auth.json"]
    }

    fn settings_file(&self, places: &Places, _: Kind) -> PathBuf {
        places.codex.join("config.toml")
    }

    fn list(&self, places: &Places) -> Listing {
        let config = config_file::read(places, &places.codex.join("config.toml"), read_config);
        let known = config.as_ref().ok();
        let rules = known.map(|config| read_rules(places, config));

        let own_skills = places.codex.join("skills");
        let mut skills = Vec::new();
        // Codex follows links, and loads a skill once even if two folders lead to it.
        let mut seen = HashSet::new();
        for (label, root) in [("shared", &places.shared_skills), ("personal", &own_skills)] {
            for path in find_skills(root, |_| true) {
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

        let (plugins, plugin_skills) = plugins::list(places, known, rules.as_deref());
        skills.extend(plugin_skills);
        Listing {
            skills,
            plugins,
            config_errors: config.err().into_iter().collect(),
        }
    }

    fn check(&self, _: Kind, text: &str) -> Result<(), SyntaxError> {
        read_config(text).map(|_| ())
    }

    fn switch_skills(
        &self,
        places: &Places,
        text: &str,
        wanted: &[(&Skill, bool)],
    ) -> Result<String, Refusal> {
        switched(places, text, wanted)
    }

    fn switch_plugins(
        &self,
        places: &Places,
        text: &str,
        wanted: &[(&Plugin, bool)],
    ) -> Result<String, Refusal> {
        let file = self.settings_file(places, Kind::Plugins);
        plugins::switched(text, wanted, &places.display(&file))
    }
}

/// The config, if Codex can start with it. One value of the wrong kind is enough for all of
/// its commands to fail, so this checks everything that the app reads.
fn read_config(text: &str) -> Result<Document<String>, SyntaxError> {
    let config = parse_toml(text)?;
    plugins::check(&config)?;
    check_skills(&config)?;
    Ok(config)
}

fn check_skills(config: &Document<String>) -> Result<(), SyntaxError> {
    let skills = config.get("skills");
    expect(skills, Item::is_table_like, "a table in `skills`")?;
    let bundled = skills.and_then(|skills| skills.get("bundled"));
    expect(bundled, Item::is_table_like, "a table in `skills`")?;
    let enabled = bundled.and_then(|bundled| bundled.get("enabled"));
    expect(enabled, Item::is_bool, "true or false in `skills`")?;

    let not_a_rule = |span| expected("a list of tables in `skills.config`", span);
    let mut rules: Vec<(&dyn TableLike, Option<Range<usize>>)> = Vec::new();
    match rules_item(config) {
        None => {}
        Some(Item::ArrayOfTables(tables)) => {
            rules.extend(tables.iter().map(|table| (table as _, table.span())));
        }
        Some(item) => {
            for rule in item.as_array().ok_or_else(|| not_a_rule(item.span()))? {
                let table = rule.as_inline_table();
                let table = table.ok_or_else(|| not_a_rule(rule.span()))?;
                rules.push((table, rule.span()));
            }
        }
    }
    for (rule, span) in rules {
        for key in ["path", "name"] {
            expect(rule.get(key), Item::is_str, "text in `skills.config`")?;
        }
        let what = "`enabled` with true or false in `skills.config`";
        expect(rule.get("enabled"), Item::is_bool, what)?;
        rule.get("enabled").ok_or_else(|| expected(what, span))?;
    }
    Ok(())
}

/// Fails if there is a value of another kind.
fn expect(
    value: Option<&Item>,
    is_right: impl Fn(&Item) -> bool,
    what: &str,
) -> Result<(), SyntaxError> {
    match value {
        Some(value) if !is_right(value) => Err(expected(what, value.span())),
        _ => Ok(()),
    }
}

fn expected(what: &str, span: Option<Range<usize>>) -> SyntaxError {
    SyntaxError {
        message: format!("expected {what}"),
        offset: span.map(|span| span.start),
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

/// Unlike the other tools, Codex also finds skills in nested folders. Folders that
/// `may_enter` says no to are left out.
fn find_skills(root: &Path, may_enter: impl Fn(&Path) -> bool) -> Vec<PathBuf> {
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
            if !hidden && entry.path().is_dir() && may_enter(&entry.path()) {
                queue.push((entry.path(), depth + 1));
            }
        }
    }
    found.sort();
    found
}

/// The config with the entries that name the SKILL.md of these skills changed. Rules that
/// go by `name` belong to the user and stay as they are.
///
/// This cuts and pastes text instead of writing the parsed file back, so every
/// other byte, comments included, stays the same.
fn switched(places: &Places, text: &str, wanted: &[(&Skill, bool)]) -> Result<String, Refusal> {
    let mut text = text.to_string();
    let rules = read_rules(places, &parse_again(&text)?);
    let to_change: HashMap<PathBuf, bool> = not_yet(wanted, &rules)
        .map(|(skill, on)| (real_path(&skill_md(skill)), *on))
        .collect();
    // From the end, so that the places of the earlier entries stay right.
    for rule in rules.into_iter().rev() {
        let Selector::Path(path) = rule.selector else {
            continue;
        };
        let Some(on) = to_change.get(&path) else {
            continue;
        };
        match rule.removable {
            Some(lines) => text.replace_range(lines, ""),
            None => text.replace_range(rule.enabled_at, &on.to_string()),
        }
    }
    // Without an entry a skill is on, unless a `name` rule says otherwise.
    let rules = read_rules(places, &parse_again(&text)?);
    for (skill, on) in not_yet(wanted, &rules) {
        text = with_new_rule(&text, &skill_md(skill), *on)?;
    }
    let rules = read_rules(places, &parse_again(&text)?);
    match not_yet(wanted, &rules).next() {
        Some((skill, _)) => Err(Refusal::about(&skill.name, ChangeError::UnexpectedShape)),
        None => Ok(text),
    }
}

/// The skills that these rules do not switch as wanted.
fn not_yet<'a>(
    wanted: &'a [(&'a Skill, bool)],
    rules: &'a [Rule],
) -> impl Iterator<Item = &'a (&'a Skill, bool)> {
    wanted
        .iter()
        .filter(|(skill, on)| is_enabled(rules, &skill_md(skill), &skill.name) != *on)
}

fn skill_md(skill: &Skill) -> PathBuf {
    skill.paths[0].join(FILE_NAME)
}

/// For text that was valid before we changed it. If it no longer is, the file had
/// a shape that our change does not fit into.
fn parse_again(text: &str) -> Result<Document<String>, ChangeError> {
    parse_toml(text).map_err(|_| ChangeError::UnexpectedShape)
}

/// Adds an entry after all others, because the last one wins.
fn with_new_rule(text: &str, skill_md: &Path, on: bool) -> Result<String, ChangeError> {
    let path = Value::from(skill_md.to_string_lossy().as_ref());
    let config = parse_again(text)?;

    // `skills.config = [{ ... }]` has to be continued in the same way.
    if let Some(list) = rules_item(&config).and_then(Item::as_array) {
        let (at, comma) = match list.iter().last() {
            Some(last) => (last.span().map(|span| span.end), ", "),
            None => (list.span().map(|span| span.start + 1), ""),
        };
        let at = at.ok_or(ChangeError::UnexpectedShape)?;
        let entry = format!("{comma}{{ path = {path}, enabled = {on} }}");
        return Ok(format!("{}{entry}{}", &text[..at], &text[at..]));
    }

    let eol = if text.contains("\r\n") { "\r\n" } else { "\n" };
    let end_of_line = if text.is_empty() || text.ends_with('\n') {
        ""
    } else {
        eol
    };
    let blank_line = if text.is_empty() { "" } else { eol };
    Ok(format!(
        "{text}{end_of_line}{blank_line}[[skills.config]]{eol}path = {path}{eol}enabled = {on}{eol}"
    ))
}

/// One `[[skills.config]]` entry.
struct Rule {
    selector: Selector,
    enabled: bool,
    /// Where `true` or `false` is written in the file.
    enabled_at: Range<usize>,
    /// The lines of the entry, if nothing would be lost by taking them out.
    removable: Option<Range<usize>>,
}

enum Selector {
    /// A SKILL.md, with links resolved.
    Path(PathBuf),
    Name(String),
}

fn rules_item(config: &Document<String>) -> Option<&Item> {
    config.get("skills")?.get("config")
}

fn read_rules(places: &Places, config: &Document<String>) -> Vec<Rule> {
    match rules_item(config) {
        Some(Item::ArrayOfTables(tables)) => tables
            .iter()
            .filter_map(|table| {
                let mut rule = read_rule(places, table)?;
                rule.removable = removable_lines(config.raw(), table.span()?, table);
                Some(rule)
            })
            .collect(),
        Some(item) => item
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|value| read_rule(places, value.as_inline_table()?))
            .collect(),
        None => Vec::new(),
    }
}

/// Codex ignores an entry that has both a path and a name, or neither.
fn read_rule(places: &Places, table: &dyn TableLike) -> Option<Rule> {
    let text = |key| table.get(key).and_then(Item::as_str);
    let selector = match (text("path"), text("name")) {
        (Some(path), None) => Selector::Path(real_path(&full_path(places, path))),
        (None, Some(name)) => Selector::Name(name.to_string()),
        _ => return None,
    };
    let enabled = table.get("enabled")?;
    Some(Rule {
        selector,
        enabled: enabled.as_bool()?,
        enabled_at: enabled.span()?,
        removable: None,
    })
}

/// Codex also takes paths that start with `~/`, or at the folder of its config.
fn full_path(places: &Places, path: &str) -> PathBuf {
    let is_slash = |letter| letter == '/' || cfg!(windows) && letter == '\\';
    match path.strip_prefix('~') {
        Some(rest) if rest.starts_with(is_slash) => {
            places.home.join(rest.trim_start_matches(is_slash))
        }
        _ => places.codex.join(path),
    }
}

/// The lines from `[[skills.config]]` to the last value, with the blank line
/// above. `None` if there is a comment or another key that would go with them.
fn removable_lines(
    text: &str,
    header: Range<usize>,
    table: &dyn TableLike,
) -> Option<Range<usize>> {
    let path = table.get("path")?.span()?;
    let last_value = path.end.max(table.get("enabled")?.span()?.end);
    let end = match text[last_value..].find('\n') {
        Some(newline) => last_value + newline + 1,
        None => text.len(),
    };
    let has_comment =
        text[header.start..path.start].contains('#') || text[path.end..end].contains('#');
    if has_comment || table.len() != 2 {
        return None;
    }

    let mut start = text[..header.start]
        .rfind('\n')
        .map_or(0, |newline| newline + 1);
    let above = &text[..start];
    if let Some(before) = above.strip_suffix("\r\n").or(above.strip_suffix('\n'))
        && (before.is_empty() || before.ends_with('\n'))
    {
        start = before.len();
    }
    Some(start..end)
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
fn bundled_skills_are_off(config: &Document<String>) -> bool {
    config
        .get("skills")
        .and_then(|skills| skills.get("bundled"))
        .and_then(|bundled| bundled.get("enabled"))
        .and_then(Item::as_bool)
        == Some(false)
}

fn with_slashes(path: &Path) -> String {
    path.to_string_lossy().replace('\\', "/")
}
