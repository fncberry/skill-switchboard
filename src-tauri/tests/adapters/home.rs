use std::fs;
use std::path::{Path, PathBuf};

use skill_switchboard_lib::adapters;
use skill_switchboard_lib::folders::with_picked;
use skill_switchboard_lib::model::{
    ChangeError, ConfigError, Plugin, Refusal, Skill, ToolId, ToolReport,
};
use skill_switchboard_lib::paths::{Places, TEST_HOME_MARKER};
use skill_switchboard_lib::safe_write::{Edit, change_files};
use tempfile::TempDir;

pub struct FakeHome {
    pub places: Places,
    _folder: TempDir,
}

impl FakeHome {
    /// The path has a space and Korean letters, so every test covers those.
    pub fn new() -> Self {
        let folder = tempfile::tempdir().unwrap();
        let home = folder.path().join("가짜 home");
        fs::create_dir(&home).unwrap();
        fs::write(home.join(TEST_HOME_MARKER), "").unwrap();
        // Stands in for the home folder of the person running the tests.
        let real_home = folder.path().join("real home");
        fs::create_dir(&real_home).unwrap();
        FakeHome {
            places: Places::in_test_home(home, &real_home).unwrap(),
            _folder: folder,
        }
    }

    /// Starts like the installed app does, with these environment variables and the
    /// folders picked before. The
    /// app data is next to the home folder, so a snapshot does not show it.
    pub fn start_with(&mut self, variables: &[(&str, &Path)]) {
        let home = self.places.home.clone();
        let app_data = self.path("../app data");
        self.places = with_picked(Places::detect(home, app_data, |name| {
            let found = variables.iter().find(|(variable, _)| *variable == name);
            found.map(|(_, folder)| folder.as_os_str().to_owned())
        }));
    }

    /// A path in the home folder, or next to it if it starts with `../`.
    pub fn path(&self, inside: &str) -> PathBuf {
        let home = self.places.home.as_path();
        let (start, rest) = match inside.strip_prefix("../") {
            Some(rest) => (home.parent().unwrap(), rest),
            None => (home, inside),
        };
        rest.split('/')
            .fold(start.to_path_buf(), |path, part| path.join(part))
    }

    pub fn write(&self, inside: &str, text: &str) {
        let path = self.path(inside);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, text).unwrap();
    }

    pub fn folder(&self, inside: &str) {
        fs::create_dir_all(self.path(inside)).unwrap();
    }

    /// A valid skill. The name differs from the folder on purpose.
    pub fn skill(&self, folder: &str) {
        let name = format!("name-of-{}", folder.rsplit('/').next().unwrap());
        self.write(
            &format!("{folder}/SKILL.md"),
            &format!("---\nname: {name}\ndescription: A fake skill\n---\nBody\n"),
        );
    }

    /// A link from one folder to another: a junction on Windows, which needs no
    /// special rights, and a symbolic link elsewhere.
    pub fn link(&self, from: &str, to: &str) {
        let (from, to) = (self.path(from), self.path(to));
        fs::create_dir_all(from.parent().unwrap()).unwrap();
        #[cfg(windows)]
        junction::create(to, from).unwrap();
        #[cfg(unix)]
        std::os::unix::fs::symlink(to, from).unwrap();
    }

    /// Whether new files can be made in a folder. The ones in it can still be read.
    pub fn allow_new_files(&self, folder: &str, allowed: bool) {
        let folder = self.path(folder);
        #[cfg(windows)]
        {
            let everyone: &[&str] = match allowed {
                true => &["/remove:d", "*S-1-1-0"],
                false => &["/deny", "*S-1-1-0:(WD)"],
            };
            let mut icacls = std::process::Command::new("icacls");
            let done = icacls.arg(folder).args(everyone).output().unwrap();
            assert!(done.status.success(), "{done:?}");
        }
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mode = if allowed { 0o755 } else { 0o555 };
            fs::set_permissions(folder, fs::Permissions::from_mode(mode)).unwrap();
        }
    }

    pub fn report(&self, tool: ToolId) -> ToolReport {
        adapters::overview(&self.places)
            .tools
            .into_iter()
            .find(|report| report.tool == tool)
            .unwrap()
    }

    pub fn find(&self, tool: ToolId, folder: &str) -> Skill {
        let mut found = self.report(tool).skills;
        found.retain(|skill| skill.folder == folder);
        assert_eq!(found.len(), 1, "expected one row for {folder}");
        found.remove(0)
    }

    pub fn find_plugin(&self, tool: ToolId, name: &str) -> Plugin {
        let mut found = self.report(tool).plugins;
        found.retain(|plugin| plugin.name == name);
        assert_eq!(found.len(), 1, "expected one plugin called {name}");
        found.remove(0)
    }

    pub fn switch_plugin(&self, tool: ToolId, name: &str, on: bool) -> Result<(), ChangeError> {
        adapters::switch(&self.places, &self.find_plugin(tool, name).id, on)
    }

    /// What is wrong with the settings file of a tool. For tools with several of them, the
    /// first one that is broken.
    pub fn config_error(&self, tool: ToolId) -> Option<ConfigError> {
        self.report(tool).config_errors.into_iter().next()
    }

    /// Changes one file with this function, in the way the app does.
    pub fn edit(
        &self,
        file: &Path,
        new_text: impl Fn(&str) -> Result<String, ChangeError>,
    ) -> Result<(), ChangeError> {
        struct With<'a, F>(&'a Path, F);
        impl<F: Fn(&str) -> Result<String, ChangeError>> Edit for With<'_, F> {
            fn file(&self) -> &Path {
                self.0
            }
            fn new_text(&self, old: &str) -> Result<String, Refusal> {
                Ok(self.1(old)?)
            }
        }
        change_files(&self.places, &[&With(file, new_text)], &mut Vec::new())
            .map_err(|stopped| stopped.refusal.error)
    }

    pub fn read(&self, inside: &str) -> String {
        fs::read_to_string(self.path(inside)).unwrap()
    }

    pub fn switch(&self, tool: ToolId, folder: &str, on: bool) -> Result<(), ChangeError> {
        adapters::switch(&self.places, &self.find(tool, folder).id, on)
    }

    /// Every path below the home, with file contents and link targets.
    pub fn snapshot(&self) -> Vec<(PathBuf, String)> {
        self.snapshot_of("")
    }

    pub fn snapshot_of(&self, inside: &str) -> Vec<(PathBuf, String)> {
        fn visit(folder: &Path, into: &mut Vec<(PathBuf, String)>) {
            for entry in fs::read_dir(folder).unwrap() {
                let path = entry.unwrap().path();
                if let Ok(target) = fs::read_link(&path) {
                    into.push((path, format!("link to {}", target.display())));
                } else if path.is_dir() {
                    into.push((path.clone(), "folder".into()));
                    visit(&path, into);
                } else {
                    let text = fs::read_to_string(&path).unwrap();
                    into.push((path, text));
                }
            }
        }
        let mut found = Vec::new();
        visit(&self.path(inside), &mut found);
        found.sort();
        found
    }
}
