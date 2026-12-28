//! Choices made in the settings screen: tool folders, the language and the theme.

use std::fs;

use skill_switchboard_lib::adapters;
use skill_switchboard_lib::folders;
use skill_switchboard_lib::memory;
use skill_switchboard_lib::model::{
    ChangeError, FolderError, FolderSource, Language, SkillState, Theme, ToolId,
};

use crate::home::FakeHome;

/// A tool, a file that belongs in its folder, and its settings file.
const TOOLS: [(ToolId, &str, &str); 3] = [
    (ToolId::ClaudeCode, "settings.json", "settings.json"),
    (
        ToolId::Antigravity,
        "config/skills/b/SKILL.md",
        "config/skills.json",
    ),
    (ToolId::Codex, "config.toml", "config.toml"),
];

const PLACES: [&str; 2] = ["work/ai 설정", "../옮긴 폴더"];

fn home_with_a_moved_tool(tool: ToolId, place: &str, belongs: &str) -> FakeHome {
    let mut home = FakeHome::new();
    let skills = match tool {
        ToolId::Antigravity => "config/skills",
        _ => "skills",
    };
    home.write(&format!("{place}/{belongs}"), "");
    home.skill(&format!("{place}/{skills}/a"));
    home.start_with(&[]);
    home
}

fn pick(home: &FakeHome, tool: ToolId, place: &str) -> Result<(), FolderError> {
    folders::pick(&home.places, tool, &home.path(place))
}

#[test]
fn a_picked_folder_is_read_and_changed_until_it_is_forgotten() {
    for (tool, belongs, settings) in TOOLS {
        for place in PLACES {
            let mut home = home_with_a_moved_tool(tool, place, belongs);
            assert!(!home.report(tool).installed);

            pick(&home, tool, place).unwrap();
            home.start_with(&[]);
            let report = home.report(tool);
            assert!(report.installed, "{tool:?} {place}");
            assert_eq!(report.folder_source, FolderSource::Picked);
            assert_eq!(report.folder, home.places.display(&home.path(place)));
            home.switch(tool, "a", false).unwrap();
            assert_eq!(home.find(tool, "a").state, SkillState::Off);
            assert!(home.read(&format!("{place}/{settings}")).contains('a'));

            folders::forget(&home.places, tool).unwrap();
            home.start_with(&[]);
            let report = home.report(tool);
            assert!(!report.installed);
            assert_eq!(report.folder_source, FolderSource::Default);
        }
    }
}

#[test]
fn a_picked_folder_comes_before_an_environment_variable() {
    let mut home = FakeHome::new();
    home.write("one/config.toml", "");
    home.write("two/config.toml", "");
    let variable = home.path("one");
    home.start_with(&[("CODEX_HOME", &variable)]);
    assert_eq!(home.places.codex, variable);
    let source = |home: &FakeHome| home.report(ToolId::Codex).folder_source;
    assert_eq!(source(&home), FolderSource::Variable);

    pick(&home, ToolId::Codex, "two").unwrap();
    home.start_with(&[("CODEX_HOME", &variable)]);
    assert_eq!(home.places.codex, home.path("two"));
    assert_eq!(source(&home), FolderSource::Picked);
    // The other tools stay where they were.
    let claude = home.report(ToolId::ClaudeCode);
    assert_eq!(claude.folder_source, FolderSource::Default);
}

#[test]
fn a_folder_of_something_else_is_refused() {
    let home = FakeHome::new();
    home.folder("photos/2026");
    home.folder(".claude");
    let before = home.snapshot();
    for (tool, ..) in TOOLS {
        for place in ["photos", "missing"] {
            let refused = pick(&home, tool, place);
            assert!(
                matches!(&refused, Err(FolderError::WrongFolder { contents }) if !contents.is_empty()),
                "{tool:?} {refused:?}"
            );
        }
    }
    assert_eq!(home.snapshot(), before);
}

/// Someone who tries the demo could pick their real folder in the dialog.
#[test]
fn a_test_home_never_leads_to_real_settings() {
    let mut home = FakeHome::new();
    home.write("../real home/.codex/config.toml", "# real\n");
    home.skill("../real home/.codex/skills/a");
    home.link("shortcut", "../real home/.codex");
    for place in ["../real home/.codex", "shortcut"] {
        let refused = pick(&home, ToolId::Codex, place);
        assert_eq!(refused, Err(FolderError::OutsideTestHome), "{place}");
    }

    // Not even when it is already in the app's own file.
    let real = home.path("../real home/.codex");
    memory::change(&home.places, |memory| {
        let folder = real.to_str().unwrap().to_string();
        memory.folders.insert(ToolId::Codex, folder);
    })
    .unwrap();
    home.places = folders::with_picked(home.places.clone());
    assert_eq!(home.places.codex, home.path(".codex"));

    // And if it got that far, nothing would be written.
    let picked = FolderSource::Picked;
    home.places.move_folder(ToolId::Codex, real, picked);
    let refused = home.switch(ToolId::Codex, "a", false);
    assert!(matches!(refused, Err(ChangeError::LeadsOutside { .. })));
    assert_eq!(home.read("../real home/.codex/config.toml"), "# real\n");
}

