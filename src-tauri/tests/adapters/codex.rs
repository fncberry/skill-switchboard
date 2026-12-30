use skill_switchboard_lib::adapters;
use skill_switchboard_lib::model::{ChangeError, Problem, ReadOnly, SkillState, Source, ToolId};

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

/// Codex 0.179.0 follows all of these.
#[test]
fn a_path_can_start_at_the_home_folder_or_at_the_config() {
    let mut home = FakeHome::new();
    home.skill(".codex/skills/a");
    home.skill(".agents/skills/b");
    let cases = [
        ("a", "~/.codex/skills/a/SKILL.md"),
        ("a", "skills/a/SKILL.md"),
        ("a", "./skills/a/SKILL.md"),
        ("b", "~/.agents/skills/b/SKILL.md"),
        ("b", "../.agents/skills/b/SKILL.md"),
    ];
    for (skill, path) in cases {
        let config = format!("# mine\n\n{}", rule("path", path, false));
        home.write(".codex/config.toml", &config);
        assert_eq!(home.find(TOOL, skill).state, SkillState::Off, "{path}");
        let other = if skill == "a" { "b" } else { "a" };
        assert_eq!(home.find(TOOL, other).state, SkillState::On, "{path}");
        home.switch(TOOL, skill, true).unwrap();
        assert_eq!(home.find(TOOL, skill).state, SkillState::On, "{path}");
        assert!(!home.read(".codex/config.toml").contains(path));
    }

    // At the folder with the config, wherever that is.
    home.skill("moved/skills/c");
    home.write(
        "moved/config.toml",
        &rule("path", "skills/c/SKILL.md", false),
    );
    let moved = home.path("moved");
    home.start_with(&[("CODEX_HOME", &moved)]);
    assert_eq!(home.find(TOOL, "c").state, SkillState::Off);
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
    let error = home.config_error(TOOL).unwrap();
    assert_eq!(error.position.unwrap().line, 1);
    assert_eq!(home.find(TOOL, "a").state, SkillState::Unknown);
}

fn toggle(home: &FakeHome, folder: &str, times: usize) {
    for step in 0..times {
        let on = step % 2 == 1;
        home.switch(TOOL, folder, on).unwrap();
        let expected = if on { SkillState::On } else { SkillState::Off };
        assert_eq!(home.find(TOOL, folder).state, expected);
    }
}

fn entries(home: &FakeHome) -> usize {
    home.read(".codex/config.toml").matches("enabled").count()
}

#[test]
fn switching_many_times_does_not_pile_up_entries() {
    let home = FakeHome::new();
    home.skill(".codex/skills/a");
    let before = "model = \"fake\"\n\n[tui]\ntheme = \"fake\"\n";
    home.write(".codex/config.toml", before);
    toggle(&home, "a", 9);
    assert_eq!(entries(&home), 1);
    home.switch(TOOL, "a", true).unwrap();
    assert_eq!(home.read(".codex/config.toml"), before);
}

#[test]
fn a_name_rule_of_the_user_is_never_changed() {
    for enabled in [true, false] {
        let home = FakeHome::new();
        home.skill(".codex/skills/a");
        let mine = format!(
            "# mine\n[[skills.config]] # keep\nname = \"name-of-a\"\nenabled = {enabled} # keep\n"
        );
        home.write(".codex/config.toml", &mine);
        for on in [!enabled, enabled, !enabled, enabled, !enabled] {
            home.switch(TOOL, "a", on).unwrap();
            let expected = if on { SkillState::On } else { SkillState::Off };
            assert_eq!(home.find(TOOL, "a").state, expected);
            assert!(home.read(".codex/config.toml").starts_with(&mine));
            assert!(entries(&home) <= 2);
        }
        // Once the name rule is enough, our own entry is gone.
        home.switch(TOOL, "a", enabled).unwrap();
        assert_eq!(home.read(".codex/config.toml"), mine);
    }
}

#[test]
fn a_name_rule_after_the_path_entry_does_not_win() {
    let home = FakeHome::new();
    home.skill(".codex/skills/a");
    let own = rule("path", &skill_md(&home, ".codex/skills/a"), true);
    let mine = rule("name", "name-of-a", false);
    home.write(".codex/config.toml", &format!("{own}{mine}"));
    toggle(&home, "a", 0);
    assert_eq!(home.find(TOOL, "a").state, SkillState::Off);
    home.switch(TOOL, "a", true).unwrap();
    assert_eq!(home.find(TOOL, "a").state, SkillState::On);
    assert!(home.read(".codex/config.toml").contains(&mine));
    assert_eq!(entries(&home), 2);
}

