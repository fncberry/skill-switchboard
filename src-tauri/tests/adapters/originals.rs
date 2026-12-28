//! The copy of a settings file from before the app first changed it.

use std::fs;

use skill_switchboard_lib::adapters::{self, restore};
use skill_switchboard_lib::backups::{self, NO_ORIGINAL};
use skill_switchboard_lib::model::{ChangeError, ToolId};
use skill_switchboard_lib::safe_write::edit_settings;

use crate::home::FakeHome;

const TOOLS: [(ToolId, &str, &str, &str); 3] = [
    (
        ToolId::ClaudeCode,
        ".claude/settings.json",
        "original.json",
        "\u{feff}{\r\n  \"model\": \"fake\"\r\n}",
    ),
    (
        ToolId::Antigravity,
        ".gemini/config/skills.json",
        "original.json",
        "{\n  // mine\n  \"entries\": [],\n}\n",
    ),
    (
        ToolId::Codex,
        ".codex/config.toml",
        "original.toml",
        "# mine\nmodel = \"fake\" # fast\n",
    ),
];

fn home_with_a_skill() -> FakeHome {
    let home = FakeHome::new();
    home.skill(".agents/skills/a");
    home.link(".claude/skills/a", ".agents/skills/a");
    home.folder(".codex");
    home.folder(".gemini/config");
    home
}

/// The names in the backup folder that are not times.
fn originals(home: &FakeHome, settings: &str) -> Vec<String> {
    let folder = backups::folder_for(&home.places, &home.path(settings));
    let mut names: Vec<_> = fs::read_dir(folder)
        .into_iter()
        .flatten()
        .map(|entry| entry.unwrap().file_name().into_string().unwrap())
        .filter(|name| name.starts_with("original"))
        .collect();
    names.sort();
    names
}

fn original(home: &FakeHome, settings: &str, name: &str) -> String {
    let folder = backups::folder_for(&home.places, &home.path(settings));
    fs::read_to_string(folder.join(name)).unwrap()
}

#[test]
fn the_original_outlives_the_ten_newest_backups() {
    for (tool, settings, name, text) in TOOLS {
        let home = home_with_a_skill();
        home.write(settings, text);
        for step in 0..14 {
            home.switch(tool, "a", step % 2 == 1).unwrap();
            // Changes by the user in between are not the original either.
            let newer = format!("{}\n", home.read(settings));
            home.write(settings, &newer);
            assert_eq!(originals(&home, settings), [name], "{tool:?}");
            assert_eq!(original(&home, settings, name), text, "{tool:?}");
        }
        let folder = backups::folder_for(&home.places, &home.path(settings));
        assert_eq!(backups::list(&folder).len(), 10, "{tool:?}");
        assert_eq!(fs::read_dir(&folder).unwrap().count(), 11, "{tool:?}");
    }
}

#[test]
fn restoring_goes_to_the_last_backup_and_not_to_the_original() {
    for (tool, settings, name, text) in TOOLS {
        let home = home_with_a_skill();
        home.write(settings, text);
        home.switch(tool, "a", false).unwrap();
        let off = home.read(settings);
        let newer = format!("{off}\n");
        home.write(settings, &newer);
        home.switch(tool, "a", true).unwrap();

        restore(&home.places, tool).unwrap();
        assert_eq!(home.read(settings), newer, "{tool:?}");
        assert_eq!(original(&home, settings, name), text, "{tool:?}");

        // With only the original left there is nothing to restore.
        let folder = backups::folder_for(&home.places, &home.path(settings));
        for copy in backups::list(&folder) {
            fs::remove_file(copy).unwrap();
        }
        assert_eq!(home.report(tool).last_backup, None);
        assert_eq!(restore(&home.places, tool), Err(ChangeError::NoBackup));
    }
}

#[test]
fn a_file_the_app_made_is_never_called_the_original() {
    for (tool, settings, ..) in TOOLS {
        let home = home_with_a_skill();
        for on in [false, true, false] {
            home.switch(tool, "a", on).unwrap();
            assert_eq!(originals(&home, settings), [NO_ORIGINAL], "{tool:?}");
        }
    }
}

#[test]
fn a_change_that_failed_leaves_no_original() {
    let home = home_with_a_skill();
    let settings = ".codex/config.toml";
    let file = home.path(settings);
    home.write(settings, "a = 0\n");
    let mut count = 0..;
    let count = std::cell::RefCell::new(&mut count);
    let result = edit_settings(&home.places, &file, |text| {
        let next = count.borrow_mut().next().unwrap();
        fs::write(&file, format!("a = 1{next}\n")).unwrap();
        Ok(format!("{text}b = 1\n"))
    });
    assert_eq!(result, Err(ChangeError::ChangedMeanwhile));
    assert!(originals(&home, settings).is_empty());

    // The first change that works decides.
    let text = home.read(settings);
    home.switch(ToolId::Codex, "a", false).unwrap();
    assert_eq!(original(&home, settings, "original.toml"), text);
}

/// Windows does not replace a file that another program keeps open like this.
#[cfg(windows)]
#[test]
fn a_file_that_cannot_be_replaced_leaves_no_original() {
    use std::os::windows::fs::OpenOptionsExt;
    const SHARE_READ_AND_WRITE: u32 = 3;
    for (tool, settings, _, text) in TOOLS {
        let home = home_with_a_skill();
        home.write(settings, text);
        let open = fs::OpenOptions::new()
            .read(true)
            .share_mode(SHARE_READ_AND_WRITE)
            .open(home.path(settings))
            .unwrap();
        let refused = home.switch(tool, "a", false);
        assert!(matches!(refused, Err(ChangeError::Failed { .. })));
        assert_eq!(home.read(settings), text);
        assert!(originals(&home, settings).is_empty(), "{tool:?}");
        drop(open);
    }
}

#[test]
fn each_moved_folder_has_its_own_original() {
    let mut home = FakeHome::new();
    for place in ["one", "two"] {
        home.skill(&format!("{place}/skills/a"));
        home.write(&format!("{place}/config.toml"), &format!("# {place}\n"));
        home.start_with(&[("CODEX_HOME", &home.path(place).clone())]);
        home.switch(ToolId::Codex, "a", false).unwrap();
    }
    for place in ["one", "two"] {
        let kept = original(&home, &format!("{place}/config.toml"), "original.toml");
        assert_eq!(kept, format!("# {place}\n"));
    }
    assert!(adapters::overview(&home.places).test_home.is_none());
}
