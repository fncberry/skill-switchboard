//! The shapes sent to the window. `src/api.ts` mirrors them by hand.

use std::path::PathBuf;

use serde::{Deserialize, Serialize};

/// In the order of the window, everywhere. Presets are sorted by it, and `adapters::all` has
/// the same one.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum ToolId {
    ClaudeCode,
    Codex,
    Antigravity,
}

/// The languages the window can be shown in.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Language {
    Ko,
    En,
}

/// The colors of the window. `src/styles/tokens.css` has them, light and dark.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Theme {
    #[default]
    Modern,
    Ink,
    Solarized,
    Monokai,
    Nord,
    Dracula,
    Gruvbox,
}

/// Where a skill came from. The window sorts the skills by this.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Source {
    Personal,
    /// Lives in `~/.agents/skills`, directly or through a link.
    Shared,
    /// Downloaded from the user's claude.ai account.
    Account,
    /// Like `Account`, but made by Anthropic.
    Anthropic,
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

/// Why this version of the app will not switch a skill or plugin.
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
    /// The user first has to fill something in, or agree to something, in the tool.
    NeedsSetup,
    /// Nobody has confirmed yet that the tool follows a change made by the app.
    ShownOnly,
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
    /// The user keeps it at the top of the lists.
    pub pinned: bool,
    pub state: SkillState,
    pub read_only: Option<ReadOnly>,
    pub problem: Option<Problem>,
    /// Folders to show to the user, shortened with `~`.
    pub locations: Vec<String>,
    /// One fingerprint for each different SKILL.md in those folders. Skills with
    /// the same folder name are only the same if these are.
    pub versions: Vec<String>,
    /// The folders the switch is about. For our own use, never sent to the window.
    #[serde(skip)]
    pub paths: Vec<PathBuf>,
}

/// A bundle of skills and other things that is switched as a whole.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Plugin {
    /// Like the ID of a skill, and never the same as one.
    pub id: String,
    /// Also the `plugin` of its skills.
    pub name: String,
    pub description: Option<String>,
    /// On or off in the settings. See `missing`.
    pub state: SkillState,
    pub read_only: Option<ReadOnly>,
    pub pinned: bool,
    pub parts: PluginParts,
    /// What has to be on before the tool loads it: plugins it needs, or that those need,
    /// which are off or not there.
    pub missing: Vec<String>,
    /// Plugins that are on and need this one.
    pub needed_by: Vec<String>,
    /// Its folder, to show to the user.
    pub location: String,
    /// What the settings call it. For our own use, never sent to the window.
    #[serde(skip)]
    pub key: String,
}

/// What a plugin brings besides skills, by name.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginParts {
    pub commands: Vec<String>,
    pub agents: Vec<String>,
    /// The event of each hook, so the same event can be there more than once.
    pub hooks: Vec<String>,
    pub mcp_servers: Vec<String>,
    pub lsp_servers: Vec<String>,
    /// Services such as GitHub that Codex reaches through the ChatGPT account.
    pub apps: Vec<String>,
    /// Instructions that Antigravity always follows.
    pub rules: Vec<String>,
    /// Programs that Antigravity runs in the background.
    pub sidecars: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConfigError {
    pub file: String,
    /// Where the parser stopped, if it got that far.
    pub position: Option<Position>,
    /// What the mistake is, in the parser's words and in English. Never a piece of the file.
    pub message: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct Position {
    pub line: usize,
    pub column: usize,
}

/// How the app found the folder of a tool.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum FolderSource {
    Default,
    /// `CLAUDE_CONFIG_DIR` or `CODEX_HOME`
    Variable,
    /// Picked by the user in the settings screen.
    Picked,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolReport {
    pub tool: ToolId,
    pub installed: bool,
    /// The folder of the tool, to show to the user.
    pub folder: String,
    pub folder_source: FolderSource,
    pub skills: Vec<Skill>,
    pub plugins: Vec<Plugin>,
    pub settings_files: SettingsFiles,
    /// One for each settings file that cannot be read.
    pub config_errors: Vec<ConfigError>,
    pub last_backup: Option<LastBackup>,
}

/// The files that say which skills and which plugins are off, to show to the user.
/// Often that is the same file.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct SettingsFiles {
    pub skills: String,
    pub plugins: String,
}

/// What `restore` would bring back.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct LastBackup {
    /// When it was saved.
    pub time: String,
    /// The settings files that were changed together then.
    pub files: Vec<String>,
}

/// Everything the window shows.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Overview {
    /// The made-up home of a development run. `None` for the user's own settings.
    pub test_home: Option<String>,
    /// The language picked by the user. `None` follows the operating system.
    pub language: Option<Language>,
    pub theme: Theme,
    /// The folder with the skills several tools read, to show to the user.
    pub shared_folder: String,
    pub tools: Vec<ToolReport>,
    pub presets: PresetList,
    /// The tools where something is left of what the last loaded preset changed.
    pub can_undo_preset_in: Vec<ToolId>,
}

