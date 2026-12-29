//! Finds SKILL.md files and reads their name and description.
//! The text is only ever shown. Nothing in it is run.

use std::fs::{self, File};
use std::hash::{DefaultHasher, Hash, Hasher};
use std::io::{self, Read};
use std::path::{Path, PathBuf};

use serde::Deserialize;

use crate::model::Problem;

pub const FILE_NAME: &str = "SKILL.md";
const MAX_BYTES: u64 = 1024 * 1024;

#[derive(Debug, Default, PartialEq, Eq)]
pub struct Details {
    pub name: Option<String>,
    pub description: Option<String>,
    pub problem: Option<Problem>,
    /// The same for the same text, however its lines end.
    pub fingerprint: Option<String>,
}

#[derive(Deserialize)]
struct Frontmatter {
    name: Option<String>,
    description: Option<String>,
}

/// The folders directly inside `root` that hold a SKILL.md, links included.
/// Hidden folders are skipped. A missing `root` has no skills.
pub fn folders_in(root: &Path) -> Vec<(String, PathBuf)> {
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
        .filter(|(name, path)| !name.starts_with('.') && path.join(FILE_NAME).is_file())
        .collect();
    folders.sort();
    folders
}

pub fn read(skill_folder: &Path) -> Details {
    match read_text(&skill_folder.join(FILE_NAME)) {
        Ok(text) => Details {
            fingerprint: Some(fingerprint(&text)),
            ..parse(&text)
        },
        Err(_) => broken(Problem::Unreadable),
    }
}

/// The name in the text of an agent, which starts like a SKILL.md.
pub fn name_in(file: &Path) -> Option<String> {
    parse(&read_text(file).ok()?).name
}

fn read_text(path: &Path) -> io::Result<String> {
    let mut bytes = Vec::new();
    File::open(path)?.take(MAX_BYTES).read_to_end(&mut bytes)?;
    Ok(String::from_utf8_lossy(&bytes).into_owned())
}

/// Only good for comparing files, not for anything that needs to be secure.
fn fingerprint(text: &str) -> String {
    let mut hasher = DefaultHasher::new();
    text.trim_start_matches('\u{feff}')
        .replace("\r\n", "\n")
        .hash(&mut hasher);
    format!("{:016x}", hasher.finish())
}

pub fn parse(text: &str) -> Details {
    let Some(yaml) = frontmatter(text) else {
        return broken(Problem::MissingFrontmatter);
    };
    let parsed = serde_saphyr::from_str::<Frontmatter>(&yaml)
        .or_else(|_| serde_saphyr::from_str::<Frontmatter>(&quote_plain_values(&yaml)));
    let Ok(parsed) = parsed else {
        return broken(Problem::InvalidFrontmatter);
    };

    let description = one_line(parsed.description);
    Details {
        name: one_line(parsed.name),
        problem: description.is_none().then_some(Problem::MissingDescription),
        description,
        fingerprint: None,
    }
}

fn broken(problem: Problem) -> Details {
    Details {
        problem: Some(problem),
        ..Details::default()
    }
}

/// The lines between the first `---` and the next one.
fn frontmatter(text: &str) -> Option<String> {
    let mut lines = text.trim_start_matches('\u{feff}').lines();
    if lines.next()?.trim() != "---" {
        return None;
    }
    let mut yaml = Vec::new();
    for line in lines {
        if line.trim() == "---" {
            return (!yaml.is_empty()).then(|| yaml.join("\n"));
        }
        yaml.push(line);
    }
    None
}

/// Many skills write `description: Runs checks: lint and test`, which is not
/// valid YAML. The tools accept it, so quote such values and try once more.
fn quote_plain_values(yaml: &str) -> String {
    let quote = |line: &str| {
        let (key, value) = line.split_once(": ")?;
        let value = value.trim();
        let top_level = !key.starts_with([' ', '\t', '#', '-']);
        let needs_quotes = value.contains(": ") || value.starts_with(['[', '{', '@', '`']);
        let already_quoted = value.starts_with(['"', '\'', '|', '>']);
        (top_level && needs_quotes && !already_quoted)
            .then(|| format!("{key}: '{}'", value.replace('\'', "''")))
    };
    yaml.lines()
        .map(|line| quote(line).unwrap_or_else(|| line.to_string()))
        .collect::<Vec<_>>()
        .join("\n")
}

/// Joins wrapped lines, and turns blank text into `None`.
fn one_line(text: Option<String>) -> Option<String> {
    let text = text?.split_whitespace().collect::<Vec<_>>().join(" ");
    (!text.is_empty()).then_some(text)
}
