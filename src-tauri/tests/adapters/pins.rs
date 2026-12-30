use skill_switchboard_lib::model::{ChangeError, Language, Theme, ToolId};
use skill_switchboard_lib::{adapters, memory};

use crate::home::FakeHome;

const TOOLS: [ToolId; 3] = [ToolId::ClaudeCode, ToolId::Codex, ToolId::Antigravity];
const STATE: &str = "app-data/state.json";

fn home() -> FakeHome {
    let home = FakeHome::new();
    home.skill(".agents/skills/tidy");
    home.link(".claude/skills/tidy", ".agents/skills/tidy");
    home.skill(".claude/skills/other");
    home.folder(".codex");
    home.folder(".gemini/config");
    let install = serde_json::json!({ "scope": "user", "installPath": home.path("cache/tools") });
    let record = serde_json::json!({ "plugins": { "tools@market": [install] } });
    let file = ".claude/plugins/installed_plugins.json";
    home.write(file, &record.to_string());
    home
}

fn pin(home: &FakeHome, id: &str, on: bool) -> Result<(), ChangeError> {
    adapters::pin(&home.places, &[id.to_string()], on)
}

fn plugin_is_pinned(home: &FakeHome) -> bool {
    home.report(ToolId::ClaudeCode).plugins[0].pinned
}

#[test]
fn a_pinned_skill_is_pinned_in_every_tool() {
    let home = home();
    let id = home.find(ToolId::Codex, "tidy").id;
    pin(&home, &id, true).unwrap();
    for tool in TOOLS {
        assert!(home.find(tool, "tidy").pinned, "{tool:?}");
    }
    assert!(!home.find(ToolId::ClaudeCode, "other").pinned);
    assert!(!plugin_is_pinned(&home));

    let id = home.find(ToolId::Antigravity, "tidy").id;
    pin(&home, &id, false).unwrap();
    for tool in TOOLS {
        assert!(!home.find(tool, "tidy").pinned, "{tool:?}");
    }
}

#[test]
fn pins_are_only_kept_in_the_data_of_the_app() {
    let home = home();
    let outside = || {
        let mut found = home.snapshot();
        found.retain(|(path, _)| !path.starts_with(home.path("app-data")));
        found
    };
    let before = outside();
    let plugin = home.report(ToolId::ClaudeCode).plugins.remove(0).id;
    let skill = home.find(ToolId::ClaudeCode, "tidy").id;
    adapters::pin(&home.places, &[plugin.clone(), skill], true).unwrap();
    assert!(plugin_is_pinned(&home));
    assert!(home.find(ToolId::ClaudeCode, "tidy").pinned);
    assert_eq!(outside(), before);
    // No backup of a settings file either, because none was changed.
    let app_data = home.snapshot_of("app-data");
    assert_eq!(app_data.len(), 1, "{app_data:?}");

    pin(&home, &plugin, false).unwrap();
    assert!(!plugin_is_pinned(&home));
    assert!(home.find(ToolId::ClaudeCode, "tidy").pinned);
}

#[test]
fn only_what_is_listed_can_be_pinned() {
    let home = home();
    for id in ["tidy", "../../secret", "claude-code/personal/gone", ""] {
        assert_eq!(pin(&home, id, true), Err(ChangeError::NotFound), "{id}");
    }
    assert!(!home.path(STATE).exists());
}

#[test]
fn a_pin_comes_back_with_its_skill() {
    let home = home();
    let id = home.find(ToolId::ClaudeCode, "other").id;
    pin(&home, &id, true).unwrap();
    std::fs::remove_dir_all(home.path(".claude/skills/other")).unwrap();
    let id = home.find(ToolId::ClaudeCode, "tidy").id;
    pin(&home, &id, true).unwrap();
    pin(&home, &id, false).unwrap();
    home.skill(".claude/skills/other");
    assert!(home.find(ToolId::ClaudeCode, "other").pinned);
}

#[test]
fn pins_and_other_choices_do_not_forget_each_other() {
    let home = home();
    memory::change(&home.places, |memory| memory.theme = Theme::Nord).unwrap();
    let id = home.find(ToolId::ClaudeCode, "tidy").id;
    pin(&home, &id, true).unwrap();
    memory::change(&home.places, |memory| memory.language = Some(Language::En)).unwrap();
    assert!(memory::load(&home.places).theme == Theme::Nord);
    assert!(home.find(ToolId::ClaudeCode, "tidy").pinned);

    // Another version of the app may keep them in another way.
    home.write(STATE, r#"{"theme": "nord", "pins": ["tidy"]}"#);
    assert!(memory::load(&home.places).theme == Theme::Nord);
    assert!(!home.find(ToolId::ClaudeCode, "tidy").pinned);
}