#[test]
fn a_picked_folder_may_not_lead_out_of_the_home_folder_through_a_link() {
    let mut home = FakeHome::new();
    home.write("../outside/config.toml", "# theirs\n");
    home.skill("../outside/skills/a");
    home.link("shortcut", "../outside");
    home.start_with(&[]);
    pick(&home, ToolId::Codex, "shortcut").unwrap();
    home.start_with(&[]);
    let refused = home.switch(ToolId::Codex, "a", false);
    assert!(matches!(refused, Err(ChangeError::LeadsOutside { .. })));
    assert_eq!(home.read("../outside/config.toml"), "# theirs\n");
}

#[test]
fn a_picked_folder_that_is_gone_is_not_an_error() {
    let mut home = home_with_a_moved_tool(ToolId::Codex, "work", "config.toml");
    pick(&home, ToolId::Codex, "work").unwrap();
    std::fs::rename(home.path("work"), home.path("elsewhere")).unwrap();
    home.start_with(&[]);
    let report = home.report(ToolId::Codex);
    assert!(!report.installed);
    assert_eq!(report.folder_source, FolderSource::Picked);
    assert_eq!(report.config_error, None);
}

#[test]
fn the_language_is_remembered_next_to_everything_else() {
    let home = FakeHome::new();
    home.skill(".claude/skills/a");
    let partly = r#"{"skillOverrides":{"a":"name-only"}}"#;
    home.write(".claude/settings.json", partly);
    home.write("work/config.toml", "");
    assert_eq!(adapters::overview(&home.places).language, None);

    home.switch(ToolId::ClaudeCode, "a", false).unwrap();
    pick(&home, ToolId::Codex, "work").unwrap();
    let choose = |language| memory::change(&home.places, |memory| memory.language = language);
    choose(Some(Language::En)).unwrap();
    assert_eq!(
        adapters::overview(&home.places).language,
        Some(Language::En)
    );
    assert_eq!(memory::load(&home.places).folders.len(), 1);
    home.switch(ToolId::ClaudeCode, "a", true).unwrap();
    let state = home.find(ToolId::ClaudeCode, "a").state;
    assert_eq!(state, SkillState::Partial);

    choose(None).unwrap();
    assert_eq!(adapters::overview(&home.places).language, None);
}

#[test]
fn the_theme_is_remembered_next_to_everything_else() {
    let home = FakeHome::new();
    let state = home.path("app-data/state.json");
    let theme = || adapters::overview(&home.places).theme;
    let choose = |theme| memory::change(&home.places, |memory| memory.theme = theme);
    assert_eq!(theme(), Theme::Modern);

    // Written before there were themes.
    home.write("app-data/state.json", r#"{"language":"en"}"#);
    assert_eq!(theme(), Theme::Modern);
    choose(Theme::Nord).unwrap();
    assert_eq!(theme(), Theme::Nord);
    let text = fs::read_to_string(&state).unwrap();
    assert!(text.contains(r#""theme": "nord""#), "{text}");
    assert_eq!(memory::load(&home.places).language, Some(Language::En));

    choose(Theme::Modern).unwrap();
    assert_eq!(theme(), Theme::Modern);
    assert_eq!(memory::load(&home.places).language, Some(Language::En));
}

#[test]
fn every_theme_of_the_settings_screen_can_be_saved() {
    let window = include_str!("../../../src/api.ts");
    let (_, rest) = window.split_once("THEMES = [").unwrap();
    let (list, _) = rest.split_once(']').unwrap();
    let names: Vec<&str> = list.split('"').skip(1).step_by(2).collect();
    assert_eq!(names.len(), 7);
    for name in names {
        // This is also how the command `set_theme` reads it.
        let theme: Theme = serde_json::from_value(name.into()).unwrap();
        assert_eq!(serde_json::to_value(theme).unwrap(), name);
    }
}

#[test]
fn a_choice_from_another_version_does_not_forget_the_other_choices() {
    let home = FakeHome::new();
    for theme in [r#""sunset""#, "null", "5", r#"{"light":"ink"}"#] {
        let text = r#"{"language":"ko","theme":THEME,"folders":{"codex":"/moved"}}"#;
        home.write("app-data/state.json", &text.replace("THEME", theme));
        let memory = memory::load(&home.places);
        assert!(memory.theme == Theme::Modern, "{theme}");
        assert!(memory.language == Some(Language::Ko), "{theme}");
        assert_eq!(memory.folders.len(), 1, "{theme}");
    }
    let text = r#"{"language":"fr","theme":"nord","folders":{"codex":"/moved"}}"#;
    home.write("app-data/state.json", text);
    let memory = memory::load(&home.places);
    assert!(memory.language.is_none() && memory.theme == Theme::Nord);
    assert_eq!(memory.folders.len(), 1);
}

#[test]
fn a_damaged_state_file_only_forgets_the_choices() {
    let home = FakeHome::new();
    home.skill(".claude/skills/a");
    home.write("app-data/state.json", "{ broken");
    let places = folders::with_picked(home.places.clone());
    assert_eq!(places.claude, home.path(".claude"));
    assert_eq!(adapters::overview(&places).language, None);
    assert_eq!(adapters::overview(&places).theme, Theme::Modern);
    home.switch(ToolId::ClaudeCode, "a", false).unwrap();
}
