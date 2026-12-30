use serde_json::{Value, json};
use skill_switchboard_lib::adapters::{self, Change, Item, make, restore};
use skill_switchboard_lib::backups;
use skill_switchboard_lib::model::{ChangeError, PluginParts, ReadOnly, SkillState, ToolId};

use crate::home::FakeHome;

const TOOL: ToolId = ToolId::Antigravity;
const CONFIG: &str = ".gemini/config/config.json";
const SKILLS: &str = ".gemini/config/skills.json";
const PLUGINS: &str = ".gemini/config/plugins";

/// A plugin with one skill.
pub fn install(home: &FakeHome, folder: &str) {
    manifest(home, folder, json!({ "name": "called-something-else" }));
    home.skill(&format!("{PLUGINS}/{folder}/skills/{folder}-skill"));
}

fn manifest(home: &FakeHome, folder: &str, manifest: Value) {
    let file = format!("{PLUGINS}/{folder}/plugin.json");
    home.write(&file, &manifest.to_string());
}

/// Its MCP server needs a key from the user.
pub fn needs_a_key(home: &FakeHome, folder: &str) {
    let variables = json!([{ "name": "TOKEN", "title": "Fake key" }]);
    let servers = json!({ "mcpServers": { "fake": { "url": "x", "variables": variables } } });
    // Comments are fine in this file.
    let text = format!("// mine\n{servers}");
    home.write(&format!("{PLUGINS}/{folder}/mcp_config.json"), &text);
}

fn state(home: &FakeHome, folder: &str) -> SkillState {
    let state = home.find_plugin(TOOL, folder).state;
    let skill = home.find(TOOL, &format!("{folder}-skill"));
    assert_eq!(skill.state, state, "the skill of {folder}");
    assert_eq!(skill.read_only, Some(ReadOnly::Plugin));
    state
}

fn names(names: &[&str]) -> Vec<String> {
    names.iter().map(|name| name.to_string()).collect()
}

