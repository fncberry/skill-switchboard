use skill_switchboard_lib::model::{ChangeError, ReadOnly, SkillState, Source, ToolId};

use crate::home::FakeHome;

const TOOL: ToolId = ToolId::Antigravity;
const MANIFEST: &str = ".gemini/config/skills.json";

#[test]
fn exclude_matches_the_exact_folder_name() {
    let home = FakeHome::new();
    for folder in ["a", "b", "c", "한글 스킬"] {
        home.skill(&format!(".gemini/config/skills/{folder}"));
    }
    home.write(
        MANIFEST,
        r#"{"exclude": ["a", "name-of-b", "C", "한글 스킬"]}"#,
    );
    let states = ["a", "b", "c", "한글 스킬"].map(|folder| home.find(TOOL, folder).state);
    use SkillState::{Off, On};
    assert_eq!(states, [Off, On, On, Off]);
}

#[test]
fn the_same_folder_name_in_several_places_is_one_row() {
    let home = FakeHome::new();
    home.write(
        ".gemini/config/skills/both/SKILL.md",
        "---\nname: own\ndescription: Own copy\n---\n",
    );
    home.skill(".agents/skills/both");
    home.skill(".gemini/skills/both");

    let row = home.find(TOOL, "both");
    assert_eq!(row.name, "own");
    // One of the copies is in the shared folder, so other tools may read it.
    assert_eq!(row.source, Source::Shared);
    assert_eq!(row.read_only, None);
    assert_eq!(row.locations.len(), 3);

    home.write(MANIFEST, r#"{"exclude": ["both"]}"#);
    assert_eq!(home.find(TOOL, "both").state, SkillState::Off);
    // A hand-written pattern can hide just one of the copies.
    home.write(MANIFEST, r#"{"exclude": ["/.agents/skills/both"]}"#);
    assert_eq!(home.find(TOOL, "both").state, SkillState::Partial);
}

#[test]
fn older_and_cli_only_folders_are_read_only() {
    let home = FakeHome::new();
    home.skill(".gemini/antigravity/skills/old");
    home.skill(".gemini/antigravity-cli/skills/cli");
    home.skill(".gemini/skills/gemini");
    for folder in ["old", "cli", "gemini"] {
        let skill = home.find(TOOL, folder);
        assert_eq!(skill.read_only, Some(ReadOnly::OtherFolder), "{folder}");
    }
}

#[test]
fn a_linked_shared_skill_is_one_row() {
    let home = FakeHome::new();
    home.skill(".agents/skills/tidy");
    home.link(".gemini/config/skills/tidy", ".agents/skills/tidy");
    let skill = home.find(TOOL, "tidy");
    assert_eq!(skill.source, Source::Shared);
    assert_eq!(skill.locations.len(), 2);
}

#[test]
fn comments_and_trailing_commas_are_accepted() {
    let home = FakeHome::new();
    home.skill(".gemini/config/skills/a");
    home.write(MANIFEST, "{\n  // mine\n  \"exclude\": [\"a\",],\n}\n");
    assert_eq!(home.config_error(TOOL), None);
    assert_eq!(home.find(TOOL, "a").state, SkillState::Off);
}

#[test]
fn a_broken_manifest_is_reported_and_no_state_is_guessed() {
    let home = FakeHome::new();
    home.skill(".gemini/config/skills/a");
    home.write(MANIFEST, r#"{"exclude": ["a""#);
    assert!(home.config_error(TOOL).is_some());
    assert_eq!(home.find(TOOL, "a").state, SkillState::Unknown);
}

/// Antigravity ignores such a file, so showing the skill as off would be wrong.
#[test]
fn a_missing_comma_is_an_error() {
    let home = FakeHome::new();
    home.skill(".gemini/config/skills/a");
    home.write(MANIFEST, r#"{"entries": [] "exclude": ["a"]}"#);
    assert!(home.config_error(TOOL).is_some());
    assert_eq!(home.find(TOOL, "a").state, SkillState::Unknown);
}

#[test]
fn a_new_entry_follows_the_style_of_the_list() {
    let home = FakeHome::new();
    home.skill(".gemini/config/skills/a");
    let before = "{\n  \"exclude\": [\n    \"b\", // later\n    /* c */ \"c\"\n  ]\n}\n";
    home.write(".gemini/config/skills.json", before);
    home.switch(TOOL, "a", false).unwrap();
    assert_eq!(
        home.read(".gemini/config/skills.json"),
        "{\n  \"exclude\": [\n    \"b\", // later\n    /* c */ \"c\",\n    \"a\"\n  ]\n}\n"
    );
    home.switch(TOOL, "a", true).unwrap();
    assert_eq!(home.read(".gemini/config/skills.json"), before);
}

/// An empty `exclude` is taken out, but not if the user wrote something in it.
#[test]
fn a_comment_in_the_list_is_kept() {
    let home = FakeHome::new();
    home.skill(".gemini/config/skills/a");
    let manifest = ".gemini/config/skills.json";
    let before = "{\n  \"exclude\": [\n    // noisy ones go here\n    \"a\"\n  ]\n}\n";
    home.write(manifest, before);
    home.switch(TOOL, "a", true).unwrap();
    assert!(home.read(manifest).contains("// noisy ones go here"));
    assert_eq!(home.find(TOOL, "a").state, SkillState::On);
    home.switch(TOOL, "a", false).unwrap();
    assert!(home.read(manifest).contains("// noisy ones go here"));
    assert_eq!(home.find(TOOL, "a").state, SkillState::Off);

    home.write(manifest, "{\n  \"exclude\": [\"a\"]\n}\n");
    home.switch(TOOL, "a", true).unwrap();
    assert!(!home.read(manifest).contains("exclude"));
}

#[test]
fn the_same_folder_name_is_switched_in_every_place() {
    let home = FakeHome::new();
    home.skill(".gemini/config/skills/a");
    home.skill(".agents/skills/a");
    home.skill(".agents/skills/A2");
    home.switch(TOOL, "a", false).unwrap();
    assert_eq!(home.find(TOOL, "a").state, SkillState::Off);
    assert_eq!(home.find(TOOL, "A2").state, SkillState::On);
    home.switch(TOOL, "a", true).unwrap();
    assert_eq!(home.find(TOOL, "a").state, SkillState::On);
}

#[test]
fn a_path_pattern_of_the_user_is_reported_and_kept() {
    let home = FakeHome::new();
    home.skill(".agents/skills/a");
    let text = r#"{"exclude": ["/.agents/skills/a"]}"#;
    home.write(".gemini/config/skills.json", text);
    assert_eq!(home.find(TOOL, "a").state, SkillState::Off);
    let refused = home.switch(TOOL, "a", true);
    assert!(
        matches!(refused, Err(ChangeError::OtherRule { file, .. }) if file.ends_with("skills.json"))
    );
    assert_eq!(home.read(".gemini/config/skills.json"), text);
}

#[test]
fn a_manifest_with_an_unexpected_shape_is_refused() {
    for text in [
        "[]",
        r#"{"exclude": "a"}"#,
        r#"{"exclude": [], "exclude": []}"#,
    ] {
        let home = FakeHome::new();
        home.skill(".gemini/config/skills/a");
        home.write(".gemini/config/skills.json", text);
        let refused = home.switch(TOOL, "a", false);
        assert_eq!(refused, Err(ChangeError::UnexpectedShape), "{text}");
        assert_eq!(home.read(".gemini/config/skills.json"), text);
    }
}
