use skill_switchboard_lib::model::{ChangeError, Problem, ReadOnly, SkillState, Source, ToolId};

use crate::home::FakeHome;

const TOOL: ToolId = ToolId::ClaudeCode;

#[test]
fn overrides_are_matched_by_folder_name() {
    let home = FakeHome::new();
    for folder in ["a", "b", "한글 스킬"] {
        home.skill(&format!(".claude/skills/{folder}"));
    }
    home.write(
        ".claude/settings.json",
        r#"{"skillOverrides": {"a": "off", "name-of-b": "off", "한글 스킬": "off"}}"#,
    );
    assert_eq!(home.find(TOOL, "a").state, SkillState::Off);
    assert_eq!(home.find(TOOL, "b").state, SkillState::On);
    assert_eq!(home.find(TOOL, "한글 스킬").state, SkillState::Off);
}

#[test]
fn half_on_values_are_partial() {
    let home = FakeHome::new();
    for folder in ["listed", "typed", "explicit"] {
        home.skill(&format!(".claude/skills/{folder}"));
    }
    home.write(
        ".claude/settings.json",
        r#"{"skillOverrides": {
            "listed": "name-only", "typed": "user-invocable-only", "explicit": "on"
        }}"#,
    );
    assert_eq!(home.find(TOOL, "listed").state, SkillState::Partial);
    assert_eq!(home.find(TOOL, "typed").state, SkillState::Partial);
    assert_eq!(home.find(TOOL, "explicit").state, SkillState::On);
}

