//! The shapes sent to the window. `src/api.ts` mirrors them by hand.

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
    pub config_error: Option<ConfigError>,
}
