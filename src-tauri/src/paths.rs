//! The folders every adapter starts from.

use std::ffi::OsString;
use std::path::{MAIN_SEPARATOR, Path, PathBuf};

#[derive(Debug, Clone)]
pub struct Places {
    pub home: PathBuf,
    /// `~/.claude`, or `CLAUDE_CONFIG_DIR`.
    pub claude: PathBuf,
    /// `~/.codex`, or `CODEX_HOME`.
    pub codex: PathBuf,
    /// `~/.gemini`
    pub gemini: PathBuf,
    /// `~/.agents/skills`, read by several tools.
    pub shared_skills: PathBuf,
}

impl Places {
    /// The default folders inside `home`.
    pub fn in_home(home: PathBuf) -> Self {
        Places {
            claude: home.join(".claude"),
            codex: home.join(".codex"),
            gemini: home.join(".gemini"),
            shared_skills: home.join(".agents").join("skills"),
            home,
        }
    }

    /// The default folders, unless an environment variable moves them.
    pub fn detect(home: PathBuf, env: impl Fn(&str) -> Option<OsString>) -> Self {
        let folder = |name| {
            env(name)
                .filter(|value| !value.is_empty())
                .map(PathBuf::from)
        };
        let mut places = Places::in_home(home);
        if let Some(claude) = folder("CLAUDE_CONFIG_DIR") {
            places.claude = claude;
        }
        if let Some(codex) = folder("CODEX_HOME") {
            places.codex = codex;
        }
        places
    }

    /// A path to show on screen, with the home folder shortened to `~`.
    pub fn display(&self, path: &Path) -> String {
        match path.strip_prefix(&self.home) {
            Ok(rest) => format!("~{MAIN_SEPARATOR}{}", rest.display()),
            Err(_) => path.display().to_string(),
        }
    }

    /// True when `path` is in the shared folder, or is a link into it.
    pub fn is_shared(&self, path: &Path) -> bool {
        match (path.canonicalize(), self.shared_skills.canonicalize()) {
            (Ok(path), Ok(shared)) => path.starts_with(shared),
            _ => false,
        }
    }
}
