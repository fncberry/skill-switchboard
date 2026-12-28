//! The folders every adapter starts from.

use std::ffi::OsString;
use std::path::{MAIN_SEPARATOR, Path, PathBuf};

/// Only a home folder that holds this file may be changed. `scripts/demo.mjs`
/// and the tests create it in the made-up homes they build.
pub const TEST_HOME_MARKER: &str = ".skill-switchboard-test-home";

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
    /// The app's own folder, for backups and `state.json`.
    pub app_data: PathBuf,
    /// True for a made-up home. Settings are never written anywhere else.
    pub test_home: bool,
}

impl Places {
    /// A made-up home. It stays read-only without the marker file, and when
    /// someone points us at their real home by mistake.
    pub fn in_test_home(home: PathBuf, real_home: &Path) -> Self {
        let is_real = match (home.canonicalize(), real_home.canonicalize()) {
            (Ok(home), Ok(real)) => real.starts_with(home),
            _ => true,
        };
        let marked = home.join(TEST_HOME_MARKER).is_file();
        let app_data = home.join("app-data");
        Places {
            test_home: marked && !is_real,
            ..Places::in_home(home, app_data)
        }
    }

    /// The default folders inside `home`.
    pub fn in_home(home: PathBuf, app_data: PathBuf) -> Self {
        Places {
            claude: home.join(".claude"),
            codex: home.join(".codex"),
            gemini: home.join(".gemini"),
            shared_skills: home.join(".agents").join("skills"),
            home,
            app_data,
            test_home: false,
        }
    }

    /// The default folders, unless an environment variable moves them.
    pub fn detect(
        home: PathBuf,
        app_data: PathBuf,
        env: impl Fn(&str) -> Option<OsString>,
    ) -> Self {
        let folder = |name| {
            env(name)
                .filter(|value| !value.is_empty())
                .map(PathBuf::from)
        };
        let mut places = Places::in_home(home, app_data);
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
