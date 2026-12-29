use std::path::Path;

use serde_json::{Value, json};
use skill_switchboard_lib::adapters;
use skill_switchboard_lib::model::{ChangeError, Plugin, ReadOnly, SkillState, ToolId};
use skill_switchboard_lib::paths::below;

use crate::home::FakeHome;

const TOOL: ToolId = ToolId::ClaudeCode;
const SETTINGS: &str = ".claude/settings.json";

/// Plugins of the marketplace "market", in `cache/<name>`, each with what Claude Code
/// recorded from its marketplace entry.
pub fn install(home: &FakeHome, plugins: &[(&str, Value)]) {
    let record = plugins.iter().map(|(name, entry)| {
        home.folder(&format!("cache/{name}"));
        let install = json!({
            "scope": "user",
            "installPath": home.path(&format!("cache/{name}")),
            "entryDeclarations": entry,
        });
        (format!("{name}@market"), json!([install]))
    });
    let record = json!({ "version": 2, "plugins": Value::Object(record.collect()) });
    home.write(
        ".claude/plugins/installed_plugins.json",
        &record.to_string(),
    );
}

fn manifest(home: &FakeHome, name: &str, manifest: Value) {
    let file = format!("cache/{name}/.claude-plugin/plugin.json");
    home.write(&file, &manifest.to_string());
}

fn values(home: &FakeHome, values: Value) {
    home.write(SETTINGS, &json!({ "enabledPlugins": values }).to_string());
}

fn plugin(home: &FakeHome, name: &str) -> Plugin {
    let mut plugins = home.report(TOOL).plugins;
    plugins.retain(|plugin| plugin.name == name);
    assert_eq!(plugins.len(), 1, "expected one plugin called {name}");
    plugins.remove(0)
}

fn switch(home: &FakeHome, name: &str, on: bool) -> Result<(), ChangeError> {
    adapters::switch(&home.places, &plugin(home, name).id, on)
}

/// One entry of an event, with this many hooks.
fn hooks(count: usize) -> Value {
    json!({ "matcher": "Edit", "hooks": vec![json!({ "type": "command" }); count] })
}

fn names(names: &[&str]) -> Vec<String> {
    names.iter().map(|name| name.to_string()).collect()
}

#[test]
fn switching_a_plugin_changes_only_its_value() {
    let home = FakeHome::new();
    install(&home, &[("tools", json!({})), ("other", json!({}))]);
    home.skill("cache/tools/skills/review");
    let before = "{\n    \"model\": \"fake\",\n    \"enabledPlugins\": {\n        \"other@market\": true,\n        \"tools@market\": true\n    },\n    \"env\": {}\n}\n";
    home.write(SETTINGS, before);

    switch(&home, "tools", false).unwrap();
    let off = before.replace("\"tools@market\": true", "\"tools@market\": false");
    assert_eq!(home.read(SETTINGS), off);
    assert_eq!(plugin(&home, "tools").state, SkillState::Off);
    assert_eq!(home.find(TOOL, "review").state, SkillState::Off);

    // Kept before the change, like for a skill.
    adapters::restore(&home.places, TOOL).unwrap();
    assert_eq!(home.read(SETTINGS), before);
    switch(&home, "tools", false).unwrap();
    switch(&home, "tools", true).unwrap();
    assert_eq!(home.read(SETTINGS), before);
    assert_eq!(home.find(TOOL, "review").state, SkillState::On);
}

#[test]
fn a_plugin_without_a_value_is_off_and_gets_one() {
    let home = FakeHome::new();
    install(&home, &[("tools", json!({}))]);
    assert_eq!(plugin(&home, "tools").state, SkillState::Off);
    switch(&home, "tools", false).unwrap();
    assert!(!home.path(SETTINGS).exists());

    switch(&home, "tools", true).unwrap();
    let settings: Value = serde_json::from_str(&home.read(SETTINGS)).unwrap();
    assert_eq!(
        settings,
        json!({ "enabledPlugins": { "tools@market": true } })
    );
}