#[test]
fn a_plugin_goes_by_its_folder_and_is_on_without_a_value() {
    let home = FakeHome::new();
    install(&home, "tools");
    let cases = [
        (r#"{}"#, SkillState::On),
        ("", SkillState::On),
        (r#"{"plugins": {"tools": {}}}"#, SkillState::On),
        (
            r#"{"plugins": {"tools": {"enabled": null}}}"#,
            SkillState::On,
        ),
        (
            r#"{"plugins": {"tools": {"enabled": true}}}"#,
            SkillState::On,
        ),
        (
            r#"{"plugins": {"tools": {"enabled": false}}}"#,
            SkillState::Off,
        ),
        (
            r#"{"plugins": {"called-something-else": {"enabled": false}}}"#,
            SkillState::On,
        ),
    ];
    assert_eq!(state(&home, "tools"), SkillState::On, "no file");
    for (config, expected) in cases {
        home.write(CONFIG, config);
        assert_eq!(state(&home, "tools"), expected, "{config}");
    }

    manifest(&home, "tools", json!({ "disabled": true }));
    home.write(CONFIG, "{}");
    assert_eq!(state(&home, "tools"), SkillState::Off);
    home.switch_plugin(TOOL, "tools", true).unwrap();
    assert_eq!(state(&home, "tools"), SkillState::On);
}

#[test]
fn switching_changes_only_the_value() {
    let home = FakeHome::new();
    install(&home, "tools");
    install(&home, "other");
    // Odd spacing, a number that does not fit in 64 bits, and letters that Antigravity
    // itself would write in another way.
    let before = "{\r\n   \"userSettings\": {\"big\": 123456789012345678901234567890, \"text\": \"<a & b> \\u00e9 한글\"},\r\n\t\"plugins\": {\r\n      \"other\": {\"enabled\": true, \"unknown\": [1, 2]},\r\n      \"tools\": {\"installedFrom\": {\"id\": \"fake\"}, \"enabled\":  true, \"mcp\": {}}\r\n   },\r\n   \"conversationGroups\": []\r\n}";
    home.write(CONFIG, before);

    home.switch_plugin(TOOL, "tools", false).unwrap();
    let off = before.replace("\"enabled\":  true", "\"enabled\":  false");
    assert_eq!(home.read(CONFIG), off);
    assert_eq!(state(&home, "tools"), SkillState::Off);
    assert_eq!(state(&home, "other"), SkillState::On);
    home.switch_plugin(TOOL, "tools", true).unwrap();
    assert_eq!(home.read(CONFIG), before);
}

#[test]
fn missing_values_and_files_are_added() {
    let cases = [
        ("", json!({ "plugins": { "tools": { "enabled": false } } })),
        (
            r#"{ "userSettings": { "a": 1 } }"#,
            json!({ "userSettings": { "a": 1 }, "plugins": { "tools": { "enabled": false } } }),
        ),
        (
            r#"{ "plugins": { "tools": { "installedFrom": { "id": "fake" } } } }"#,
            json!({ "plugins": { "tools": { "installedFrom": { "id": "fake" }, "enabled": false } } }),
        ),
        (
            r#"{ "plugins": { "tools": { "enabled": null } } }"#,
            json!({ "plugins": { "tools": { "enabled": false } } }),
        ),
    ];
    for (before, after) in cases {
        let home = FakeHome::new();
        install(&home, "tools");
        if !before.is_empty() {
            home.write(CONFIG, before);
        }
        home.switch_plugin(TOOL, "tools", false).unwrap();
        let now: Value = serde_json::from_str(&home.read(CONFIG)).unwrap();
        assert_eq!(now, after);

        restore(&home.places, TOOL).unwrap();
        assert_eq!(state(&home, "tools"), SkillState::On);
        if before.is_empty() {
            // There was no file. This one says just as little.
            assert_eq!(home.read(CONFIG), "{}\n");
        } else {
            assert_eq!(home.read(CONFIG), before);
        }
    }
}

/// CLI 1.6.5 ignores the whole file in all of these cases, and so must not be told by us
/// that something in it changed.
#[test]
fn a_file_that_antigravity_ignores_is_an_error() {
    let broken = [
        "{ \"plugins\": { \"tools\": { \"enabled\": true, } } }",
        "// mine\n{}",
        "{ \"plugins\": { \"tools\": { \"enabled\": \"secret-value\" } } }",
        "{ \"plugins\": { \"tools\": { \"enabled\": 0 } } }",
        "{ \"plugins\": { \"other\": 5 } }",
        "{ \"plugins\": { \"other\": null } }",
        "{ \"plugins\": [] }",
        "{ \"plugins\": {}, \"plugins\": {} }",
        "{ \"userSettings\": [{ \"a\": 1, \"a\": 2 }] }",
        "[]",
    ];
    for config in broken {
        let home = FakeHome::new();
        install(&home, "tools");
        home.skill(".gemini/config/skills/mine");
        home.write(CONFIG, config);
        let errors = home.report(TOOL).config_errors;
        assert_eq!(errors.len(), 1, "{config}");
        assert!(errors[0].file.ends_with("config.json"));
        assert!(!errors[0].message.contains("secret"));

        let plugin = home.find_plugin(TOOL, "tools");
        assert_eq!(plugin.state, SkillState::Unknown);
        assert_eq!(plugin.read_only, Some(ReadOnly::BrokenSettings));
        let result = home.switch_plugin(TOOL, "tools", false);
        assert_eq!(result, Err(ChangeError::BrokenSettings(errors[0].clone())));
        assert_eq!(home.read(CONFIG), config);

        // The skills have their own file, which is fine.
        assert_eq!(home.find(TOOL, "mine").state, SkillState::On);
        home.switch(TOOL, "mine", false).unwrap();
        assert_eq!(home.find(TOOL, "mine").state, SkillState::Off);
        restore(&home.places, TOOL).unwrap();
        assert_eq!(home.find(TOOL, "mine").state, SkillState::On);
        assert_eq!(home.read(CONFIG), config);
    }
}

#[test]
fn a_plugin_that_waits_for_the_user_is_not_switched_on() {
    let home = FakeHome::new();
    for folder in ["key", "review", "helper"] {
        install(&home, folder);
    }
    needs_a_key(&home, "key");
    let sidecar = json!({ "command": "fake", "agent_permissions": {} });
    let file = format!("{PLUGINS}/helper/sidecars/worker/sidecar.json");
    home.write(&file, &sidecar.to_string());
    let config = json!({ "plugins": {
        "review": { "enabled": false, "disabledForReview": true },
        "helper": { "enabled": false },
    } });
    home.write(CONFIG, &config.to_string());

    // "key" has no value at all, and is off nevertheless.
    for folder in ["key", "review", "helper"] {
        assert_eq!(state(&home, folder), SkillState::Off, "{folder}");
        let plugin = home.find_plugin(TOOL, folder);
        assert_eq!(plugin.read_only, Some(ReadOnly::NeedsSetup), "{folder}");
        let result = home.switch_plugin(TOOL, folder, true);
        assert_eq!(result, Err(ChangeError::ReadOnly), "{folder}");

        // As if it was only noticed right before the change.
        let change = Change {
            item: Item::Plugin(&plugin),
            on: true,
        };
        let stopped = make(&home.places, &[(TOOL, vec![change])], &mut Vec::new()).unwrap_err();
        assert_eq!(stopped.refusal.error, ChangeError::ReadOnly);
        assert_eq!(stopped.refusal.item.as_deref(), Some(folder));
    }
    assert_eq!(home.read(CONFIG), config.to_string());
}

#[test]
fn a_plugin_that_has_what_it_needs_can_be_switched() {
    let home = FakeHome::new();
    install(&home, "tools");
    needs_a_key(&home, "tools");
    let config = |enabled: bool, key: &str| {
        let mcp = json!({ "fake": { "variables": { "TOKEN": key } } });
        let config = json!({ "plugins": { "tools": { "enabled": enabled, "mcp": mcp } } });
        home.write(CONFIG, &config.to_string());
    };
    config(false, "secret");
    assert_eq!(home.find_plugin(TOOL, "tools").read_only, None);
    home.switch_plugin(TOOL, "tools", true).unwrap();
    assert_eq!(state(&home, "tools"), SkillState::On);
    // What the user filled in is not for the window.
    let shown = serde_json::to_string(&adapters::overview(&home.places)).unwrap();
    assert!(!shown.contains("secret"));

    config(false, "");
    assert_eq!(
        home.find_plugin(TOOL, "tools").read_only,
        Some(ReadOnly::NeedsSetup)
    );
    // Switching off is always fine.
    config(true, "");
    assert_eq!(home.find_plugin(TOOL, "tools").read_only, None);
    home.switch_plugin(TOOL, "tools", false).unwrap();
}

#[test]
fn a_rule_in_plugins_json_wins() {
    let home = FakeHome::new();
    install(&home, "tools");
    install(&home, "other");
    let rules = r#"{ "exclude": ["tools", "plugins/other"], }"#;
    home.write(".gemini/config/plugins.json", rules);
    for folder in ["tools", "other"] {
        assert_eq!(state(&home, folder), SkillState::Off, "{folder}");
        let result = home.switch_plugin(TOOL, folder, true);
        // The file to look at is not the one with the switch.
        assert!(
            matches!(result, Err(ChangeError::OtherRule { file, .. }) if file.ends_with("plugins.json"))
        );
    }
    assert!(!home.path(CONFIG).exists());
}

#[test]
fn only_plugins_that_antigravity_loads_are_listed() {
    let home = FakeHome::new();
    for folder in ["tools", "none", "broken", "empty", "claude"] {
        home.skill(&format!("{PLUGINS}/{folder}/skills/a"));
    }
    let first = r#"{ "description": "First", } // fine here"#;
    home.write(
        &format!("{PLUGINS}/tools/.antigravity-plugin/plugin.json"),
        first,
    );
    manifest(&home, "tools", json!({ "description": "Second" }));
    home.write(&format!("{PLUGINS}/broken/plugin.json"), "{");
    home.write(&format!("{PLUGINS}/empty/plugin.json"), "");
    home.write(
        &format!("{PLUGINS}/claude/.claude-plugin/plugin.json"),
        "{}",
    );

    let report = home.report(TOOL);
    assert_eq!(report.plugins.len(), 1);
    assert_eq!(report.plugins[0].id, "antigravity/plugins/tools");
    assert_eq!(report.plugins[0].description.as_deref(), Some("First"));
    assert_eq!(report.skills.len(), 1);
    assert_eq!(report.skills[0].id, "antigravity/plugin/tools/a");
}

#[test]
fn a_skill_of_the_user_keeps_its_own_row_and_its_own_file() {
    let home = FakeHome::new();
    manifest(&home, "tools", json!({}));
    home.skill(&format!("{PLUGINS}/tools/skills/same"));
    home.skill(".gemini/config/skills/same");
    let state_of = |id: &str| {
        let skills = home.report(TOOL).skills;
        skills
            .into_iter()
            .find(|skill| skill.id == id)
            .unwrap()
            .state
    };
    adapters::switch(&home.places, "antigravity/same", false).unwrap();
    assert_eq!(state_of("antigravity/same"), SkillState::Off);
    // `exclude` does not reach the skills of plugins.
    assert_eq!(state_of("antigravity/plugin/tools/same"), SkillState::On);
    assert!(!home.path(CONFIG).exists());
}

#[test]
fn everything_that_goes_off_with_a_plugin_is_named() {
    let home = FakeHome::new();
    let folder = format!("{PLUGINS}/tools");
    manifest(&home, "tools", json!({ "skills": ["./more", "../other"] }));
    for skill in ["skills/a", "more/b", "more/a", "../other/c"] {
        home.skill(&format!("{folder}/{skill}"));
    }
    needs_a_key(&home, "tools");
    for (file, text) in [
        ("agents/checker.md", "Checks"),
        ("agents/planner/agent.md", "Plans"),
        ("rules/style.md", "Be nice"),
        ("hooks.json", r#"{ "lint": { "PostToolUse": [] } }"#),
        ("sidecars/worker/sidecar.json", "{}"),
        // Antigravity does not load these.
        ("commands/tidy.md", "Tidies"),
        (".mcp.json", r#"{ "mcpServers": { "other": {} } }"#),
    ] {
        home.write(&format!("{folder}/{file}"), text);
    }
    let report = home.report(TOOL);
    let skills: Vec<_> = report.skills.iter().map(|skill| &skill.folder).collect();
    assert_eq!(skills, ["a", "b"]);
    let expected = PluginParts {
        agents: names(&["checker", "planner"]),
        hooks: names(&["lint"]),
        mcp_servers: names(&["fake"]),
        rules: names(&["style"]),
        sidecars: names(&["worker"]),
        ..PluginParts::default()
    };
    assert_eq!(report.plugins[0].parts, expected);
}

/// Skills and plugins are in two files here. Each has its own backups and its own original.
#[test]
fn each_of_the_two_files_goes_back_to_its_own_backup() {
    let home = FakeHome::new();
    home.skill(".gemini/config/skills/mine");
    install(&home, "tools");
    let skills = "{\n  // mine\n  \"entries\": [],\n}\n";
    let config = "{\n  \"userSettings\": {}\n}";
    home.write(SKILLS, skills);
    home.write(CONFIG, config);

    home.switch(TOOL, "mine", false).unwrap();
    let last = home.report(TOOL).last_backup.unwrap();
    assert_eq!(last.files.len(), 1);
    assert!(last.files[0].ends_with("skills.json"));
    home.switch_plugin(TOOL, "tools", false).unwrap();
    let last = home.report(TOOL).last_backup.unwrap();
    assert_eq!(last.files.len(), 1);
    assert!(last.files[0].ends_with("config.json"));

    // The last change was in config.json, so that one goes back.
    restore(&home.places, TOOL).unwrap();
    assert_eq!(home.read(CONFIG), config);
    assert_eq!(home.find(TOOL, "mine").state, SkillState::Off);
}

#[test]
fn files_that_were_changed_together_go_back_together() {
    let home = FakeHome::new();
    home.skill(".gemini/config/skills/mine");
    install(&home, "tools");
    let config = "{ \"userSettings\": {} }";
    home.write(CONFIG, config);
    let skill = home.find(TOOL, "mine");
    let plugin = home.find_plugin(TOOL, "tools");
    let items = [Item::Skill(&skill), Item::Plugin(&plugin)];
    let changes = items.map(|item| Change { item, on: false }).to_vec();
    make(&home.places, &[(TOOL, changes)], &mut Vec::new()).unwrap();
    assert_eq!(home.find(TOOL, "mine").state, SkillState::Off);
    assert_eq!(state(&home, "tools"), SkillState::Off);

    assert_eq!(home.report(TOOL).last_backup.unwrap().files.len(), 2);
    restore(&home.places, TOOL).unwrap();
    assert_eq!(home.read(CONFIG), config);
    assert_eq!(home.find(TOOL, "mine").state, SkillState::On);
}

/// What was changed last cannot go back, and nothing else may go back in its place.
#[test]
fn a_broken_file_is_not_passed_over_for_the_other_one() {
    let breaking: [&[u8]; 2] = [b"{ broken", b"\xff\xfe{\0}\0"];
    for broken in breaking {
        let home = FakeHome::new();
        home.skill(".gemini/config/skills/mine");
        install(&home, "tools");
        home.switch(TOOL, "mine", false).unwrap();
        home.switch_plugin(TOOL, "tools", false).unwrap();
        let skills = home.read(SKILLS);

        std::fs::write(home.path(CONFIG), broken).unwrap();
        let report = home.report(TOOL);
        assert_eq!(report.last_backup, None);
        assert_eq!(report.config_errors.len(), 1);
        assert!(restore(&home.places, TOOL).is_err());
        assert_eq!(home.read(SKILLS), skills);
        assert_eq!(std::fs::read(home.path(CONFIG)).unwrap(), broken);

        // The other way round, the broken one does not matter.
        home.switch(TOOL, "mine", true).unwrap();
        let last = home.report(TOOL).last_backup.unwrap();
        assert!(last.files[0].ends_with("skills.json"));
        restore(&home.places, TOOL).unwrap();
        assert_eq!(home.read(SKILLS), skills);
        assert_eq!(std::fs::read(home.path(CONFIG)).unwrap(), broken);
    }
}

#[test]
fn each_of_the_two_files_keeps_its_own_original() {
    let home = FakeHome::new();
    home.skill(".gemini/config/skills/mine");
    install(&home, "tools");
    let texts = [(SKILLS, "{ \"entries\": [], }\n"), (CONFIG, "{}")];
    for (file, text) in texts {
        home.write(file, text);
    }
    for step in 0..12 {
        home.switch(TOOL, "mine", step % 2 == 1).unwrap();
        home.switch_plugin(TOOL, "tools", step % 2 == 1).unwrap();
    }
    for (file, text) in texts {
        let folder = backups::folder_for(&home.places, &home.path(file));
        let original = std::fs::read_to_string(folder.join("original.json"));
        assert_eq!(original.unwrap(), text, "{file}");
        assert_eq!(backups::list(&folder).len(), 10, "{file}");
    }
}

/// These are the other ways in which a plugin asks for something.
#[test]
fn a_plugin_with_sidecars_that_ask_for_more_is_not_switched_on() {
    let asks = [
        (
            "sidecars/worker/sidecar.json",
            r#"{ "agentPermissions": {} }"#,
        ),
        ("sidecars/worker/sidecar.json", r#"{ "arguments": [] }"#),
        ("sidecars.json", "{}"),
    ];
    for (file, text) in asks {
        let home = FakeHome::new();
        install(&home, "tools");
        home.write(&format!("{PLUGINS}/tools/{file}"), text);
        home.write(
            CONFIG,
            r#"{ "plugins": { "tools": { "enabled": false } } }"#,
        );
        let plugin = home.find_plugin(TOOL, "tools");
        assert_eq!(plugin.read_only, Some(ReadOnly::NeedsSetup), "{text}");
        let result = home.switch_plugin(TOOL, "tools", true);
        assert_eq!(result, Err(ChangeError::ReadOnly), "{text}");
    }
}

#[test]
fn a_plugin_can_leave_out_one_of_its_own_skills() {
    let home = FakeHome::new();
    manifest(&home, "tools", json!({}));
    for skill in ["a", "b", "c"] {
        home.skill(&format!("{PLUGINS}/tools/skills/{skill}"));
    }
    let rules = r#"{ "exclude": ["a", "skills/b"], } // fine here"#;
    home.write(&format!("{PLUGINS}/tools/skills.json"), rules);
    let states = ["a", "b", "c"].map(|skill| home.find(TOOL, skill).state);
    assert_eq!(states, [SkillState::Off, SkillState::Off, SkillState::On]);
    assert_eq!(home.find_plugin(TOOL, "tools").state, SkillState::On);
}

/// Nothing outside the plugin is read, whatever is linked in it.
#[test]
fn a_plugin_names_its_parts_itself_and_cannot_lead_out() {
    let home = FakeHome::new();
    let folder = format!("{PLUGINS}/tools");
    // One of these is a skill itself, the other one a folder with skills.
    manifest(&home, "tools", json!({ "skills": ["./single", "./more"] }));
    home.skill(&format!("{folder}/single"));
    home.skill(&format!("{folder}/more/b"));
    let named = "---\nname: reviewer\n---\nChecks";
    home.write(&format!("{folder}/agents/one.md"), named);
    home.write(&format!("{folder}/agents/two/agent.md"), "No name");
    let report = home.report(TOOL);
    let skills: Vec<_> = report.skills.iter().map(|skill| &skill.folder).collect();
    assert_eq!(skills, ["b", "single"]);
    assert_eq!(report.plugins[0].parts.agents, names(&["reviewer", "two"]));

    home.skill("elsewhere/secret");
    home.write("elsewhere/secret.md", "Not for this app");
    install(&home, "linked");
    for place in ["agents", "rules", "skills/more"] {
        home.link(&format!("{PLUGINS}/linked/{place}"), "elsewhere");
    }
    home.link(
        &format!("{PLUGINS}/linked/skills/secret"),
        "elsewhere/secret",
    );
    let plugin = home.find_plugin(TOOL, "linked");
    assert_eq!(plugin.parts, PluginParts::default());
    let skills = home.report(TOOL).skills.into_iter();
    let skills = skills.filter(|skill| skill.plugin.as_deref() == Some("linked"));
    let skills: Vec<_> = skills.map(|skill| skill.folder).collect();
    assert_eq!(skills, ["linked-skill"]);
}

/// The format of agent-plugins.org has other places and other hooks.
#[test]
fn a_plugin_in_the_other_format_is_read_by_its_own_rules() {
    let home = FakeHome::new();
    let folder = format!("{PLUGINS}/tools");
    let schema = "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json";
    let own = json!({ "$schema": schema, "name": "tools", "skills": "./more" });
    manifest(&home, "tools", own);
    home.skill(&format!("{folder}/skills/a"));
    home.skill(&format!("{folder}/more/b"));
    let files = [
        (
            "hooks.json",
            json!({ "hooks": { "Stop": [{}], "PreToolUse": [{}, {}] } }),
        ),
        ("mcp.json", json!({ "mcpServers": { "right": {} } })),
        ("mcp_config.json", json!({ "mcpServers": { "wrong": {} } })),
    ];
    for (file, content) in files {
        home.write(&format!("{folder}/{file}"), &content.to_string());
    }
    let report = home.report(TOOL);
    assert_eq!(report.skills.len(), 1);
    assert_eq!(report.skills[0].folder, "a");
    let expected = PluginParts {
        hooks: names(&["PreToolUse", "PreToolUse", "Stop"]),
        mcp_servers: names(&["right"]),
        ..PluginParts::default()
    };
    assert_eq!(report.plugins[0].parts, expected);
}

/// Windows does not let a file be replaced while another program has it open like this.
#[cfg(windows)]
#[test]
fn if_only_one_of_two_files_could_go_back_neither_does() {
    use std::os::windows::fs::OpenOptionsExt;
    const SHARE_READ: u32 = 1;

    let home = FakeHome::new();
    home.skill(".gemini/config/skills/mine");
    install(&home, "tools");
    home.write(CONFIG, "{ \"userSettings\": {} }");
    let skill = home.find(TOOL, "mine");
    let plugin = home.find_plugin(TOOL, "tools");
    let items = [Item::Skill(&skill), Item::Plugin(&plugin)];
    let changes = items.map(|item| Change { item, on: false }).to_vec();
    make(&home.places, &[(TOOL, changes)], &mut Vec::new()).unwrap();
    let off = [SKILLS, CONFIG].map(|file| home.read(file));
    let last = home.report(TOOL).last_backup;

    for held in [CONFIG, SKILLS] {
        let mut open = std::fs::File::options();
        let open = open.read(true).share_mode(SHARE_READ);
        let open = open.open(home.path(held)).unwrap();
        let result = restore(&home.places, TOOL);
        assert!(matches!(result, Err(ChangeError::Failed { .. })), "{held}");
        drop(open);
        assert_eq!([SKILLS, CONFIG].map(|file| home.read(file)), off);
        // They still belong together.
        assert_eq!(home.report(TOOL).last_backup, last);
    }
    restore(&home.places, TOOL).unwrap();
    assert_eq!(home.read(CONFIG), "{ \"userSettings\": {} }");
    assert_eq!(home.find(TOOL, "mine").state, SkillState::On);
}
