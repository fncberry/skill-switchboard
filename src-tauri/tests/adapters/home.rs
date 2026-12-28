use std::fs;
use std::path::{Path, PathBuf};

use skill_switchboard_lib::adapters;
use skill_switchboard_lib::model::{Skill, SwitchError, ToolId, ToolReport};
use skill_switchboard_lib::paths::{Places, TEST_HOME_MARKER};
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
            places: Places::in_test_home(home, &real_home),
            _folder: folder,
        }
    }

    pub fn path(&self, inside: &str) -> PathBuf {
        inside
            .split('/')
            .fold(self.places.home.clone(), |path, part| path.join(part))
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

    pub fn read(&self, inside: &str) -> String {
        fs::read_to_string(self.path(inside)).unwrap()
    }

    pub fn switch(&self, tool: ToolId, folder: &str, on: bool) -> Result<(), SwitchError> {
        adapters::switch(&self.places, &self.find(tool, folder).id, on)
    }

    /// Every path below the home, with file contents and link targets.
    pub fn snapshot(&self) -> Vec<(PathBuf, String)> {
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
        visit(&self.places.home, &mut found);
        found.sort();
        found
    }
}