#[test]
fn settings_that_are_not_as_documented_are_refused() {
    let refused = [
        r#"{"enabledPlugins": {"tools@market": "yes"}}"#,
        r#"{"enabledPlugins": {"tools@market": ["1.0"]}}"#,
        r#"{"enabledPlugins": {"tools@market": null}}"#,
        r#"{"enabledPlugins": []}"#,
        // The last one counts for Claude Code, and we would edit the first.
        r#"{"enabledPlugins": {}, "enabledPlugins": {}}"#,
        r#"{"enabledPlugins": {"tools@market": false, "tools@market": false}}"#,
    ];
    for text in refused {
        let home = FakeHome::new();
        install(&home, &[("tools", json!({}))]);
        home.write(SETTINGS, text);
        // Claude Code takes everything but `true` as off.
        assert_eq!(plugin(&home, "tools").state, SkillState::Off, "{text}");
        let result = switch(&home, "tools", true);
        assert_eq!(result, Err(ChangeError::UnexpectedShape), "{text}");
        assert_eq!(home.read(SETTINGS), text);
    }
}

#[test]
fn broken_settings_are_never_touched() {
    let home = FakeHome::new();
    install(&home, &[("tools", json!({ "dependencies": ["gone"] }))]);
    home.write(SETTINGS, "{ broken");
    let tools = plugin(&home, "tools");
    assert_eq!(tools.state, SkillState::Unknown);
    assert_eq!(tools.read_only, Some(ReadOnly::BrokenSettings));
    // Nothing is known, so nothing is said to be off.
    assert_eq!(tools.missing, names(&[]));
    let result = switch(&home, "tools", true);
    assert!(matches!(result, Err(ChangeError::BrokenSettings(_))));
    assert_eq!(home.read(SETTINGS), "{ broken");
}

#[test]
fn a_plugin_that_others_need_stays_on() {
    let home = FakeHome::new();
    install(
        &home,
        &[
            ("base", json!({})),
            ("addon", json!({})),
            ("entry", json!({ "dependencies": ["base@^1.2"] })),
            ("loose", json!({ "dependencies": ["base"] })),
            ("top", json!({})),
            ("idle", json!({ "dependencies": ["base@market"] })),
        ],
    );
    manifest(
        &home,
        "addon",
        json!({ "dependencies": ["base@market@^1.2"] }),
    );
    let versioned = json!([{ "name": "addon", "version": "^1.0" }]);
    manifest(&home, "top", json!({ "dependencies": versioned }));
    let all_on = json!({
        "base@market": true, "addon@market": true, "entry@market": true, "top@market": true,
        "loose@market": true, "idle@market": false
    });
    values(&home, all_on);
    let before = home.read(SETTINGS);

    // The same plugins that `claude plugin disable base` names.
    let plugins = names(&["addon", "entry", "loose"]);
    assert_eq!(plugin(&home, "base").needed_by, plugins);
    let refused = switch(&home, "base", false);
    assert_eq!(refused, Err(ChangeError::NeededByPlugins { plugins }));
    assert_eq!(home.read(SETTINGS), before);

    for name in ["top", "addon", "entry", "loose", "base"] {
        switch(&home, name, false).unwrap();
    }
}

#[test]
fn a_plugin_does_not_come_on_without_what_it_needs() {
    let home = FakeHome::new();
    install(
        &home,
        &[
            ("base", json!({})),
            ("addon", json!({ "dependencies": ["base"] })),
        ],
    );
    values(&home, json!({ "base@market": false }));
    let before = home.read(SETTINGS);
    let plugins = names(&["base"]);
    let refused = switch(&home, "addon", true);
    assert_eq!(refused, Err(ChangeError::NeedsPlugins { plugins }));
    assert_eq!(home.read(SETTINGS), before);

    switch(&home, "base", true).unwrap();
    switch(&home, "addon", true).unwrap();
    assert_eq!(plugin(&home, "addon").missing, names(&[]));
}