#[test]
fn a_broken_settings_file_is_reported_and_no_state_is_guessed() {
    let home = FakeHome::new();
    home.skill(".claude/skills/a");
    home.write(".claude/settings.json", r#"{"skillOverrides": {"a": "off""#);

    let error = home.report(TOOL).config_error.unwrap();
    assert_eq!(error.file.replace('\\', "/"), "~/.claude/settings.json");
    let position = error.position.unwrap();
    // The file ends too early, right after its 30th letter.
    assert_eq!((position.line, position.column), (1, 31));
    assert_eq!(home.find(TOOL, "a").state, SkillState::Unknown);
}

#[test]
fn a_blank_settings_file_is_fine() {
    let home = FakeHome::new();
    home.skill(".claude/skills/a");
    home.write(".claude/settings.json", " \n");
    assert_eq!(home.report(TOOL).config_error, None);
    assert_eq!(home.find(TOOL, "a").state, SkillState::On);
}

#[test]
fn folders_without_a_skill_file_and_hidden_folders_are_skipped() {
    let home = FakeHome::new();
    home.folder(".claude/skills/notes");
    home.skill(".claude/skills/.trash/old");
    home.skill(".claude/skills/.hidden");
    home.write(".claude/skills/readme.txt", "not a skill");
    assert!(home.report(TOOL).skills.is_empty());
}

#[test]
fn a_skill_without_a_description_still_loads() {
    let home = FakeHome::new();
    home.write(".claude/skills/plain/SKILL.md", "Just text\n");
    let skill = home.find(TOOL, "plain");
    assert_eq!(skill.name, "plain");
    assert_eq!(skill.state, SkillState::On);
    assert_eq!(skill.problem, Some(Problem::MissingFrontmatter));
}

#[test]
fn account_skills_are_read_only_and_listed_once() {
    let home = FakeHome::new();
    home.skill(".claude/skills/synced/account-1/pdf");
    home.skill(".claude/skills/synced/account-2/pdf");
    home.skill(".claude/skills/pdf");

    let skills = home.report(TOOL).skills;
    assert_eq!(skills.len(), 2);
    let account = skills.iter().find(|s| s.source == Source::Account).unwrap();
    assert_eq!(account.read_only, Some(ReadOnly::Account));
    let own = skills
        .iter()
        .find(|s| s.source == Source::Personal)
        .unwrap();
    assert_eq!(own.read_only, None);
    assert_ne!(account.id, own.id);
}

/// Writes the install record the way Claude Code does.
fn install_plugin(home: &FakeHome, key: &str, scope: &str, folder: &str) {
    let record = serde_json::json!({
        "version": 2,
        "plugins": { key: [{ "scope": scope, "installPath": home.path(folder) }] }
    });
    home.write(
        ".claude/plugins/installed_plugins.json",
        &record.to_string(),
    );
}

#[test]
fn plugin_skills_are_read_only_and_follow_the_plugin() {
    let home = FakeHome::new();
    home.skill("cache/tools/skills/review");
    install_plugin(&home, "tools@market", "user", "cache/tools");

    // A marketplace plugin without an entry is off, and overrides do not apply.
    let cases = [
        (r#"{}"#, SkillState::Off),
        (
            r#"{"enabledPlugins": {"tools@market": true}}"#,
            SkillState::On,
        ),
        (
            r#"{"enabledPlugins": {"tools@market": false}}"#,
            SkillState::Off,
        ),
        (
            r#"{"enabledPlugins": {"tools@market": true}, "skillOverrides": {"review": "off"}}"#,
            SkillState::On,
        ),
    ];
    for (settings, expected) in cases {
        home.write(".claude/settings.json", settings);
        let skill = home.find(TOOL, "review");
        assert_eq!(skill.state, expected, "{settings}");
        assert_eq!(skill.source, Source::Plugin);
        assert_eq!(skill.plugin.as_deref(), Some("tools"));
        assert_eq!(skill.read_only, Some(ReadOnly::Plugin));
    }
}

#[test]
fn plugins_installed_for_one_project_are_not_listed() {
    let home = FakeHome::new();
    home.skill("cache/tools/skills/review");
    install_plugin(&home, "tools@market", "project", "cache/tools");
    assert!(home.report(TOOL).skills.is_empty());
}

#[test]
fn a_plugin_manifest_can_add_folders_but_not_leave_the_plugin() {
    let home = FakeHome::new();
    home.skill("cache/tools/extra/inside");
    home.skill("outside/secret");
    home.write(
        "cache/tools/.claude-plugin/plugin.json",
        r#"{"skills": ["./extra", "../../outside"]}"#,
    );
    install_plugin(&home, "tools@market", "user", "cache/tools");
    let folders: Vec<_> = home
        .report(TOOL)
        .skills
        .into_iter()
        .map(|s| s.folder)
        .collect();
    assert_eq!(folders, ["inside"]);
}

#[test]
fn synced_plugins_are_on_unless_switched_off() {
    let home = FakeHome::new();
    home.skill(".claude/plugins/synced/account-1/helper/skills/draft");
    assert_eq!(home.find(TOOL, "draft").state, SkillState::On);
    home.write(
        ".claude/settings.json",
        r#"{"enabledPlugins": {"helper@synced": false}}"#,
    );
    assert_eq!(home.find(TOOL, "draft").state, SkillState::Off);
}

#[test]
fn plugins_with_the_same_name_are_told_apart() {
    let home = FakeHome::new();
    home.skill("cache/tools/skills/review");
    install_plugin(&home, "tools@market", "user", "cache/tools");
    home.skill(".claude/plugins/synced/account-1/tools/skills/draft");
    home.skill(".claude/plugins/synced/account-1/helper/skills/letter");
    let plugin = |folder| home.find(TOOL, folder).plugin.unwrap();
    assert_eq!(plugin("review"), "tools@market");
    assert_eq!(plugin("draft"), "tools@synced");
    assert_eq!(plugin("letter"), "helper");
}

#[test]
fn account_skills_follow_the_settings() {
    let home = FakeHome::new();
    home.skill(".claude/skills/synced/account-1/slides");
    let cases = [
        ("", SkillState::On),
        (r#"{"syncClaudeAiSkills": true}"#, SkillState::On),
        (r#"{"syncClaudeAiSkills": false}"#, SkillState::Off),
        // It is not documented whether overrides reach these skills.
        (
            r#"{"skillOverrides": {"slides": "off"}}"#,
            SkillState::Unknown,
        ),
        (
            r#"{"skillOverrides": {"anthropic-skills:slides": "off"}}"#,
            SkillState::Unknown,
        ),
        ("{ broken", SkillState::Unknown),
    ];
    for (settings, expected) in cases {
        home.write(".claude/settings.json", settings);
        let skill = home.find(TOOL, "slides");
        assert_eq!(skill.state, expected, "{settings}");
        assert_eq!(skill.read_only, Some(ReadOnly::Account));
    }
}

#[test]
fn account_skills_made_by_anthropic_are_told_apart() {
    let home = FakeHome::new();
    for folder in ["slides", "sheets", "voice", "new", "other"] {
        home.skill(&format!(".claude/skills/synced/account-1/{folder}"));
    }
    let manifest = ".claude/skills/synced/account-1/manifest.json";
    let sources = || {
        ["slides", "sheets", "voice", "new", "other"].map(|folder| home.find(TOOL, folder).source)
    };

    // Without a list that can be read, nothing is said to be Anthropic's.
    let unreadable = [
        "{ broken",
        "[]",
        "{}",
        r#"{"skills": {"slides": "anthropic"}}"#,
        r#"{"skills": ["slides", null, {"skillId": 1, "source": "anthropic"}]}"#,
    ];
    assert_eq!(sources(), [Source::Account; 5]);
    for text in unreadable {
        home.write(manifest, text);
        assert_eq!(sources(), [Source::Account; 5], "{text}");
    }

    home.write(
        manifest,
        r#"{"skills": [
            {"skillId": "slides", "source": "anthropic"},
            {"skillId": "sheets", "source": "anthropic-example"},
            {"skillId": "voice", "source": "user"},
            {"skillId": "new"},
            {"skillId": "other", "source": "anthropical"},
            {"skillId": "gone", "source": "anthropic"}
        ]}"#,
    );
    let (theirs, account) = (Source::Anthropic, Source::Account);
    assert_eq!(sources(), [theirs, theirs, account, account, account]);
    assert_eq!(home.find(TOOL, "slides").read_only, Some(ReadOnly::Account));
}

#[test]
fn synced_plugins_are_off_when_plugin_sync_is_off() {
    let home = FakeHome::new();
    home.skill(".claude/plugins/synced/account-1/helper/skills/draft");
    home.write(
        ".claude/settings.json",
        r#"{"syncClaudeAiPlugins": false, "enabledPlugins": {"helper@synced": true}}"#,
    );
    assert_eq!(home.find(TOOL, "draft").state, SkillState::Off);
}

#[test]
fn an_error_position_counts_letters_not_bytes() {
    let home = FakeHome::new();
    home.folder(".claude");
    home.write(".claude/settings.json", "{\n  \"한글\": oops\n}");
    let position = home.report(TOOL).config_error.unwrap().position.unwrap();
    assert_eq!((position.line, position.column), (2, 9));
}

#[test]
fn comments_are_an_error_like_in_claude_code() {
    let home = FakeHome::new();
    home.skill(".claude/skills/a");
    for settings in ["{ // note\n}", r#"{"skillOverrides": {"a": "off",}}"#] {
        home.write(".claude/settings.json", settings);
        assert!(home.report(TOOL).config_error.is_some(), "{settings}");
        let skill = home.find(TOOL, "a");
        assert_eq!(skill.read_only, Some(ReadOnly::BrokenSettings));
    }
}

#[test]
fn a_partly_on_skill_comes_back_as_it_was() {
    for value in ["name-only", "user-invocable-only", "on"] {
        let home = FakeHome::new();
        home.skill(".claude/skills/a");
        let before =
            format!("{{\n  \"skillOverrides\": {{ \"a\": \"{value}\", \"b\": \"off\" }}\n}}");
        home.write(".claude/settings.json", &before);
        for _ in 0..2 {
            home.switch(TOOL, "a", false).unwrap();
            assert_eq!(home.find(TOOL, "a").state, SkillState::Off);
            home.switch(TOOL, "a", true).unwrap();
            assert_eq!(home.read(".claude/settings.json"), before);
        }
    }
}

#[test]
fn an_old_value_is_replaced_by_a_newer_one() {
    let home = FakeHome::new();
    home.skill(".claude/skills/a");
    let settings = |value: &str| format!(r#"{{"skillOverrides":{{"a":"{value}"}}}}"#);
    home.write(".claude/settings.json", &settings("name-only"));
    home.switch(TOOL, "a", false).unwrap();
    home.switch(TOOL, "a", true).unwrap();
    // The user makes it fully on by hand. From now on that is the old value.
    home.write(".claude/settings.json", "{}");
    home.switch(TOOL, "a", false).unwrap();
    home.switch(TOOL, "a", true).unwrap();
    assert_eq!(home.find(TOOL, "a").state, SkillState::On);
}

#[test]
fn a_damaged_memory_file_only_costs_the_old_value() {
    let home = FakeHome::new();
    home.skill(".claude/skills/a");
    home.write(
        ".claude/settings.json",
        r#"{"skillOverrides":{"a":"name-only"}}"#,
    );
    home.switch(TOOL, "a", false).unwrap();
    home.write("app-data/state.json", "{ damaged");
    home.switch(TOOL, "a", true).unwrap();
    assert_eq!(home.find(TOOL, "a").state, SkillState::On);
}

#[test]
fn the_folder_name_is_the_key() {
    let home = FakeHome::new();
    home.skill(
        ".claude/skills/한글 \"quoted\" & co"
            .replace('"', "'")
            .as_str(),
    );
    let folder = "한글 'quoted' & co";
    home.switch(TOOL, folder, false).unwrap();
    let settings: serde_json::Value =
        serde_json::from_str(&home.read(".claude/settings.json")).unwrap();
    assert_eq!(settings["skillOverrides"][folder], "off");
}

#[test]
fn settings_with_an_unexpected_shape_are_refused() {
    for text in [
        "[]",
        r#"{"skillOverrides": []}"#,
        r#"{"skillOverrides": {"a": true}}"#,
        // The last one counts for Claude Code, and we would edit the first.
        r#"{"skillOverrides": {}, "skillOverrides": {}}"#,
    ] {
        let home = FakeHome::new();
        home.skill(".claude/skills/a");
        home.write(".claude/settings.json", text);
        let refused = home.switch(TOOL, "a", false);
        assert_eq!(refused, Err(ChangeError::UnexpectedShape), "{text}");
        assert_eq!(home.read(".claude/settings.json"), text);
    }
}

/// The editor spreads a one-line object over several lines when it adds a key.
#[test]
fn one_line_settings_keep_their_meaning() {
    let home = FakeHome::new();
    home.skill(".claude/skills/a");
    let before = r#"{"model":"fake","skillOverrides":{"b":"off"},"list":[1,2]}"#;
    home.write(".claude/settings.json", before);
    home.switch(TOOL, "a", false).unwrap();
    home.switch(TOOL, "a", true).unwrap();
    let parse = |text: &str| serde_json::from_str::<serde_json::Value>(text).unwrap();
    assert_eq!(parse(&home.read(".claude/settings.json")), parse(before));
}