/// Why something was not changed, and the skill or plugin that this is about. `None` if
/// it is about the settings file as a whole.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Refusal {
    pub item: Option<String>,
    pub error: ChangeError,
}

impl Refusal {
    /// Because of the skill or plugin with this name.
    pub fn about(name: &str, error: ChangeError) -> Self {
        Refusal {
            item: Some(name.to_string()),
            error,
        }
    }
}

impl From<ChangeError> for Refusal {
    fn from(error: ChangeError) -> Self {
        Refusal { item: None, error }
    }
}

/// Why a settings file was not changed. It is as it was in every case.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
pub enum ChangeError {
    /// Not a settings file of a tool, so not ours to write.
    NotAllowed,
    /// A link leads the file out of the home folder.
    LeadsOutside {
        target: String,
    },
    /// The skill or plugin is gone since the list was read.
    NotFound,
    ReadOnly,
    BrokenSettings(ConfigError),
    /// Valid, but not shaped as documented, such as a list where we expect text.
    UnexpectedShape,
    /// A rule the user wrote in this file still applies, and we do not touch those.
    OtherRule {
        file: String,
        /// What it says, if that is always the same.
        rule: Option<String>,
    },
    /// The plugin does not load, because these plugins are off or missing.
    NeedsPlugins {
        plugins: Vec<String>,
    },
    /// These plugins are on and would no longer load.
    NeededByPlugins {
        plugins: Vec<String>,
    },
    /// Another program kept saving the file while we tried.
    ChangedMeanwhile,
    /// There is no older version that differs from the current one.
    NoBackup,
    Failed {
        file: String,
        message: String,
    },
}

/// Why a picked folder is not used.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
pub enum FolderError {
    /// It has none of these, which a folder of this tool would have.
    WrongFolder {
        contents: Vec<&'static str>,
    },
    /// The made-up home of a development run must not lead to real settings.
    OutsideTestHome,
    Failed {
        message: String,
    },
}

#[derive(Debug, Clone, Serialize)]
pub struct PresetList {
    pub list: Vec<PresetInfo>,
    /// The file with the presets cannot be read, so it must not be changed.
    pub error: Option<ConfigError>,
}

#[derive(Debug, Clone, Serialize)]
pub struct PresetInfo {
    pub id: String,
    pub name: String,
    pub tools: Vec<ToolId>,
    /// How many skills and plugins are in it.
    pub size: usize,
}

/// What loading a preset would do.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Preview {
    pub id: String,
    pub tools: Vec<ToolPreview>,
    /// With one of these the preset cannot be loaded at all.
    pub problem: Option<Halt>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolPreview {
    pub tool: ToolId,
    pub installed: bool,
    /// If its settings cannot be read, the lists are empty.
    pub readable: bool,
    pub turn_on: Vec<PresetItem>,
    pub turn_off: Vec<PresetItem>,
    /// Not in the preset. They stay as they are.
    pub added: Vec<PresetItem>,
    /// In the preset, but no longer there.
    pub missing: Vec<PresetItem>,
    /// Not as in the preset, but the app cannot switch them now.
    pub locked: Vec<PresetItem>,
}

impl ToolPreview {
    pub fn new(report: &ToolReport, readable: bool) -> Self {
        ToolPreview {
            tool: report.tool,
            installed: report.installed,
            readable,
            turn_on: Vec::new(),
            turn_off: Vec::new(),
            added: Vec::new(),
            missing: Vec::new(),
            locked: Vec::new(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct PresetItem {
    pub id: String,
    pub name: String,
    pub plugin: bool,
}

/// Why a preset was not loaded, or only a part of it. Or why that was not undone.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Halt {
    /// This file has the problem. It is as it was.
    pub at: SettingsFile,
    /// The skill or plugin with the problem, if it is not the whole file.
    pub item: Option<String>,
    pub error: ChangeError,
    /// The files that were changed before the problem came up. Mostly none.
    pub written: Vec<SettingsFile>,
    /// The files that would have been next.
    pub left: Vec<SettingsFile>,
}

impl Halt {
    /// Nothing was changed, because this file has a problem.
    pub fn new(at: SettingsFile, error: ChangeError) -> Self {
        Halt {
            at,
            item: None,
            error,
            written: Vec::new(),
            left: Vec::new(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct SettingsFile {
    pub tool: ToolId,
    /// To show to the user.
    pub file: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
pub enum PresetError {
    NoName,
    LongName,
    /// Another preset has this name.
    SameName,
    NoTools,
    /// The preset is no longer there.
    Gone,
    /// It would do something else than what the user has been shown.
    Outdated,
    Halted(Box<Halt>),
    /// Loading is not undone, because someone has changed these files since.
    ChangedSince {
        files: Vec<SettingsFile>,
    },
    /// The settings of a tool or the file with the presets.
    Failed {
        error: ChangeError,
    },
}

impl From<ChangeError> for PresetError {
    fn from(error: ChangeError) -> Self {
        PresetError::Failed { error }
    }
}

impl From<ConfigError> for PresetError {
    fn from(error: ConfigError) -> Self {
        ChangeError::BrokenSettings(error).into()
    }
}