/// Someone can edit the file by hand, or bring back a backup.
#[test]
fn plugins_that_do_not_load_are_not_said_to_be_on() {
    let home = FakeHome::new();
    install(
        &home,
        &[
            ("base", json!({})),
            ("addon", json!({ "dependencies": ["base"] })),
            ("top", json!({ "dependencies": ["addon"] })),
            ("lost", json!({ "dependencies": ["gone", "far@away"] })),
        ],
    );
    home.skill("cache/top/skills/last");
    let mut settings = json!({ "base@market": false, "addon@market": true, "top@market": true, "lost@market": true });
    values(&home, settings.clone());

    assert_eq!(plugin(&home, "addon").missing, names(&["base"]));
    // "addon" is on, so naming that would not help.
    assert_eq!(plugin(&home, "top").missing, names(&["base"]));
    let not_installed = names(&["far@away", "gone@market"]);
    assert_eq!(plugin(&home, "lost").missing, not_installed);
    assert_eq!(home.find(TOOL, "last").state, SkillState::NotLoaded);
    // Its value can still be changed, which is a way out.
    switch(&home, "top", false).unwrap();
    assert_eq!(home.find(TOOL, "last").state, SkillState::Off);

    settings["base@market"] = json!(true);
    values(&home, settings);
    assert_eq!(home.find(TOOL, "last").state, SkillState::On);
}

#[test]
fn plugins_that_need_each_other_load() {
    let home = FakeHome::new();
    let needs = |name: &str| json!({ "dependencies": [name] });
    install(&home, &[("a", needs("b")), ("b", needs("a"))]);
    values(&home, json!({ "a@market": true, "b@market": true }));
    assert_eq!(plugin(&home, "a").missing, names(&[]));
}

