//! The shapes sent to the window. `src/api.ts` mirrors them by hand.

use std::path::PathBuf;

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum ToolId {
    ClaudeCode,
    Antigravity,
    Codex,
}

/// Where a skill came from. Shown as the badge.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Source {
    Personal,
    /// Lives in `~/.agents/skills`, directly or through a link.
    Shared,
    /// Downloaded from the user's claude.ai account.
    Account,
    Plugin,
    System,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum SkillState {
    On,
    /// Claude Code's "name-only" and "user-invocable-only".
    Partial,
    Off,
    /// The tool skips this skill because its SKILL.md is not valid.
    NotLoaded,
    /// The settings file could not be read, so we do not guess.
    Unknown,
}

/// Why this version of the app will not switch a skill.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum ReadOnly {
    Plugin,
    Account,
    System,
    /// Antigravity's older and CLI-only folders.
    OtherFolder,
    /// The tool does not load the skill, so there is nothing to switch.
    NotLoaded,
    /// The settings file cannot be read, so it must not be changed.
    BrokenSettings,
}

/// What is wrong with a SKILL.md.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Problem {
    Unreadable,
    MissingFrontmatter,
    InvalidFrontmatter,
    MissingDescription,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Skill {
    /// Made here and only looked up here. The window never sends a path.
    pub id: String,
    pub folder: String,
    pub name: String,
    pub description: Option<String>,
    pub source: Source,
    /// Name of the plugin that brought the skill, if any.
    pub plugin: Option<String>,
    pub state: SkillState,
    pub read_only: Option<ReadOnly>,
    pub problem: Option<Problem>,
    /// Folders to show to the user, shortened with `~`.
    pub locations: Vec<String>,
    /// The folders the switch is about. For our own use, never sent to the window.
    #[serde(skip)]
    pub paths: Vec<PathBuf>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConfigError {
    pub file: String,
    /// Where the parser stopped, if it got that far.
    pub position: Option<Position>,
    /// The parser's own words, in English.
    pub message: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct Position {
    pub line: usize,
    pub column: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolReport {
    pub tool: ToolId,
    pub installed: bool,
    pub skills: Vec<Skill>,
    /// The file that says which skills are off, to show to the user.
    pub settings_file: String,
    pub config_error: Option<ConfigError>,
}

/// Everything the window shows.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Overview {
    /// The made-up home, when there is one. Skills can only be switched there.
    pub test_home: Option<String>,
    pub tools: Vec<ToolReport>,
}

/// Why a skill was not switched. The file is unchanged in every case.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
pub enum SwitchError {
    /// This is not a test home.
    TestOnly,
    /// The skill is gone since the list was read.
    NotFound,
    ReadOnly,
    BrokenSettings(ConfigError),
    /// Valid, but not shaped as documented, such as a list where we expect text.
    UnexpectedShape,
    /// A rule the user wrote still applies, and we do not touch those.
    OtherRule,
    /// Another program kept saving the file while we tried.
    ChangedMeanwhile,
    Failed {
        file: String,
        message: String,
    },
}
