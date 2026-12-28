//! What must be true for every tool when a skill is switched.

use std::cell::Cell;
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

use skill_switchboard_lib::adapters;
use skill_switchboard_lib::backups;
use skill_switchboard_lib::model::{ChangeError, SkillState, ToolId};
use skill_switchboard_lib::safe_write::edit_settings;

use crate::home::FakeHome;

/// A tool, its settings file, and settings a user might have written.
const TOOLS: [(ToolId, &str, &str); 3] = [
    (
        ToolId::ClaudeCode,
        ".claude/settings.json",
        "{\n    \"model\": \"fake\",\n    \"skillOverrides\": {\n        \"other one\": \"off\"\n    },\n    \"env\": {}\n}\n",
    ),
    (
        ToolId::Antigravity,
        ".gemini/config/skills.json",
        "{\n  // my list\n  \"exclude\": [\n    \"other one\", // not now\n  ],\n  \"entries\": []\n}\n",
    ),
    (
        ToolId::Codex,
        ".codex/config.toml",
        "# my config\nmodel = \"fake\" # fast\n\n[[skills.config]]\nname = \"other\"\nenabled = false\n\n# servers\n[mcp_servers.fake]\ncommand = \"none\"\n",
    ),
];

/// One skill shared by all three tools, linked into Claude Code's folder.
fn home_with_a_shared_skill() -> FakeHome {
    let home = FakeHome::new();
    home.skill(".agents/skills/회의 정리");
    home.link(".claude/skills/회의 정리", ".agents/skills/회의 정리");
    home.folder(".codex");
    home.folder(".gemini/config");
    home
}

fn state(home: &FakeHome, tool: ToolId) -> SkillState {
    home.find(tool, "회의 정리").state
}

/// The snapshot without the files the app may change.
fn everything_else(home: &FakeHome, settings: &str) -> BTreeMap<PathBuf, String> {
    let mut found = BTreeMap::from_iter(home.snapshot());
    found
        .retain(|path, _| !path.starts_with(home.path("app-data")) && *path != home.path(settings));
    found
}

fn backups(home: &FakeHome, settings: &str) -> Vec<String> {
    backups::list(&backups::folder_for(&home.places, &home.path(settings)))
        .iter()
        .map(|file| fs::read_to_string(file).unwrap())
        .collect()
}

#[test]
fn off_and_on_again_brings_the_file_back_with_its_comments() {
    for (tool, settings, text) in TOOLS {
        for text in [text.to_string(), text.replace('\n', "\r\n")] {
            let home = home_with_a_shared_skill();
            home.write(settings, &text);

            home.switch(tool, "회의 정리", false).unwrap();
            assert_eq!(state(&home, tool), SkillState::Off, "{tool:?}");
            let off = home.read(settings);
            for line in text.lines().filter(|line| line.contains(['#', '/'])) {
                assert!(off.contains(line), "{tool:?} lost {line}");
            }

            home.switch(tool, "회의 정리", true).unwrap();
            assert_eq!(state(&home, tool), SkillState::On, "{tool:?}");
            assert_eq!(home.read(settings), text, "{tool:?}");
        }
    }
}

#[test]
fn a_missing_settings_file_is_created() {
    for (tool, settings, _) in TOOLS {
        let home = home_with_a_shared_skill();
        home.switch(tool, "회의 정리", false).unwrap();
        assert_eq!(state(&home, tool), SkillState::Off, "{tool:?}");
        home.switch(tool, "회의 정리", true).unwrap();
        assert_eq!(state(&home, tool), SkillState::On, "{tool:?}");
        assert!(["", "{}", "{}\n"].contains(&home.read(settings).as_str()));
    }
}

#[test]
fn a_broken_settings_file_is_never_touched() {
    for (tool, settings, _) in TOOLS {
        for broken in ["{ \"a\": ", "[a\nb = ", "{ \"a\": 1 \"b\": 2 }"] {
            let home = home_with_a_shared_skill();
            home.write(settings, broken);
            let before = home.snapshot();
            for on in [true, false] {
                let error = home.switch(tool, "회의 정리", on).unwrap_err();
                assert!(matches!(error, ChangeError::BrokenSettings(_)), "{error:?}");
            }
            assert_eq!(home.snapshot(), before, "{tool:?}");
        }
    }
}

#[test]
fn switching_in_one_tool_leaves_everything_else_alone() {
    for (tool, settings, text) in TOOLS {
        let home = home_with_a_shared_skill();
        for (_, settings, text) in TOOLS {
            home.write(settings, text);
        }
        home.write(settings, text);
        let before = everything_else(&home, settings);

        for on in [false, true, false] {
            home.switch(tool, "회의 정리", on).unwrap();
            // Links, original folders and the settings of the other tools.
            assert_eq!(everything_else(&home, settings), before, "{tool:?}");
            for (other, ..) in TOOLS {
                let expected = if other == tool && !on {
                    SkillState::Off
                } else {
                    SkillState::On
                };
                assert_eq!(state(&home, other), expected, "{other:?}");
            }
        }
    }
}

