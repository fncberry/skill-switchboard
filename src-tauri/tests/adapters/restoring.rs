//! Going back to the last backup.

use std::fs;

use skill_switchboard_lib::adapters::{self, restore};
use skill_switchboard_lib::backups;
use skill_switchboard_lib::model::{ChangeError, SkillState, ToolId};

use crate::home::FakeHome;

const TOOLS: [(ToolId, &str, &str); 3] = [
    (
        ToolId::ClaudeCode,
        ".claude/settings.json",
        "\u{feff}{\r\n  \"model\": \"fake\"\r\n}",
    ),
    (
        ToolId::Antigravity,
        ".gemini/config/skills.json",
        "{\n  // mine\n  \"entries\": [],\n}\n",
    ),
    (
        ToolId::Codex,
        ".codex/config.toml",
        "# mine\nmodel = \"fake\" # fast\n",
    ),
];

fn home_with_a_skill() -> FakeHome {
    let home = FakeHome::new();
    home.skill(".agents/skills/a");
    home.link(".claude/skills/a", ".agents/skills/a");
    for (_, settings, text) in TOOLS {
        home.write(settings, text);
    }
    home
}

fn last_backup(home: &FakeHome, tool: ToolId) -> Option<String> {
    home.report(tool).last_backup.map(|backup| backup.time)
}

#[test]
fn the_last_version_comes_back_byte_for_byte() {
    for (tool, settings, text) in TOOLS {
        let home = home_with_a_skill();
        assert_eq!(last_backup(&home, tool), None);
        assert_eq!(restore(&home.places, tool), Err(ChangeError::NoBackup));

        home.switch(tool, "a", false).unwrap();
        let off = home.read(settings);
        assert!(last_backup(&home, tool).unwrap().ends_with('Z'));

        restore(&home.places, tool).unwrap();
        assert_eq!(home.read(settings), text, "{tool:?}");
        assert_eq!(home.find(tool, "a").state, SkillState::On);

        // The version before that was backed up, so restoring can be undone.
        restore(&home.places, tool).unwrap();
        assert_eq!(home.read(settings), off, "{tool:?}");
        assert_eq!(home.find(tool, "a").state, SkillState::Off);
    }
}

#[test]
fn changes_made_since_the_backup_are_backed_up_too() {
    let home = home_with_a_skill();
    let (tool, settings, text) = TOOLS[2];
    home.switch(tool, "a", false).unwrap();
    let newer = format!("{}\n[tui]\ntheme = \"fake\"\n", home.read(settings));
    home.write(settings, &newer);

    restore(&home.places, tool).unwrap();
    assert_eq!(home.read(settings), text);
    restore(&home.places, tool).unwrap();
    assert_eq!(home.read(settings), newer);
}

#[test]
fn restoring_leaves_the_other_tools_alone() {
    let home = home_with_a_skill();
    for (tool, ..) in TOOLS {
        home.switch(tool, "a", false).unwrap();
    }
    let others = [home.read(TOOLS[1].1), home.read(TOOLS[2].1)];
    restore(&home.places, ToolId::ClaudeCode).unwrap();
    assert_eq!([home.read(TOOLS[1].1), home.read(TOOLS[2].1)], others);
}

#[test]
fn a_deleted_settings_file_can_be_brought_back() {
    for (tool, settings, _) in TOOLS {
        let home = home_with_a_skill();
        home.switch(tool, "a", false).unwrap();
        home.switch(tool, "a", true).unwrap();
        fs::remove_file(home.path(settings)).unwrap();
        restore(&home.places, tool).unwrap();
        assert_eq!(home.find(tool, "a").state, SkillState::Off, "{tool:?}");
    }
}

#[test]
fn a_broken_settings_file_is_not_replaced() {
    for (tool, settings, _) in TOOLS {
        let home = home_with_a_skill();
        home.switch(tool, "a", false).unwrap();
        home.write(settings, "{ broken");
        let before = home.snapshot();
        let refused = restore(&home.places, tool);
        assert!(matches!(refused, Err(ChangeError::BrokenSettings(_))));
        assert_eq!(home.snapshot(), before);
    }
}

#[test]
fn a_backup_that_brings_nothing_back_is_skipped() {
    let home = home_with_a_skill();
    let (tool, settings, text) = TOOLS[2];
    home.switch(tool, "a", false).unwrap();
    let folder = backups::folder_for(&home.places, &home.path(settings));
    let first = last_backup(&home, tool);
    // Same as the current file, damaged, and something the user put there.
    fs::write(
        folder.join("2999-01-01T00-00-00.000000Z.toml"),
        home.read(settings),
    )
    .unwrap();
    fs::write(folder.join("2999-01-02T00-00-00.000000Z.toml"), "[broken").unwrap();
    fs::write(folder.join("my own copy.toml"), "mine = true").unwrap();
    assert_eq!(last_backup(&home, tool), first);
    restore(&home.places, tool).unwrap();
    assert_eq!(home.read(settings), text);
}

#[test]
fn files_the_user_keeps_with_the_backups_are_never_deleted() {
    let home = home_with_a_skill();
    let (tool, settings, _) = TOOLS[0];
    home.switch(tool, "a", false).unwrap();
    let folder = backups::folder_for(&home.places, &home.path(settings));
    for name in ["0 mine.json", "zz.json", "2000-01-01T00-00-00.json"] {
        fs::write(folder.join(name), "mine").unwrap();
    }
    for step in 0..14 {
        home.switch(tool, "a", step % 2 == 0).unwrap();
    }
    // The ten newest, the original, and these three.
    assert_eq!(fs::read_dir(&folder).unwrap().count(), 10 + 1 + 3);
}

/// Restoring can switch a skill off. The app must still know what it was before.
#[test]
fn a_partly_on_skill_survives_restoring() {
    let home = home_with_a_skill();
    let partly = "{\n  \"skillOverrides\": {\n    \"a\": \"name-only\"\n  }\n}\n";
    home.write(".claude/settings.json", partly);
    let tool = ToolId::ClaudeCode;
    home.switch(tool, "a", false).unwrap();
    home.switch(tool, "a", true).unwrap();
    restore(&home.places, tool).unwrap();
    assert_eq!(home.find(tool, "a").state, SkillState::Off);
    home.switch(tool, "a", true).unwrap();
    assert_eq!(home.read(".claude/settings.json"), partly);
}

#[test]
fn a_link_out_of_the_home_folder_stops_restoring_too() {
    let home = FakeHome::new();
    home.skill("../outside/skills/a");
    home.write("../outside/settings.json", "{}");
    home.link(".claude", "../outside");
    let folder = backups::folder_for(&home.places, &home.path(".claude/settings.json"));
    fs::create_dir_all(&folder).unwrap();
    fs::write(folder.join("2026-01-01T00-00-00.000000Z.json"), "{\"x\":1}").unwrap();
    let refused = adapters::restore(&home.places, ToolId::ClaudeCode);
    assert!(matches!(refused, Err(ChangeError::LeadsOutside { .. })));
    assert_eq!(home.read("../outside/settings.json"), "{}");
}
