use serde_json::{Value, json};
use skill_switchboard_lib::adapters;
use skill_switchboard_lib::model::{ChangeError, PluginParts, ReadOnly, SkillState, ToolId};

use crate::home::FakeHome;

const TOOL: ToolId = ToolId::Codex;
const CONFIG: &str = ".codex/config.toml";
const CACHE: &str = ".codex/plugins/cache/market";

/// A plugin with one skill, as `codex plugin add` leaves it.
pub fn install(home: &FakeHome, name: &str) {
    let folder = format!("{CACHE}/{name}/1.0.0");
    manifest(home, &folder, json!({ "name": name }));
    home.skill(&format!("{folder}/skills/{name}-skill"));
}

fn manifest(home: &FakeHome, folder: &str, manifest: Value) {
    home.write(
        &format!("{folder}/.codex-plugin/plugin.json"),
        &manifest.to_string(),
    );
}

fn state(home: &FakeHome, name: &str) -> SkillState {
    let state = home.find_plugin(TOOL, name).state;
    let skill = home.find(TOOL, &format!("{name}-skill"));
    assert_eq!(skill.state, state, "the skill of {name}");
    assert_eq!(skill.read_only, Some(ReadOnly::Plugin));
    state
}

fn names(names: &[&str]) -> Vec<String> {
    names.iter().map(|name| name.to_string()).collect()
}

#[test]
fn the_value_of_the_plugin_comes_before_the_default() {
    let home = FakeHome::new();
    install(&home, "tools");
    let entry = |value: &str| format!("[plugins.\"tools@market\"]\n{value}\n");
    let default = |value| format!("[plugins._default]\nenabled = {value}\n");
    let cases = [
        (entry("enabled = true"), SkillState::On),
        (entry("enabled = false"), SkillState::Off),
        (entry(""), SkillState::On),
        (entry("") + &default(false), SkillState::Off),
        (entry("") + &default(true), SkillState::On),
        (entry("enabled = true") + &default(false), SkillState::On),
        (entry("enabled = false") + &default(true), SkillState::Off),
        (
            entry("enabled = true") + "[features]\nplugins = false\n",
            SkillState::Off,
        ),
    ];
    for (config, expected) in cases {
        home.write(CONFIG, &config);
        assert_eq!(state(&home, "tools"), expected, "{config}");
    }
}

#[test]
fn switching_changes_only_the_value_however_the_entry_is_written() {
    let shapes = [
        "# mine\n[plugins.\"tools@market\"] # keep\nenabled = true # for now\n\n[tui]\ntheme = \"fake\"\n",
        "[plugins.'tools@market']\r\nenabled   =   true\r\nremote_plugin_id = \"fake\"\r\n",
        "[plugins]\n\"tools@market\" = { enabled = true }\n",
        "[plugins]\n\"tools@market\".enabled = true\n",
        "plugins.\"tools@market\".enabled = true\nmodel = \"fake\"",
        "plugins = { \"tools@market\" = { enabled = true }, \"other@market\" = { } }\n",
        "[plugins.\"tools@market\"]\n[plugins.\"tools@market\".mcp_servers.fake]\nenabled = true\n",
    ];
    for before in shapes {
        let home = FakeHome::new();
        install(&home, "tools");
        home.write(CONFIG, before);
        assert_eq!(state(&home, "tools"), SkillState::On, "{before}");

        home.switch_plugin(TOOL, "tools", false).unwrap();
        assert_eq!(state(&home, "tools"), SkillState::Off, "{before}");
        let off = home.read(CONFIG);
        home.switch_plugin(TOOL, "tools", true).unwrap();
        assert_eq!(state(&home, "tools"), SkillState::On, "{before}");
        if !before.contains("mcp_servers") {
            assert_eq!(off, before.replacen("true", "false", 1));
            assert_eq!(home.read(CONFIG), before);
        }
    }
}

#[test]
fn an_entry_without_a_value_gets_one() {
    let cases = [
        (
            "[plugins.\"tools@market\"]\r\nremote_plugin_id = \"fake\"\r\n",
            "[plugins.\"tools@market\"]\r\nenabled = false\r\nremote_plugin_id = \"fake\"\r\n",
        ),
        (
            "[plugins.\"tools@market\"] # mine",
            "[plugins.\"tools@market\"] # mine\nenabled = false\n",
        ),
        (
            "plugins = { \"tools@market\" = {} }\n",
            "plugins = { \"tools@market\" = { enabled = false } }\n",
        ),
        (
            "[plugins]\n\"tools@market\" = { remote_plugin_id = \"fake\" }\n",
            "[plugins]\n\"tools@market\" = { enabled = false, remote_plugin_id = \"fake\" }\n",
        ),
    ];
    for (before, after) in cases {
        let home = FakeHome::new();
        install(&home, "tools");
        home.write(CONFIG, before);
        home.switch_plugin(TOOL, "tools", true).unwrap();
        assert_eq!(home.read(CONFIG), before, "it was already on");
        home.switch_plugin(TOOL, "tools", false).unwrap();
        assert_eq!(home.read(CONFIG), after);
        assert_eq!(state(&home, "tools"), SkillState::Off);
        adapters::restore(&home.places, TOOL).unwrap();
        assert_eq!(home.read(CONFIG), before);
    }
}