#[test]
fn asking_for_the_current_state_writes_nothing() {
    for (tool, settings, text) in TOOLS {
        let home = home_with_a_shared_skill();
        home.write(settings, text);
        let before = home.snapshot();
        home.switch(tool, "회의 정리", true).unwrap();
        assert_eq!(home.snapshot(), before, "{tool:?}");

        home.switch(tool, "회의 정리", false).unwrap();
        let before = home.snapshot();
        home.switch(tool, "회의 정리", false).unwrap();
        assert_eq!(home.snapshot(), before, "{tool:?}");
    }
}

#[test]
fn the_ten_newest_backups_are_kept_for_each_file() {
    let home = home_with_a_shared_skill();
    for (tool, settings, text) in TOOLS {
        home.write(settings, text);
        for step in 0..13 {
            let before = home.read(settings);
            home.switch(tool, "회의 정리", step % 2 == 1).unwrap();
            let kept = backups(&home, settings);
            assert_eq!(kept.len(), (step + 1).min(10), "{tool:?}");
            assert_eq!(kept.last(), Some(&before), "{tool:?}");
        }
    }
    for (_, settings, _) in TOOLS {
        assert_eq!(backups(&home, settings).len(), 10);
    }
}

#[test]
fn a_byte_order_mark_stays() {
    for (tool, settings, text) in TOOLS {
        let home = home_with_a_shared_skill();
        let text = format!("\u{feff}{text}");
        home.write(settings, &text);
        home.switch(tool, "회의 정리", false).unwrap();
        assert!(home.read(settings).starts_with('\u{feff}'));
        assert_eq!(state(&home, tool), SkillState::Off);
        home.switch(tool, "회의 정리", true).unwrap();
        assert_eq!(home.read(settings), text);
    }
}

#[test]
fn a_change_made_by_another_program_is_kept() {
    let home = home_with_a_shared_skill();
    home.write(".codex/config.toml", "a = 1\n");
    let file = home.path(".codex/config.toml");
    let first = Cell::new(true);
    edit_settings(&home.places, &file, |text| {
        if first.replace(false) {
            // Another program saves the file while we are working on it.
            fs::write(&file, "a = 1\nb = 2\n").unwrap();
        }
        Ok(format!("{text}c = 3\n"))
    })
    .unwrap();
    assert_eq!(home.read(".codex/config.toml"), "a = 1\nb = 2\nc = 3\n");
}

#[test]
fn a_file_another_program_creates_meanwhile_is_kept() {
    let home = home_with_a_shared_skill();
    let file = home.path(".codex/config.toml");
    let first = Cell::new(true);
    edit_settings(&home.places, &file, |text| {
        if first.replace(false) {
            fs::write(&file, "b = 2\n").unwrap();
        }
        Ok(format!("{text}c = 3\n"))
    })
    .unwrap();
    assert_eq!(home.read(".codex/config.toml"), "b = 2\nc = 3\n");
}

#[test]
fn it_gives_up_when_the_file_keeps_changing() {
    let home = home_with_a_shared_skill();
    home.write(".codex/config.toml", "a = 0\n");
    let file = home.path(".codex/config.toml");
    let count = Cell::new(0);
    let result = edit_settings(&home.places, &file, |text| {
        count.set(count.get() + 1);
        fs::write(&file, format!("a = {}\n", count.get())).unwrap();
        Ok(format!("{text}c = 3\n"))
    });
    assert_eq!(result, Err(ChangeError::ChangedMeanwhile));
    assert_eq!(
        home.read(".codex/config.toml"),
        format!("a = {}\n", count.get())
    );
    // No draft is left behind.
    assert_eq!(fs::read_dir(home.path(".codex")).unwrap().count(), 1);
}

#[test]
fn a_linked_settings_folder_stays_a_link() {
    let home = FakeHome::new();
    home.skill("dotfiles/claude/skills/a");
    home.write("dotfiles/claude/settings.json", "{}\n");
    home.link(".claude", "dotfiles/claude");
    home.switch(ToolId::ClaudeCode, "a", false).unwrap();
    assert!(fs::read_link(home.path(".claude")).is_ok());
    assert!(
        home.read("dotfiles/claude/settings.json")
            .contains("\"off\"")
    );
}

/// The protection of everything else on the computer.
#[test]
fn only_settings_files_can_be_written() {
    let home = home_with_a_shared_skill();
    for (_, settings, text) in TOOLS {
        home.write(settings, text);
    }
    home.write(".claude.json", "{}");
    home.write("../outside.json", "{}");
    let before = home.snapshot();
    for file in [
        ".claude.json",
        ".claude/settings.local.json",
        ".claude/skills/회의 정리/SKILL.md",
        ".claude/../.claude.json",
        ".claude/skills/../settings.json",
        ".agents/skills/회의 정리/SKILL.md",
        ".codex/auth.json",
        ".gemini/config/../settings.json",
        "app-data/state.json",
        "../outside.json",
    ] {
        let refused = edit_settings(&home.places, &home.path(file), |_| Ok("gone".into()));
        assert_eq!(refused, Err(ChangeError::NotAllowed), "{file}");
    }
    let relative = Path::new(".claude/settings.json");
    let refused = edit_settings(&home.places, relative, |_| Ok("gone".into()));
    assert_eq!(refused, Err(ChangeError::NotAllowed));
    assert_eq!(home.snapshot(), before);
    assert_eq!(home.read("../outside.json"), "{}");
}