/// Compared with what a session of Claude Code 2.1.358 loads from the same files.
#[test]
fn everything_that_goes_off_with_a_plugin_is_listed() {
    let home = FakeHome::new();
    let entry = json!({
        "relativeSource": "./rich", "strict": true,
        "agents": ["./more/added.md"], "hooks": { "Stop": [hooks(1)] },
        // Ignored next to a plugin.json.
        "mcpServers": { "entry-server": {} },
    });
    install(&home, &[("rich", entry)]);
    manifest(
        &home,
        "rich",
        json!({
            "description": "Made up",
            "skills": ["./extra/"],
            "commands": { "about": { "content": "Hi" }, "status": { "source": "./commands/status.md" } },
            "hooks": ["./cfg/hooks.json", "./hooks/hooks.json", { "PostToolUse": [hooks(2), hooks(1)] }],
            "mcpServers": ["./cfg/mcp.json", { "inline-server": {} }, "./packed.mcpb", "../outside.json"],
            "lspServers": { "fake": {} },
        }),
    );
    home.skill("cache/rich/skills/one");
    home.skill("cache/rich/extra/two");
    for file in ["agents/top.md", "agents/sub/deep.md", "more/added.md"] {
        home.write(&format!("cache/rich/{file}"), "");
    }
    // Not used, because plugin.json lists the commands.
    home.write("cache/rich/commands/unused.md", "");
    home.write("cache/outside.json", r#"{"mcpServers": {"outside": {}}}"#);
    let usual_hooks = json!({ "hooks": { "Stop": [hooks(4)], "Setup": [hooks(1)] } }).to_string();
    let files = [
        (
            "cfg/hooks.json",
            r#"{"hooks": {"PreToolUse": [{"hooks": [{}]}]}}"#,
        ),
        ("cfg/mcp.json", r#"{"mcpServers": {"file-server": {}}}"#),
        ("hooks/hooks.json", &usual_hooks),
        // Both ways to write this file work.
        (".mcp.json", r#"{"usual-server": {}}"#),
    ];
    for (file, text) in files {
        home.write(&format!("cache/rich/{file}"), text);
    }

    let rich = plugin(&home, "rich");
    assert_eq!(rich.description.as_deref(), Some("Made up"));
    assert_eq!(
        rich.location,
        "~/cache/rich".replace('/', std::path::MAIN_SEPARATOR_STR)
    );
    assert_eq!(rich.parts.commands, names(&["about", "status"]));
    assert_eq!(rich.parts.agents, names(&["added", "sub:deep", "top"]));
    // Every hook counts, also several for one event. The usual file is only read once,
    // and the marketplace decides about "Stop".
    let hooks = "PostToolUse PostToolUse PostToolUse PreToolUse Setup Stop";
    assert_eq!(rich.parts.hooks.join(" "), hooks);
    let servers = names(&[
        "file-server",
        "inline-server",
        "packed.mcpb",
        "usual-server",
    ]);
    assert_eq!(rich.parts.mcp_servers, servers);
    assert_eq!(rich.parts.lsp_servers, names(&["fake"]));
    let skills = home.report(TOOL).skills;
    let folders: Vec<_> = skills.iter().map(|skill| skill.folder.as_str()).collect();
    assert_eq!(folders, ["one", "two"]);
}

#[test]
fn a_plugin_without_a_manifest_is_described_by_its_marketplace() {
    let home = FakeHome::new();
    let entry = json!({
        "relativeSource": "./plain",
        "agents": "./custom/helper.md",
        "mcpServers": { "entry-server": {} },
    });
    install(&home, &[("plain", entry)]);
    for file in ["custom/helper.md", "agents/unused.md", "commands/run.md"] {
        home.write(&format!("cache/plain/{file}"), "");
    }
    let parts = plugin(&home, "plain").parts;
    assert_eq!(parts.agents, names(&["helper"]));
    assert_eq!(parts.commands, names(&["run"]));
    assert_eq!(parts.mcp_servers, names(&["entry-server"]));
}

/// Many plugins can share one folder with all skills, such as in anthropics/skills.
#[test]
fn a_plugin_that_is_its_whole_marketplace_only_has_the_skills_listed_there() {
    let home = FakeHome::new();
    let skills = ["./skills/one", "./skills/two"];
    let entry = json!({ "relativeSource": "./", "strict": false, "skills": skills });
    install(&home, &[("picked", entry)]);
    for skill in ["one", "two", "three"] {
        home.skill(&format!("cache/picked/skills/{skill}"));
    }
    let skills = home.report(TOOL).skills;
    let folders: Vec<_> = skills.iter().map(|skill| skill.folder.as_str()).collect();
    assert_eq!(folders, ["one", "two"]);
}

#[test]
fn commands_and_agents_of_the_same_name_are_all_listed() {
    let home = FakeHome::new();
    install(&home, &[("tools", json!({}))]);
    for file in [
        "commands/db/move.md",
        "commands/web/move.md",
        "commands/ship/SKILL.md",
        "commands/notes.txt",
        // Belongs to the skill "ship".
        "commands/ship/notes.md",
        "agents/check/deep/text.md",
        "agents/text.md",
    ] {
        home.write(&format!("cache/tools/{file}"), "");
    }
    let other_name = "---\nname: reviewer\ndescription: Demo\n---\n";
    home.write("cache/tools/agents/check/01-first.md", other_name);
    let parts = plugin(&home, "tools").parts;
    assert_eq!(parts.commands, names(&["db:move", "ship", "web:move"]));
    assert_eq!(
        parts.agents,
        names(&["check:deep:text", "check:reviewer", "text"])
    );
}

/// The name of its folder is only a version, which other plugins have too.
#[test]
fn a_skill_that_is_the_whole_plugin_is_called_like_the_plugin() {
    for own in [json!({}), json!({ "skills": ["./"] })] {
        let home = FakeHome::new();
        install(&home, &[("tools/1.0.0", json!({}))]);
        let file = ".claude/plugins/installed_plugins.json";
        let record = home.read(file).replace("tools/1.0.0@", "tools@");
        home.write(file, &record);
        manifest(&home, "tools/1.0.0", own);
        home.skill("cache/tools/1.0.0");
        let skills = home.report(TOOL).skills;
        assert_eq!(skills.len(), 1);
        assert_eq!(skills[0].folder, "tools");
    }
}

/// Compared with Claude Code 2.1.358, which follows the same links.
#[test]
fn links_in_a_plugin_lead_no_further_than_in_claude_code() {
    let home = FakeHome::new();
    let entry = |name: &str| json!({ "relativeSource": format!("./{name}") });
    install(
        &home,
        &[("tools", entry("tools")), ("alone", entry("alone"))],
    );
    let source = json!({ "source": "directory" });
    let market = json!({ "source": source, "installLocation": home.path("market") });
    let file = ".claude/plugins/known_marketplaces.json";
    home.write(file, &json!({ "market": market }).to_string());

    home.write("market/shared/agents/near.md", "");
    home.write("private/far.md", "");
    home.skill("private/far");
    home.skill("market/shared/skill");
    home.folder("market/tools/skills");
    home.folder("market/tools/commands");
    home.link("market/tools/agents", "market/shared/agents");
    home.link("market/tools/commands/more", "market/shared/agents");
    home.link("market/tools/skills/near", "market/shared/skill");
    home.link("market/tools/skills/far", "private/far");
    home.folder("cache/alone");
    home.link("cache/alone/agents", "private");
    home.write("private/plugin.json", r#"{"description": "Far away"}"#);
    home.link("cache/alone/.claude-plugin", "private");

    let parts = plugin(&home, "tools").parts;
    assert_eq!(parts.agents, names(&["near"]));
    assert_eq!(parts.commands, names(&[]));
    let skills = home.report(TOOL).skills;
    let folders: Vec<_> = skills.iter().map(|skill| skill.folder.as_str()).collect();
    assert_eq!(folders, ["near"]);
    let alone = plugin(&home, "alone");
    assert_eq!(alone.parts.agents, names(&[]));
    assert_eq!(alone.description, None);
}

#[test]
fn a_marketplace_on_this_computer_is_read_where_it_is() {
    let home = FakeHome::new();
    let entry = json!({ "relativeSource": "./plugins/tools" });
    install(&home, &[("tools", entry)]);
    home.skill("cache/tools/skills/copied");
    let market = |kind: &str, path: &str| {
        let source = json!({ "source": kind });
        let market = json!({ "source": source, "installLocation": home.path(path) });
        let file = ".claude/plugins/known_marketplaces.json";
        home.write(file, &json!({ "market": market }).to_string());
    };
    let folders = || {
        let skills = home.report(TOOL).skills.into_iter();
        skills.map(|skill| skill.folder).collect::<Vec<_>>()
    };

    home.skill("my market/plugins/tools/skills/edited");
    for kind in ["directory", "file"] {
        market(kind, "my market");
        assert_eq!(folders(), ["edited"]);
    }
    market("directory", "gone");
    assert_eq!(folders(), ["copied"]);
    // Claude Code reads its own copy of those.
    market("github", "my market");
    assert_eq!(folders(), ["copied"]);
}

/// Whether the value works for these could not be checked without signing in.
#[test]
fn synced_plugins_are_read_only() {
    let home = FakeHome::new();
    home.write(
        ".claude/plugins/synced/account-1/helper/.claude-plugin/plugin.json",
        r#"{"defaultEnabled": false}"#,
    );
    home.folder(".claude/plugins/synced/account-1/plain");
    assert_eq!(plugin(&home, "helper").state, SkillState::Off);
    assert_eq!(plugin(&home, "plain").state, SkillState::On);

    values(&home, json!({ "helper@synced": true }));
    let before = home.read(SETTINGS);
    assert_eq!(plugin(&home, "helper").state, SkillState::On);
    assert_eq!(plugin(&home, "helper").read_only, Some(ReadOnly::Account));
    assert_eq!(switch(&home, "helper", false), Err(ChangeError::ReadOnly));
    assert_eq!(home.read(SETTINGS), before);
}

#[test]
fn files_that_make_no_sense_are_no_reason_to_fail() {
    for text in [
        "",
        "[]",
        "{ broken",
        r#"{"agents": 1, "hooks": [1, null], "dependencies": [{}]}"#,
    ] {
        let home = FakeHome::new();
        install(&home, &[("tools", json!("odd"))]);
        for file in [
            ".claude-plugin/plugin.json",
            ".mcp.json",
            "hooks/hooks.json",
        ] {
            home.write(&format!("cache/tools/{file}"), text);
        }
        home.write(".claude/plugins/known_marketplaces.json", text);
        plugin(&home, "tools");
    }
}

/// This must be clear before the disk is asked, because `//server/share` is on another
/// computer.
#[test]
fn paths_that_lead_away_are_refused_by_their_text() {
    let start = Path::new("plugin");
    for path in ["./cfg/mcp.json", "cfg/./mcp.json", ".//cfg/mcp.json"] {
        assert_eq!(below(start, path), Some(start.join("cfg/mcp.json")));
    }
    assert_eq!(below(start, "./"), Some(start.to_path_buf()));
    for path in ["../x", "./a/../../x", "/x", "//server/share/x"] {
        assert_eq!(below(start, path), None, "{path}");
    }
    if cfg!(windows) {
        for path in ["C:/x", "./Z:/x", r"\\server\share\x"] {
            assert_eq!(below(start, path), None, "{path}");
        }
    }
}
