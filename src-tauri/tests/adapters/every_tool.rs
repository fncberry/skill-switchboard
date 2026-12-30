use std::ffi::OsString;
use std::path::PathBuf;

use skill_switchboard_lib::adapters;
use skill_switchboard_lib::model::{SkillState, Source, ToolId};
use skill_switchboard_lib::paths::Places;

use crate::home::FakeHome;

const TOOLS: [ToolId; 3] = [ToolId::ClaudeCode, ToolId::Codex, ToolId::Antigravity];

#[test]
fn the_tools_are_always_in_the_same_order() {
    let home = FakeHome::new();
    let tools = adapters::overview(&home.places).tools;
    assert_eq!(
        tools.iter().map(|report| report.tool).collect::<Vec<_>>(),
        TOOLS
    );
    // Presets are sorted by this.
    assert!(TOOLS.is_sorted());
}

#[test]
fn a_missing_tool_is_not_an_error() {
    let home = FakeHome::new();
    // Shared skills and a Gemini CLI folder do not mean that a tool is installed.
    home.skill(".agents/skills/shared");
    home.folder(".gemini/tmp");
    for report in adapters::overview(&home.places).tools {
        assert!(!report.installed, "{:?}", report.tool);
        assert!(report.skills.is_empty());
        assert_eq!(report.config_errors, []);
    }
}

#[test]
fn an_installed_tool_without_skills_has_an_empty_list() {
    let home = FakeHome::new();
    home.folder(".claude/skills");
    home.folder(".codex");
    home.folder(".gemini/config");
    for report in adapters::overview(&home.places).tools {
        assert!(report.installed, "{:?}", report.tool);
        assert!(report.skills.is_empty());
        assert_eq!(report.config_errors, []);
    }
}

#[test]
fn a_shared_skill_can_be_off_in_one_tool_and_on_in_the_others() {
    let home = FakeHome::new();
    home.skill(".agents/skills/tidy");
    home.link(".claude/skills/tidy", ".agents/skills/tidy");
    home.folder(".codex");
    home.write(".gemini/config/skills.json", r#"{"exclude": ["tidy"]}"#);

    let states = TOOLS.map(|tool| home.find(tool, "tidy").state);
    assert_eq!(states, [SkillState::On, SkillState::On, SkillState::Off]);
    for tool in TOOLS {
        assert_eq!(home.find(tool, "tidy").source, Source::Shared, "{tool:?}");
    }
}

#[test]
fn a_link_to_somewhere_else_is_listed_but_not_shared() {
    let home = FakeHome::new();
    home.skill("projects/my skill");
    home.link(".claude/skills/my skill", "projects/my skill");
    let skill = home.find(ToolId::ClaudeCode, "my skill");
    assert_eq!(skill.source, Source::Personal);
    assert_eq!(skill.name, "name-of-my skill");
}

#[test]
fn a_broken_link_is_skipped() {
    let home = FakeHome::new();
    home.skill("gone");
    home.link(".claude/skills/gone", "gone");
    std::fs::remove_dir_all(home.path("gone")).unwrap();
    assert!(home.report(ToolId::ClaudeCode).skills.is_empty());
}

#[test]
fn listing_changes_nothing_on_disk() {
    let home = FakeHome::new();
    home.skill(".agents/skills/tidy");
    home.link(".claude/skills/tidy", ".agents/skills/tidy");
    home.write(
        ".claude/settings.json",
        r#"{"skillOverrides":{"tidy":"off"}}"#,
    );
    home.write(".codex/config.toml", "# keep me\nmodel = \"fake\"\n");
    home.write(".gemini/config/skills.json", "{ broken");

    let before = home.snapshot();
    adapters::overview(&home.places);
    assert_eq!(home.snapshot(), before);
}

#[test]
fn environment_variables_move_the_folders() {
    let env = |name: &str| match name {
        "CLAUDE_CONFIG_DIR" => Some(OsString::from("elsewhere/claude")),
        "CODEX_HOME" => Some(OsString::new()),
        _ => None,
    };
    let places = Places::detect("home".into(), "app data".into(), env);
    assert_eq!(places.claude, PathBuf::from("elsewhere/claude"));
    // An empty variable counts as not set.
    assert_eq!(places.codex, PathBuf::from("home").join(".codex"));
}

#[test]
fn locations_are_shortened_to_the_home_folder() {
    let home = FakeHome::new();
    home.skill(".claude/skills/한글 스킬");
    let skill = home.find(ToolId::ClaudeCode, "한글 스킬");
    let shown = skill.locations[0].replace('\\', "/");
    assert_eq!(shown, "~/.claude/skills/한글 스킬");
}

/// The window compares these to find skills that only share their folder name.
#[test]
fn skills_with_the_same_text_have_the_same_version() {
    let home = FakeHome::new();
    home.folder(".gemini/config");
    let text = "---\nname: a\ndescription: One\n---\nBody\n";
    let versions = |tool| home.find(tool, "a").versions;
    home.write(".agents/skills/a/SKILL.md", text);
    home.link(".claude/skills/linked", ".agents/skills/a");
    home.write(".codex/skills/copy/SKILL.md", &text.replace('\n', "\r\n"));
    let same = versions(ToolId::Antigravity);
    assert_eq!(same.len(), 1);
    assert_eq!(home.find(ToolId::ClaudeCode, "linked").versions, same);
    assert_eq!(home.find(ToolId::Codex, "copy").versions, same);

    // One row of Antigravity can stand for two folders.
    home.write(".gemini/config/skills/a/SKILL.md", text);
    assert_eq!(versions(ToolId::Antigravity), same);
    home.write(
        ".gemini/config/skills/a/SKILL.md",
        &text.replace("Body", "Other"),
    );
    assert_eq!(versions(ToolId::Antigravity).len(), 2);
    assert!(versions(ToolId::Antigravity).contains(&same[0]));
}