#[test]
fn an_entry_with_a_comment_is_kept_and_only_its_value_changes() {
    let home = FakeHome::new();
    home.skill(".codex/skills/a # b");
    let path = skill_md(&home, ".codex/skills/a # b");
    let text = |enabled| {
        format!("[[skills.config]]\npath = '{path}'\nenabled = {enabled} # too noisy\n\n[tui]\n")
    };
    home.write(".codex/config.toml", &text(false));
    for on in [true, false, true, false] {
        home.switch(TOOL, "a # b", on).unwrap();
        assert_eq!(home.read(".codex/config.toml"), text(on));
    }
    // A `#` in the path is not a comment.
    let plain = format!("[[skills.config]]\npath = '{path}'\nenabled = false\n");
    home.write(".codex/config.toml", &plain);
    home.switch(TOOL, "a # b", true).unwrap();
    assert_eq!(home.read(".codex/config.toml"), "");
}

#[test]
fn an_entry_between_other_tables_is_cut_out_cleanly() {
    let home = FakeHome::new();
    home.skill(".codex/skills/a");
    let own = rule("path", &skill_md(&home, ".codex/skills/a"), false);
    home.write(
        ".codex/config.toml",
        &format!("a = 1 # one\n\n{own}# two\n[b]\nc = 3\n"),
    );
    home.switch(TOOL, "a", true).unwrap();
    assert_eq!(
        home.read(".codex/config.toml"),
        "a = 1 # one\n\n# two\n[b]\nc = 3\n"
    );
}

#[test]
fn rules_written_as_a_list_are_continued_as_a_list() {
    for before in [
        "skills.config = []\n",
        "[skills]\nconfig = [\n  { name = 'x', enabled = false }, # x\n  { name = 'y', enabled = false } # y\n]\n",
    ] {
        let home = FakeHome::new();
        home.skill(".codex/skills/a");
        home.write(".codex/config.toml", before);
        toggle(&home, "a", 6);
        let after = home.read(".codex/config.toml");
        assert_eq!(entries(&home), before.matches("enabled").count() + 1);
        for comment in ["# x", "# y"] {
            assert_eq!(after.contains(comment), before.contains(comment));
        }
    }
}

#[test]
fn only_one_of_two_skills_with_the_same_name_is_switched() {
    let home = FakeHome::new();
    home.skill(".agents/skills/one/same");
    home.skill(".codex/skills/two/same");
    let ids: Vec<String> = home.report(TOOL).skills.into_iter().map(|s| s.id).collect();
    assert_eq!(ids.len(), 2);
    adapters::switch(&home.places, &ids[0], false).unwrap();
    let states: Vec<_> = home.report(TOOL).skills.iter().map(|s| s.state).collect();
    assert_eq!(states, [SkillState::Off, SkillState::On]);
}

#[test]
fn an_entry_codex_ignores_is_left_alone() {
    let home = FakeHome::new();
    home.skill(".codex/skills/a");
    let path = skill_md(&home, ".codex/skills/a");
    let both = format!("[[skills.config]]\npath = '{path}'\nname = 'x'\nenabled = false\n");
    home.write(".codex/config.toml", &both);
    assert_eq!(home.find(TOOL, "a").state, SkillState::On);
    home.switch(TOOL, "a", false).unwrap();
    assert!(home.read(".codex/config.toml").starts_with(&both));
    home.switch(TOOL, "a", true).unwrap();
    assert_eq!(home.read(".codex/config.toml"), both);
}

#[test]
fn a_config_that_cannot_take_an_entry_is_refused() {
    let text = "skills = { bundled = { enabled = true } }\n";
    let home = FakeHome::new();
    home.skill(".codex/skills/a");
    home.write(".codex/config.toml", text);
    let refused = home.switch(TOOL, "a", false);
    assert_eq!(refused, Err(ChangeError::UnexpectedShape));
    assert_eq!(home.read(".codex/config.toml"), text);
}
