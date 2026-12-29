//! A settings file can hold keys. People send what the app says about a broken file to
//! others, so none of it may repeat a piece of the file.

use skill_switchboard_lib::adapters::{overview, restore};
use skill_switchboard_lib::config_file::{RELAXED, STRICT, SyntaxError, parse_json, parse_toml};
use skill_switchboard_lib::model::{ChangeError, ToolId};

use crate::home::FakeHome;

/// Made up, and unlike any word the app or a parser would use.
const KEY: &str = "sk-XQ7Z9WJK2V4B";

const TOOLS: [(ToolId, &str, &str); 3] = [
    (ToolId::ClaudeCode, ".claude/settings.json", ".claude"),
    (
        ToolId::Antigravity,
        ".gemini/config/skills.json",
        ".gemini/config",
    ),
    (ToolId::Codex, ".codex/config.toml", ".codex"),
];

const BROKEN_JSON: [&str; 10] = [
    r#"{"env": {"TOKEN": "KEY}}"#,
    r#"{"env": {"TOKEN": KEY}}"#,
    r#"{"env": {"TOKEN": 'KEY'}}"#,
    r#"{"env": {"TOKEN": "KEY" "OTHER": 1}}"#,
    r#"{"env": {"KEY": }}"#,
    r#"{"env": {KEY: 1}}"#,
    r#"{"env": {"TOKEN": "KEY\q"}}"#,
    r#"{"env": {"TOKEN": "KEY"}} KEY"#,
    r#"{"env": {"TOKEN": "\uD9WJ KEY"}}"#,
    // The parser repeats the letters after the `u`.
    r#"{"env": {"TOKEN": "\uDEAD KEY"}}"#,
];

const BROKEN_TOML: [&str; 8] = [
    "token = \"KEY\n",
    "token = KEY\n",
    "token = \"KEY\" KEY\n",
    "token = \"KEY\\q\"\n",
    "KEY\n",
    "KEY = 1\nKEY = 2\n",
    "KEY = 1\nKEY.b = 2\n",
    "[KEY\nb = 1\n",
];

fn assert_no_key(shown: &str, broken: &str) {
    for at in 0..=KEY.len() - 4 {
        let piece = &KEY[at..at + 4];
        assert!(!shown.contains(piece), "{broken:?} is shown as {shown}");
    }
    assert!(!shown.contains("DEAD"), "{broken:?} is shown as {shown}");
}

/// Everything the window gets: the lists, and the answers to a switch and to a restore.
#[test]
fn nothing_the_window_gets_repeats_a_broken_file() {
    for (tool, settings, folder) in TOOLS {
        let texts: &[&str] = match tool {
            ToolId::Codex => &BROKEN_TOML,
            _ => &BROKEN_JSON,
        };
        for text in texts {
            let home = FakeHome::new();
            home.skill(&format!("{folder}/skills/a"));
            // So that there is a backup to restore.
            home.switch(tool, "a", false).unwrap();
            home.switch(tool, "a", true).unwrap();

            let broken = text.replace("KEY", KEY);
            home.write(settings, &broken);
            let lists = overview(&home.places);
            let report = lists.tools.iter().find(|report| report.tool == tool);
            let error = report.unwrap().config_error.as_ref();
            let error = error.unwrap_or_else(|| panic!("{broken:?} was read"));
            assert!(!error.message.is_empty() && error.position.is_some());
            assert_no_key(&serde_json::to_string(&lists).unwrap(), &broken);

            for answer in [home.switch(tool, "a", false), restore(&home.places, tool)] {
                let error = answer.unwrap_err();
                assert!(matches!(error, ChangeError::BrokenSettings(_)));
                assert_no_key(&serde_json::to_string(&error).unwrap(), &broken);
            }
        }
    }
}

/// Breaks a file at every place, by cutting it off there or adding a letter.
#[test]
fn no_mistake_anywhere_in_a_file_shows_a_piece_of_it() {
    let json = format!(r#"{{"env": {{"TOKEN": "{KEY}", "N": 12}}, "list": ["{KEY}", true]}}"#);
    let toml = format!("n = 12\ntoken = \"{KEY}\"\n[a.b]\nlist = ['{KEY}', true]\n");
    let as_json = |text: &str, options| parse_json(text, options).map(|_| ());
    let mistakes = |text: &str, parse: &dyn Fn(&str) -> Result<(), SyntaxError>| {
        parse(text).unwrap_or_else(|error| panic!("{}", error.message));
        let mut found = 0;
        for at in 0..text.len() {
            let (start, end) = text.split_at(at);
            let added = [
                "\"", "'", "\\", "\\u12", "{", "]", ",", "=", "\n", "\u{1}", "9e999",
            ];
            let added = added.map(|letter| format!("{start}{letter}{end}"));
            for broken in added.into_iter().chain([start.to_string()]) {
                if let Err(error) = parse(&broken) {
                    assert_no_key(&error.message, &broken);
                    found += 1;
                }
            }
        }
        assert!(found > 500, "only {found} mistakes");
    };
    mistakes(&json, &|text| as_json(text, &STRICT));
    mistakes(&json, &|text| as_json(text, &RELAXED));
    mistakes(&toml, &|text| parse_toml(text).map(|_| ()));
}

#[test]
fn a_change_that_cannot_be_saved_does_not_show_the_file() {
    for (tool, settings, folder) in TOOLS {
        let home = FakeHome::new();
        home.skill(&format!("{folder}/skills/a"));
        let text = match tool {
            ToolId::Codex => "token = \"KEY\"\n",
            _ => r#"{"env": {"TOKEN": "KEY"}}"#,
        };
        let text = text.replace("KEY", KEY);
        home.write(settings, &text);
        // A file where the backup folder would be.
        home.write("app-data/backups", "");

        let error = home.switch(tool, "a", false).unwrap_err();
        assert!(matches!(error, ChangeError::Failed { .. }), "{error:?}");
        assert_no_key(&serde_json::to_string(&error).unwrap(), &text);
        assert_eq!(home.read(settings), text);
    }
}
