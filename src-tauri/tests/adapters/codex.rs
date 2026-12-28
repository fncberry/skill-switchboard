use skill_switchboard_lib::model::{Problem, ReadOnly, SkillState, Source, ToolId};

use crate::home::FakeHome;

const TOOL: ToolId = ToolId::Codex;

/// One `[[skills.config]]` entry. Single quotes keep Windows paths as they are.
fn rule(selector: &str, value: &str, enabled: bool) -> String {
    format!("[[skills.config]]\n{selector} = '{value}'\nenabled = {enabled}\n\n")
}

fn skill_md(home: &FakeHome, folder: &str) -> String {
    home.path(&format!("{folder}/SKILL.md"))
        .display()
        .to_string()
}

#[test]
fn a_path_rule_switches_one_skill_off() {
    let home = FakeHome::new();
    home.skill(".agents/skills/a");
    home.skill(".codex/skills/b");
    home.write(
        ".codex/config.toml",
        &rule("path", &skill_md(&home, ".agents/skills/a"), false),
    );

    let a = home.find(TOOL, "a");
    assert_eq!((a.state, a.source), (SkillState::Off, Source::Shared));
    let b = home.find(TOOL, "b");
    assert_eq!((b.state, b.source), (SkillState::On, Source::Personal));
}

#[test]
fn the_last_matching_rule_wins() {
    let home = FakeHome::new();
    home.skill(".codex/skills/a");
    let path = skill_md(&home, ".codex/skills/a");
    let cases = [
        (
            rule("path", &path, false) + &rule("name", "name-of-a", true),
            SkillState::On,
        ),
        (
            rule("name", "name-of-a", false) + &rule("path", &path, true),
            SkillState::On,
        ),
        (
            rule("path", &path, true) + &rule("name", "name-of-a", false),
            SkillState::Off,
        ),
        (
            rule("path", &path, true) + &rule("path", &path, false),
            SkillState::Off,
        ),
        // Names are matched against SKILL.md, not against the folder.
        (rule("name", "a", false), SkillState::On),
    ];
    for (config, expected) in cases {
        home.write(".codex/config.toml", &config);
        assert_eq!(home.find(TOOL, "a").state, expected, "{config}");
    }
}

#[test]
fn rules_that_codex_ignores_are_ignored() {
    let home = FakeHome::new();
    home.skill(".codex/skills/a");
    let path = skill_md(&home, ".codex/skills/a");
    let both = format!("[[skills.config]]\npath = '{path}'\nname = 'name-of-a'\nenabled = false\n");
    let folder_only = rule(
        "path",
        &home.path(".codex/skills/a").display().to_string(),
        false,
    );
    for config in [both, folder_only] {
        home.write(".codex/config.toml", &config);
        assert_eq!(home.find(TOOL, "a").state, SkillState::On, "{config}");
    }
}

#[test]
fn rules_can_be_written_as_an_inline_list() {
    let home = FakeHome::new();
    home.skill(".codex/skills/a");
    let path = skill_md(&home, ".codex/skills/a");
    home.write(
        ".codex/config.toml",
        &format!("skills.config = [{{ path = '{path}', enabled = false }}]\n"),
    );
    assert_eq!(home.find(TOOL, "a").state, SkillState::Off);
}

#[test]
fn a_linked_skill_matches_by_link_and_by_original_and_is_listed_once() {
    let home = FakeHome::new();
    home.skill(".agents/skills/tidy");
    home.link(".codex/skills/tidy", ".agents/skills/tidy");
    for folder in [".codex/skills/tidy", ".agents/skills/tidy"] {
        home.write(
            ".codex/config.toml",
            &rule("path", &skill_md(&home, folder), false),
        );
        assert_eq!(home.find(TOOL, "tidy").state, SkillState::Off, "{folder}");
    }
}

#[cfg(windows)]
#[test]
fn windows_paths_match_in_any_case_and_with_either_slash() {
    let home = FakeHome::new();
    home.skill(".codex/skills/a");
    let path = skill_md(&home, ".codex/skills/a");
    for path in [path.to_uppercase(), path.replace('\\', "/")] {
        home.write(".codex/config.toml", &rule("path", &path, false));
        assert_eq!(home.find(TOOL, "a").state, SkillState::Off, "{path}");
    }
}

#[test]
fn nested_skills_are_found_and_hidden_ones_are_not() {
    let home = FakeHome::new();
    home.folder(".codex");
    home.skill(".agents/skills/group/deep");
    home.skill(".agents/skills/.hidden/secret");
    let skills = home.report(TOOL).skills;
    assert_eq!(skills.len(), 1);
    assert_eq!(skills[0].id, "codex/shared/group/deep");
}

#[test]
fn a_link_back_to_a_parent_does_not_loop() {
    let home = FakeHome::new();
    home.folder(".codex");
    home.skill(".agents/skills/a");
    home.link(".agents/skills/loop", ".agents/skills");
    assert_eq!(home.report(TOOL).skills.len(), 1);
}

#[test]
fn skills_that_codex_refuses_are_shown_as_not_loaded() {
    let home = FakeHome::new();
    home.write(".codex/skills/plain/SKILL.md", "no frontmatter");
    home.write(".codex/skills/silent/SKILL.md", "---\nname: silent\n---\n");
    let plain = home.find(TOOL, "plain");
    assert_eq!(plain.state, SkillState::NotLoaded);
    assert_eq!(plain.problem, Some(Problem::MissingFrontmatter));
    assert_eq!(plain.read_only, Some(ReadOnly::NotLoaded));
    let silent = home.find(TOOL, "silent");
    assert_eq!(silent.state, SkillState::NotLoaded);
    assert_eq!(silent.problem, Some(Problem::MissingDescription));
}

#[test]
fn system_skills_are_read_only() {
    let home = FakeHome::new();
    home.skill(".codex/skills/.system/creator");
    let skill = home.find(TOOL, "creator");
    assert_eq!(skill.source, Source::System);
    assert_eq!(skill.read_only, Some(ReadOnly::System));
    assert_eq!(skill.state, SkillState::On);

    home.write(".codex/config.toml", "[skills.bundled]\nenabled = false\n");
    assert_eq!(home.find(TOOL, "creator").state, SkillState::Off);
}

#[test]
fn a_broken_config_is_reported_and_no_state_is_guessed() {
    let home = FakeHome::new();
    home.skill(".codex/skills/a");
    home.write(".codex/config.toml", "model = \n");
    let error = home.report(TOOL).config_error.unwrap();
    assert_eq!(error.position.unwrap().line, 1);
    assert_eq!(home.find(TOOL, "a").state, SkillState::Unknown);
}