#[test]
fn a_link_out_of_the_home_folder_is_refused_with_its_target() {
    let home = FakeHome::new();
    // Next to the fake home, so outside of it.
    home.skill("../outside/skills/a");
    home.write("../outside/settings.json", "{}");
    home.link(".claude", "../outside");
    let refused = home.switch(ToolId::ClaudeCode, "a", false).unwrap_err();
    let ChangeError::LeadsOutside { target } = refused else {
        panic!("{refused:?}");
    };
    assert!(target.ends_with("settings.json") && target.contains("outside"));
    assert!(!target.starts_with(r"\\?\"), "{target}");
    assert_eq!(home.read("../outside/settings.json"), "{}");

    // Also when the file itself does not exist yet.
    fs::remove_file(home.path("../outside/settings.json")).unwrap();
    let refused = home.switch(ToolId::ClaudeCode, "a", false);
    assert!(matches!(refused, Err(ChangeError::LeadsOutside { .. })));
    assert_eq!(fs::read_dir(home.path("../outside")).unwrap().count(), 1);
    assert!(!home.path("app-data").exists());
}

#[test]
fn a_link_out_of_the_app_folder_is_refused() {
    let home = home_with_a_shared_skill();
    home.write(".codex/config.toml", "a = 1\n");
    home.folder("../outside");
    home.link("app-data", "../outside");
    // The backup of the settings would end up somewhere else.
    home.link("app-data/backups", ".agents");
    let refused = home.switch(ToolId::Codex, "회의 정리", false);
    assert_eq!(refused, Err(ChangeError::NotAllowed));
    assert_eq!(home.read(".codex/config.toml"), "a = 1\n");
}

/// Making a link to a file needs special rights on Windows. Without them only the
/// links to folders above are tested there.
#[test]
fn a_linked_settings_file_stays_a_link() {
    let home = FakeHome::new();
    home.skill(".claude/skills/a");
    home.write("dotfiles/settings.json", "{}\n");
    home.write("../outside.json", "{}");
    let link = home.path(".claude/settings.json");
    if !link_file(&home.path("dotfiles/settings.json"), &link) {
        return;
    }
    home.switch(ToolId::ClaudeCode, "a", false).unwrap();
    assert!(link.is_symlink());
    assert!(home.read("dotfiles/settings.json").contains("\"off\""));

    fs::remove_file(&link).unwrap();
    link_file(&home.path("../outside.json"), &link);
    let refused = home.switch(ToolId::ClaudeCode, "a", false);
    assert!(matches!(refused, Err(ChangeError::LeadsOutside { .. })));
    assert_eq!(home.read("../outside.json"), "{}");

    // A link to nothing is not replaced by a file.
    fs::remove_file(home.path("../outside.json")).unwrap();
    let refused = home.switch(ToolId::ClaudeCode, "a", false);
    assert!(
        matches!(refused, Err(ChangeError::Failed { .. })),
        "{refused:?}"
    );
    assert!(link.is_symlink());
}

fn link_file(target: &Path, link: &Path) -> bool {
    #[cfg(windows)]
    return std::os::windows::fs::symlink_file(target, link).is_ok();
    #[cfg(unix)]
    return std::os::unix::fs::symlink(target, link).is_ok();
}

#[test]
fn read_only_and_unknown_skills_are_refused() {
    let home = home_with_a_shared_skill();
    home.skill(".claude/skills/synced/me/slides");
    home.skill(".claude/plugins/synced/me/tools/skills/review");
    home.skill(".codex/skills/.system/maker");
    home.skill(".gemini/skills/old");
    home.write(".codex/skills/silent/SKILL.md", "no frontmatter");
    let before = home.snapshot();
    for (tool, folder) in [
        (ToolId::ClaudeCode, "slides"),
        (ToolId::ClaudeCode, "review"),
        (ToolId::Codex, "maker"),
        (ToolId::Codex, "silent"),
        (ToolId::Antigravity, "old"),
    ] {
        let refused = home.switch(tool, folder, false);
        assert_eq!(refused, Err(ChangeError::ReadOnly), "{folder}");
    }
    let shared = home.path(".agents/skills/회의 정리");
    for id in [
        "",
        "claude-code/personal/missing",
        "claude-code/personal/../../settings.json",
        shared.to_str().unwrap(),
    ] {
        let refused = adapters::switch(&home.places, id, false);
        assert_eq!(refused, Err(ChangeError::NotFound), "{id}");
    }
    assert_eq!(home.snapshot(), before);
}