#[test]
fn shapes_we_cannot_add_to_are_refused() {
    for config in [
        "[plugins]\n\"tools@market\".remote_plugin_id = \"fake\"\n",
        "[plugins.\"tools@market\".mcp_servers.fake]\nenabled = true\n",
    ] {
        let home = FakeHome::new();
        install(&home, "tools");
        home.write(CONFIG, config);
        assert_eq!(state(&home, "tools"), SkillState::On);
        let result = home.switch_plugin(TOOL, "tools", false);
        assert_eq!(result, Err(ChangeError::UnexpectedShape), "{config}");
        assert_eq!(home.read(CONFIG), config);
    }
}

#[test]
fn a_plugin_stays_off_when_all_plugins_are() {
    let home = FakeHome::new();
    install(&home, "tools");
    let config = "[features]\nplugins = false\n\n[plugins.\"tools@market\"]\nenabled = false\n";
    home.write(CONFIG, config);
    let result = home.switch_plugin(TOOL, "tools", true);
    assert!(
        matches!(result, Err(ChangeError::OtherRule { file, .. }) if file.ends_with("config.toml"))
    );
    assert_eq!(home.read(CONFIG), config);
}

/// Codex 0.179.0 does not start with any of these, so nothing may be written.
#[test]
fn values_of_the_wrong_kind_are_an_error_in_the_file() {
    let broken = [
        "[plugins.\"tools@market\"]\nenabled = \"secret-value\"\n",
        "[plugins.\"other@market\"]\nenabled = 0\n",
        "[plugins]\n\"tools@market\" = true\n",
        "[plugins._default]\nenabled = \"no\"\n",
        "plugins = false\n",
        "[features]\nplugins = \"no\"\n",
        "skills = 1\n",
        "[skills]\nbundled = false\n",
        "[skills.bundled]\nenabled = \"no\"\n",
        "[skills]\nconfig = [\"a\"]\n",
        "[skills.config]\nname = \"a\"\nenabled = false\n",
        "[[skills.config]]\nname = \"a\"\n",
        "[[skills.config]]\nname = \"a\"\nenabled = \"secret-value\"\n",
        "[[skills.config]]\npath = 5\nenabled = false\n",
        "[plugins.\"tools@market\"]\nenabled = true\n[plugins.\"tools@market\"]\nenabled = true\n",
    ];
    for config in broken {
        let home = FakeHome::new();
        install(&home, "tools");
        home.skill(".codex/skills/mine");
        home.write(CONFIG, config);
        let error = home.config_error(TOOL).expect(config);
        assert!(error.position.is_some(), "{config}");
        assert!(!error.message.contains("secret"), "{}", error.message);

        assert_eq!(home.find(TOOL, "mine").state, SkillState::Unknown);
        let plugin = home.find_plugin(TOOL, "tools");
        assert_eq!(plugin.state, SkillState::Unknown);
        assert_eq!(plugin.read_only, Some(ReadOnly::BrokenSettings));
        for result in [
            home.switch(TOOL, "mine", false),
            home.switch_plugin(TOOL, "tools", false),
        ] {
            assert!(
                matches!(result, Err(ChangeError::BrokenSettings(_))),
                "{config}"
            );
        }
        assert_eq!(home.read(CONFIG), config);
    }
}

#[test]
fn only_plugins_that_codex_loads_are_listed() {
    let home = FakeHome::new();
    for name in ["tools", "left-over", "no-manifest", "broken"] {
        install(&home, name);
    }
    home.write(
        &format!("{CACHE}/broken/1.0.0/.codex-plugin/plugin.json"),
        "{",
    );
    // Without the schema, this one is not in the format of agent-plugins.org.
    let folder = format!("{CACHE}/no-manifest/1.0.0");
    std::fs::remove_dir_all(home.path(&format!("{folder}/.codex-plugin"))).unwrap();
    home.write(
        &format!("{folder}/plugin.json"),
        r#"{ "name": "no-manifest" }"#,
    );
    let entries = ["tools", "no-manifest", "broken", "gone"];
    let entries = entries.map(|name| format!("[plugins.\"{name}@market\"]\nenabled = true\n"));
    home.write(CONFIG, &entries.concat());

    let report = home.report(TOOL);
    assert_eq!(report.plugins.len(), 1);
    assert_eq!(report.plugins[0].id, "codex/plugins/tools@market");
    assert_eq!(report.skills.len(), 1);
    assert_eq!(
        report.skills[0].id,
        "codex/plugin/tools@market/skills/tools-skill"
    );
}

