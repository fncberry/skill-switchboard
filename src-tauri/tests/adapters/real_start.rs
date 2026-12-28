//! The app as it starts for a user, still in a made-up home: folders moved with
//! environment variables, and what counts as a test home.

use std::fs;
use std::path::Path;

use skill_switchboard_lib::adapters;
use skill_switchboard_lib::backups;
use skill_switchboard_lib::model::{ChangeError, SkillState, ToolId};
use skill_switchboard_lib::paths::{Places, TEST_HOME_MARKER};

use crate::home::FakeHome;

/// A variable, the tool it moves, and the settings file in the moved folder.
const MOVED: [(&str, ToolId, &str, &str); 2] = [
    (
        "CLAUDE_CONFIG_DIR",
        ToolId::ClaudeCode,
        "settings.json",
        "{\n  \"env\": {\n    \"FAKE\": \"1\"\n  }\n}\n",
    ),
    (
        "CODEX_HOME",
        ToolId::Codex,
        "config.toml",
        "# mine\nmodel = \"fake\"\n",
    ),
];

/// Outside and inside the home folder.
const PLACES: [&str; 2] = ["../옮긴 폴더", "work/ai 설정"];

#[test]
fn settings_are_switched_in_the_normal_folders() {
    let mut home = FakeHome::new();
    home.skill(".agents/skills/a");
    home.link(".claude/skills/a", ".agents/skills/a");
    home.folder(".codex");
    home.folder(".gemini/config");
    home.start_with(&[]);
    assert_eq!(adapters::overview(&home.places).test_home, None);
    for tool in [ToolId::ClaudeCode, ToolId::Antigravity, ToolId::Codex] {
        home.switch(tool, "a", false).unwrap();
        assert_eq!(home.find(tool, "a").state, SkillState::Off, "{tool:?}");
        home.switch(tool, "a", true).unwrap();
        assert_eq!(home.find(tool, "a").state, SkillState::On, "{tool:?}");
    }
}

#[test]
fn a_moved_folder_is_changed_and_the_normal_one_is_not() {
    for (variable, tool, settings, text) in MOVED {
        for place in PLACES {
            let mut home = FakeHome::new();
            // The normal folder is there as well, with a skill of the same name.
            for folder in [".claude", ".codex", place] {
                home.skill(&format!("{folder}/skills/a"));
                home.write(&format!("{folder}/{settings}"), text);
            }
            home.start_with(&[(variable, &home.path(place).clone())]);
            let moved = format!("{place}/{settings}");
            let normal = [home.snapshot_of(".claude"), home.snapshot_of(".codex")];

            home.switch(tool, "a", false).unwrap();
            assert_eq!(home.find(tool, "a").state, SkillState::Off, "{place}");
            assert_ne!(home.read(&moved), text);
            let copies = backups::list(&backups::folder_for(&home.places, &home.path(&moved)));
            assert_eq!(fs::read_to_string(&copies[0]).unwrap(), text);

            home.switch(tool, "a", true).unwrap();
            assert_eq!(home.read(&moved), text);
            adapters::restore(&home.places, tool).unwrap();
            assert_eq!(home.find(tool, "a").state, SkillState::Off, "{place}");
            assert_eq!(
                [home.snapshot_of(".claude"), home.snapshot_of(".codex")],
                normal
            );
        }
    }
}

#[test]
fn a_broken_file_in_a_moved_folder_is_never_touched() {
    for (variable, tool, settings, _) in MOVED {
        for place in PLACES {
            let mut home = FakeHome::new();
            home.skill(&format!("{place}/skills/a"));
            home.write(&format!("{place}/{settings}"), "{ broken");
            home.start_with(&[(variable, &home.path(place).clone())]);
            let refused = home.switch(tool, "a", false);
            assert!(matches!(refused, Err(ChangeError::BrokenSettings(_))));
            assert_eq!(home.read(&format!("{place}/{settings}")), "{ broken");
            assert!(!home.path("../app data").exists());
        }
    }
}

#[test]
fn a_moved_folder_may_not_lead_out_of_the_home_folder() {
    for (variable, tool, settings, text) in MOVED {
        let mut home = FakeHome::new();
        home.skill("../outside/deep/skills/a");
        home.write(&format!("../outside/deep/{settings}"), text);
        home.link("work", "../outside");
        // The link can be the folder itself or one above it.
        home.link("direct", "../outside/deep");
        for place in ["work/deep", "direct"] {
            home.start_with(&[(variable, &home.path(place).clone())]);
            let refused = home.switch(tool, "a", false);
            assert!(
                matches!(refused, Err(ChangeError::LeadsOutside { .. })),
                "{place}: {refused:?}"
            );
        }
        assert_eq!(home.read(&format!("../outside/deep/{settings}")), text);
        assert!(!home.path("../app data").exists());
    }
}

#[test]
fn a_moved_folder_can_be_reached_through_a_link_outside_the_home_folder() {
    // Such as /tmp on a Mac, which is a link itself.
    for (variable, tool, settings, text) in MOVED {
        let mut home = FakeHome::new();
        home.skill("../disk/deep/skills/a");
        home.write(&format!("../disk/deep/{settings}"), text);
        home.link("../shortcut", "../disk");
        home.start_with(&[(variable, &home.path("../shortcut/deep").clone())]);
        home.switch(tool, "a", false).unwrap();
        assert_eq!(home.find(tool, "a").state, SkillState::Off);
        assert!(home.path("../shortcut").is_symlink() || cfg!(windows));
        assert_ne!(home.read(&format!("../disk/deep/{settings}")), text);
    }
}

#[test]
fn a_relative_folder_is_not_changed() {
    let mut home = FakeHome::new();
    home.start_with(&[("CODEX_HOME", Path::new("src"))]);
    let skill = home.places.codex.join("config.toml");
    let refused =
        skill_switchboard_lib::safe_write::edit_settings(&home.places, &skill, |_| Ok("x".into()));
    assert_eq!(refused, Err(ChangeError::NotAllowed));
}

#[test]
fn folders_with_similar_names_have_their_own_backups() {
    let home = FakeHome::new();
    let folder = |file| backups::folder_for(&home.places, &home.path(file));
    assert_ne!(
        folder("../a/b_c/settings.json"),
        folder("../a_b/c/settings.json")
    );
    assert_ne!(
        folder("../.claude/settings.json"),
        folder(".claude/settings.json")
    );
}

/// The window must never say "test mode" for real settings.
#[test]
fn only_a_marked_folder_is_a_test_home() {
    let home = FakeHome::new();
    let folder = home.places.home.clone();
    let real = home.path("../real home");
    let is_test = |home: &Path, real: &Path| Places::in_test_home(home.into(), real).is_some();
    assert!(is_test(&folder, &real));
    assert!(!is_test(&folder, &folder), "the real home");
    home.folder("user");
    assert!(!is_test(&folder, &home.path("user")), "above the real home");
    assert!(
        !is_test(&folder, &home.path("missing")),
        "unknown real home"
    );
    fs::remove_file(folder.join(TEST_HOME_MARKER)).unwrap();
    assert!(!is_test(&folder, &real), "no marker");
}
