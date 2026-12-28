//! The folders every adapter starts from.

use std::collections::BTreeMap;
use std::ffi::OsString;
use std::path::{Component, MAIN_SEPARATOR, Path, PathBuf};

use crate::model::{FolderSource, ToolId};

/// A development run only accepts a made-up home that holds this file. It is
/// created by `scripts/demo.mjs` and by the tests.
pub const TEST_HOME_MARKER: &str = ".skill-switchboard-test-home";

#[derive(Debug, Clone)]
pub struct Places {
    pub home: PathBuf,
    /// `~/.claude`, `CLAUDE_CONFIG_DIR`, or picked by the user.
    pub claude: PathBuf,
    /// `~/.codex`, `CODEX_HOME`, or picked by the user.
    pub codex: PathBuf,
    /// `~/.gemini`, or picked by the user.
    pub gemini: PathBuf,
    /// `~/.agents/skills`, read by several tools.
    pub shared_skills: PathBuf,
    /// The app's own folder, for backups and `state.json`.
    pub app_data: PathBuf,
    /// True for a made-up home. The window says so.
    pub test_home: bool,
    /// The tools whose folder is not the default one.
    moved: BTreeMap<ToolId, FolderSource>,
}

impl Places {
    /// A made-up home. `None` without the marker file, and when someone points us
    /// at their real home by mistake, because that must not be called a test.
    pub fn in_test_home(home: PathBuf, real_home: &Path) -> Option<Self> {
        let is_real = match (home.canonicalize(), real_home.canonicalize()) {
            (Ok(home), Ok(real)) => real.starts_with(home),
            _ => true,
        };
        if is_real || !home.join(TEST_HOME_MARKER).is_file() {
            return None;
        }
        let app_data = home.join("app-data");
        Some(Places {
            test_home: true,
            ..Places::in_home(home, app_data)
        })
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
            moved: BTreeMap::new(),
        }
    }

    /// The default folders, unless an environment variable moves them.
    /// See `folders.rs` for the ones picked by the user.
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
        for (tool, name) in [
            (ToolId::ClaudeCode, "CLAUDE_CONFIG_DIR"),
            (ToolId::Codex, "CODEX_HOME"),
        ] {
            if let Some(folder) = folder(name) {
                places.move_folder(tool, folder, FolderSource::Variable);
            }
        }
        places
    }

    pub fn move_folder(&mut self, tool: ToolId, folder: PathBuf, source: FolderSource) {
        *self.folder_mut(tool) = folder;
        self.moved.insert(tool, source);
    }

    fn folder_mut(&mut self, tool: ToolId) -> &mut PathBuf {
        match tool {
            ToolId::ClaudeCode => &mut self.claude,
            ToolId::Antigravity => &mut self.gemini,
            ToolId::Codex => &mut self.codex,
        }
    }

    /// The folder of a tool, and how it was found.
    pub fn folder(&self, tool: ToolId) -> (&Path, FolderSource) {
        let folder = match tool {
            ToolId::ClaudeCode => &self.claude,
            ToolId::Antigravity => &self.gemini,
            ToolId::Codex => &self.codex,
        };
        let source = self.moved.get(&tool).copied();
        (folder, source.unwrap_or(FolderSource::Default))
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

/// Where a path really is, with links resolved. On Windows this also evens out
/// letter case and slashes. The end of the path does not have to exist.
pub fn real_path(path: &Path) -> PathBuf {
    path.canonicalize()
        .unwrap_or_else(|_| match (path.parent(), path.file_name()) {
            (Some(parent), Some(name)) => real_path(parent).join(name),
            _ => path.to_path_buf(),
        })
}

/// `path` as seen from `start`, if its text alone says that it stays in there. Just
/// asking the disk about `//server/share` would already contact another computer.
pub fn below(start: &Path, path: &str) -> Option<PathBuf> {
    let mut found = start.to_path_buf();
    for part in Path::new(path).components() {
        match part {
            Component::Normal(name) => found.push(name),
            Component::CurDir => {}
            _ => return None,
        }
    }
    // A name like "Z:" replaces everything before it.
    found.starts_with(start).then_some(found)
}