#[test]
fn the_newest_version_counts() {
    let cases: [(&[&str], &str); 5] = [
        (&["1.2.0", "1.10.0"], "1.10.0"),
        (&["1.0.0-beta", "1.0.0"], "1.0.0"),
        (&["1.2.0", "abc"], "abc"),
        (&["9.0.0", "local", "zzz"], "local"),
        // A copy made by hand, which Codex passes over.
        (&["1.0.0", "1.0.0 - Copy"], "1.0.0"),
    ];
    for (versions, newest) in cases {
        let home = FakeHome::new();
        home.write(CONFIG, "[plugins.\"tools@market\"]\n");
        for version in versions {
            let folder = format!("{CACHE}/tools/{version}");
            manifest(&home, &folder, json!({ "name": "tools" }));
        }
        let plugin = home.find_plugin(TOOL, "tools");
        assert!(plugin.location.ends_with(newest), "{}", plugin.location);
    }
}

#[test]
fn a_plugin_of_the_account_is_only_shown() {
    let home = FakeHome::new();
    install(&home, "tools");
    let receipt = format!("{CACHE}/tools/.codex-remote-plugin-install.json");
    home.write(&receipt, r#"{ "schema_version": 1 }"#);
    // It has no entry, and only the account knows whether it is on.
    let plugin = home.find_plugin(TOOL, "tools");
    assert_eq!(plugin.state, SkillState::Unknown);
    assert_eq!(plugin.read_only, Some(ReadOnly::Account));
    let result = home.switch_plugin(TOOL, "tools", false);
    assert_eq!(result, Err(ChangeError::ReadOnly));

    // Switched off for this computer.
    home.write(CONFIG, "[plugins.\"tools@market\"]\nenabled = false\n");
    assert_eq!(state(&home, "tools"), SkillState::Off);
}

#[test]
fn everything_that_goes_off_with_a_plugin_is_named() {
    let home = FakeHome::new();
    home.write(CONFIG, "[plugins.\"tools@market\"]\n");
    let folder = format!("{CACHE}/tools/1.0.0");
    let hooks = json!({ "hooks": { "Stop": [{ "hooks": [{}, {}] }] } });
    home.write(&format!("{folder}/hooks/hooks.json"), &hooks.to_string());
    home.write(
        &format!("{folder}/.mcp.json"),
        r#"{ "mcpServers": { "usual": {} } }"#,
    );
    home.write(
        &format!("{folder}/.app.json"),
        r#"{ "apps": { "fake-app": { "id": "a" } } }"#,
    );
    // Codex does not load these.
    home.write(&format!("{folder}/agents/checker.md"), "Checks");

    manifest(&home, &folder, json!({ "description": "Fake" }));
    let plugin = home.find_plugin(TOOL, "tools");
    assert_eq!(plugin.description.as_deref(), Some("Fake"));
    let expected = PluginParts {
        hooks: names(&["Stop", "Stop"]),
        mcp_servers: names(&["usual"]),
        apps: names(&["fake-app"]),
        ..PluginParts::default()
    };
    assert_eq!(plugin.parts, expected);

    // What the manifest says replaces the usual files.
    let own = json!({ "mcpServers": { "own": {} }, "hooks": [], "apps": "./other.json" });
    manifest(&home, &folder, own);
    let expected = PluginParts {
        // An empty list says nothing, so the usual file counts.
        hooks: names(&["Stop", "Stop"]),
        mcp_servers: names(&["own"]),
        ..PluginParts::default()
    };
    assert_eq!(home.find_plugin(TOOL, "tools").parts, expected);
}

#[test]
fn skills_are_found_where_codex_looks() {
    let home = FakeHome::new();
    home.write(CONFIG, "[plugins.\"tools@market\"]\n");
    let folder = format!("{CACHE}/tools/1.0.0");
    for skill in [
        "skills/a",
        "skills/group/b",
        "skills/.hidden/c",
        "more/d",
        ".codex-plugin/migrated-command-skills/source-command-e",
    ] {
        home.skill(&format!("{folder}/{skill}"));
    }
    home.skill("elsewhere/secret");
    home.link(&format!("{folder}/skills/link"), "elsewhere/secret");
    let listed = |own: Value| {
        manifest(&home, &folder, own);
        let mut found: Vec<_> = home
            .report(TOOL)
            .skills
            .into_iter()
            .map(|skill| skill.folder)
            .collect();
        found.sort();
        found
    };
    assert_eq!(listed(json!({})), names(&["a", "b", "source-command-e"]));
    assert_eq!(
        listed(json!({ "skills": ["./more", "../../../../../../elsewhere"] })),
        names(&["d", "source-command-e"])
    );
    // A folder that is a skill itself.
    assert_eq!(
        listed(json!({ "skills": "./skills/a" })),
        names(&["a", "source-command-e"])
    );

    // The other format has only one place, and no folders in folders.
    let schema = "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json";
    let other = json!({ "$schema": schema, "name": "tools" });
    home.write(&format!("{folder}/plugin.json"), &other.to_string());
    assert_eq!(listed(json!({ "skills": "./more" })), names(&["a"]));
}

/// Codex 0.179.0 passes over all of these and uses the usual places instead.
#[test]
fn paths_that_codex_does_not_accept_are_passed_over() {
    let home = FakeHome::new();
    home.write(CONFIG, "[plugins.\"tools@market\"]\n");
    let folder = format!("{CACHE}/tools/1.0.0");
    home.skill(&format!("{folder}/skills/usual"));
    home.skill(&format!("{folder}/more/own"));
    let servers = |name: &str| json!({ "mcpServers": { name: {} } }).to_string();
    home.write(&format!("{folder}/.mcp.json"), &servers("usual"));
    home.write(&format!("{folder}/own.json"), &servers("own"));
    let listed = |skills: Value, servers: Value| {
        manifest(
            &home,
            &folder,
            json!({ "skills": skills, "mcpServers": servers }),
        );
        let report = home.report(TOOL);
        let skills = report.skills.iter().map(|skill| skill.folder.clone());
        let servers = report.plugins[0].parts.mcp_servers.clone();
        (skills.collect::<Vec<_>>(), servers)
    };
    let own = (names(&["own"]), names(&["own"]));
    assert_eq!(listed(json!("./more"), json!("./own.json")), own);
    let usual = (names(&["usual"]), names(&["usual"]));
    for (skills, servers) in [
        (json!("more"), json!("own.json")),
        (json!("./more/../more"), json!("./x/../own.json")),
        (json!({ "a": "./more" }), json!(["./own.json"])),
        (json!(5), json!(true)),
    ] {
        assert_eq!(listed(skills.clone(), servers), usual, "{skills}");
    }
}

/// The format of agent-plugins.org has its hooks and servers somewhere else.
#[test]
fn a_plugin_in_the_other_format_is_read_by_its_own_rules() {
    let home = FakeHome::new();
    home.write(CONFIG, "[plugins.\"tools@market\"]\n");
    let folder = format!("{CACHE}/tools/1.0.0");
    let hooks = json!({ "hooks": { "Stop": [{ "hooks": [{}] }] } });
    let own = json!({
        "$schema": "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json",
        "name": "tools",
        "hooks": { "hooks": { "Wrong": [{ "hooks": [{}] }] } },
        "extensions": { "com.openai": { "hooks": "./codex-hooks.json" } },
    });
    let servers = |name: &str| json!({ "mcpServers": { name: {} } });
    for (file, content) in [
        ("plugin.json", own),
        ("codex-hooks.json", hooks),
        ("mcp.json", servers("right")),
        (".mcp.json", servers("wrong")),
    ] {
        home.write(&format!("{folder}/{file}"), &content.to_string());
    }
    let expected = PluginParts {
        hooks: names(&["Stop"]),
        mcp_servers: names(&["right"]),
        ..PluginParts::default()
    };
    assert_eq!(home.find_plugin(TOOL, "tools").parts, expected);
}

#[test]
fn a_rule_of_the_user_can_switch_off_one_skill_of_a_plugin() {
    let home = FakeHome::new();
    install(&home, "tools");
    let rule = |name| {
        format!(
            "[plugins.\"tools@market\"]\nenabled = true\n[[skills.config]]\nname = \"{name}\"\nenabled = false\n"
        )
    };
    home.write(CONFIG, &rule("tools:name-of-tools-skill"));
    assert_eq!(home.find(TOOL, "tools-skill").state, SkillState::Off);
    assert_eq!(home.find_plugin(TOOL, "tools").state, SkillState::On);
    // Codex wants the full name.
    home.write(CONFIG, &rule("name-of-tools-skill"));
    assert_eq!(home.find(TOOL, "tools-skill").state, SkillState::On);
}
