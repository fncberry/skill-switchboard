//! Saving which skills and plugins are on, and going back to that.

use std::path::Path;

use serde_json::{Value, json};
use skill_switchboard_lib::adapters::{overview, restore};
use skill_switchboard_lib::memory;
use skill_switchboard_lib::model::{
    ChangeError, Halt, PresetError, PresetInfo, PresetItem, Preview, Refusal, SkillState, Theme,
    ToolId, ToolPreview,
};
use skill_switchboard_lib::paths::Places;
use skill_switchboard_lib::presets::{self, Loaded, delete, overwrite, preview, rename, save};
use skill_switchboard_lib::safe_write::{Edit, change_all_or_none, change_files};

use crate::home::FakeHome;
use crate::{antigravity_plugins, claude_plugins, codex_plugins};

pub const TOOLS: [ToolId; 3] = [ToolId::ClaudeCode, ToolId::Codex, ToolId::Antigravity];
const FILE: &str = "app-data/presets.json";

/// The settings files, each with something of the user in it.
pub const SETTINGS: [(&str, &str); 4] = [
    (
        ".claude/settings.json",
        "{\n  \"env\": { \"KEY\": \"secret\" },\n  \"skillOverrides\": {\n    \"tidy\": \"name-only\"\n  },\n  \"enabledPlugins\": { \"base@market\": true, \"tools@market\": true }\n}\n",
    ),
    (
        ".codex/config.toml",
        "# mine\nkey = \"secret\"\n\n[plugins.\"tools@market\"]\nenabled = true # for now\n",
    ),
    (
        ".gemini/config/skills.json",
        "{\n  // mine\n  \"entries\": [],\n}\n",
    ),
    (
        ".gemini/config/config.json",
        "{\n  \"userSettings\": { \"key\": \"secret\" },\n  \"plugins\": { \"tools\": { \"enabled\": true } }\n}\n",
    ),
];

/// In each tool the skills "tidy" and "other" and the plugin "tools", all on. In Claude
/// Code it needs the plugin "base".
pub fn home() -> FakeHome {
    let home = FakeHome::new();
    for name in ["tidy", "other"] {
        home.skill(&format!(".agents/skills/{name}"));
        home.skill(&format!(".claude/skills/{name}"));
    }
    let needs = json!({ "dependencies": ["base"] });
    claude_plugins::install(&home, &[("base", json!({})), ("tools", needs)]);
    antigravity_plugins::install(&home, "tools");
    codex_plugins::install(&home, "tools");
    for (file, text) in SETTINGS {
        home.write(file, text);
    }
    home
}

pub fn settings(home: &FakeHome) -> Vec<String> {
    SETTINGS.iter().map(|(file, _)| home.read(file)).collect()
}

/// Everything outside the folder of the app.
fn outside(home: &FakeHome) -> Vec<(std::path::PathBuf, String)> {
    let mut found = home.snapshot();
    found.retain(|(path, _)| !path.starts_with(home.path("app-data")));
    found
}

pub fn switch_all(home: &FakeHome, on: bool) {
    for tool in TOOLS {
        // In the order of the lists, like a preset does it.
        home.switch(tool, "other", on).unwrap();
        home.switch(tool, "tidy", on).unwrap();
        home.switch_plugin(tool, "tools", on).unwrap();
    }
}

/// Saves the present state of all tools. Returns the ID.
pub fn saved(home: &FakeHome, name: &str) -> String {
    save(&home.places, name, &TOOLS).unwrap();
    find(home, name).id
}

fn find(home: &FakeHome, name: &str) -> PresetInfo {
    let mut presets = presets::list(&home.places).list;
    presets.retain(|preset| preset.name == name);
    assert_eq!(presets.len(), 1, "expected one preset called {name}");
    presets.remove(0)
}

/// Without a way back. See `undoing.rs` for that.
fn load(places: &Places, id: &str, shown: Option<&Preview>) -> Result<(), PresetError> {
    presets::load(places, id, shown, &mut Loaded::default())
}

/// Loads a preset like the window does: first look, then agree.
fn look_and_load(home: &FakeHome, id: &str) -> Result<(), PresetError> {
    let shown = preview(&home.places, id)?;
    load(&home.places, id, Some(&shown))
}

pub fn halt(result: Result<(), PresetError>) -> Halt {
    match result {
        Err(PresetError::Halted(halt)) => *halt,
        other => panic!("{other:?}"),
    }
}

fn tool(home: &FakeHome, id: &str, tool: ToolId) -> ToolPreview {
    let mut tools = preview(&home.places, id).unwrap().tools;
    tools.retain(|preview| preview.tool == tool);
    tools.remove(0)
}

fn names(items: &[PresetItem]) -> String {
    let name = |item: &PresetItem| match item.plugin {
        true => format!("plugin {}", item.name),
        false => item.name.clone(),
    };
    items.iter().map(name).collect::<Vec<_>>().join(", ")
}

pub fn backups(home: &FakeHome, settings: &str) -> usize {
    let folder = home.path(&format!("app-data/backups/~/{settings}"));
    let names = std::fs::read_dir(folder).into_iter().flatten();
    names
        .filter(|entry| {
            let name = entry.as_ref().unwrap().file_name();
            !name.to_string_lossy().starts_with("original")
        })
        .count()
}

#[test]
fn a_preset_brings_back_what_was_on_and_one_restore_undoes_it() {
    let home = home();
    let all_on = saved(&home, "All on");
    let before = settings(&home);
    switch_all(&home, false);
    let off = settings(&home);
    let kept: Vec<_> = SETTINGS.map(|(file, _)| backups(&home, file)).into();

    look_and_load(&home, &all_on).unwrap();
    for tool in TOOLS {
        for skill in ["tidy", "other"] {
            assert_ne!(home.find(tool, skill).state, SkillState::Off, "{tool:?}");
        }
        assert_eq!(home.find_plugin(tool, "tools").state, SkillState::On);
    }
    // Also "name-only", the comments, and everything else of the user.
    assert_eq!(settings(&home), before);

    // However many were switched, there is one more backup of each file.
    let now: Vec<_> = SETTINGS.map(|(file, _)| backups(&home, file)).into();
    let one_more: Vec<_> = kept.iter().map(|count| count + 1).collect();
    assert_eq!(now, one_more);
    for tool in TOOLS {
        restore(&home.places, tool).unwrap();
    }
    assert_eq!(settings(&home), off);
}

#[test]
fn a_preset_can_switch_off_and_add_what_is_not_in_the_files_yet() {
    let home = home();
    switch_all(&home, false);
    let off = settings(&home);
    let id = saved(&home, "All off");
    for (file, text) in SETTINGS {
        home.write(file, text);
    }
    let shown = tool(&home, &id, ToolId::Antigravity);
    assert_eq!(
        names(&shown.turn_off),
        "name-of-other, name-of-tidy, plugin tools"
    );
    assert!(shown.turn_on.is_empty());
    look_and_load(&home, &id).unwrap();
    assert_eq!(settings(&home), off);

    // Now there is nothing to do, and nothing is written.
    let everything = home.snapshot();
    let shown = preview(&home.places, &id).unwrap();
    assert!(
        shown
            .tools
            .iter()
            .all(|tool| tool.turn_on.is_empty() && tool.turn_off.is_empty())
    );
    load(&home.places, &id, Some(&shown)).unwrap();
    assert_eq!(home.snapshot(), everything);
}

#[test]
fn only_ids_of_what_can_be_switched_are_saved_and_only_in_the_data_of_the_app() {
    let home = home();
    // Neither of them can be switched.
    home.skill(".codex/skills/.system/built-in");
    antigravity_plugins::install(&home, "waiting");
    antigravity_plugins::needs_a_key(&home, "waiting");
    home.switch(ToolId::Codex, "other", false).unwrap();
    let before = outside(&home);
    save(&home.places, "  My\n preset ", &TOOLS).unwrap();
    let id = find(&home, "My preset").id;
    assert_eq!(outside(&home), before);

    let file: Value = serde_json::from_str(&home.read(FILE)).unwrap();
    let on_in = |start: &str, plugin: &str| {
        json!({
            format!("{start}/other"): true,
            format!("{start}/tidy"): true,
            plugin: true,
        })
    };
    let mut claude = on_in("claude-code/personal", "claude-code/plugins/tools@market");
    claude["claude-code/plugins/base@market"] = json!(true);
    let mut codex = on_in("codex/shared", "codex/plugins/tools@market");
    codex["codex/shared/other"] = json!(false);
    let antigravity = on_in("antigravity", "antigravity/plugins/tools");
    let tools = json!({ "claude-code": claude, "antigravity": antigravity, "codex": codex });
    let preset = json!({ "id": id, "name": "My preset", "tools": tools });
    assert_eq!(file, json!({ "presets": [preset] }));

    let info = find(&home, "My preset");
    assert_eq!((info.tools, info.size), (TOOLS.into(), 10));
}

/// Version 0.2.0 had Antigravity before Codex, also in the file with the presets.
#[test]
fn a_preset_in_an_older_order_works_and_is_shown_in_the_order_of_the_window() {
    let home = home();
    save(&home.places, "Older", &TOOLS).unwrap();
    let id = find(&home, "Older").id;
    let mut file: Value = serde_json::from_str(&home.read(FILE)).unwrap();
    let states = file["presets"][0]["tools"].take();
    let [claude, codex, antigravity] =
        ["claude-code", "codex", "antigravity"].map(|tool| &states[tool]);
    let older = format!(
        r#"{{"presets": [{{"id": "{id}", "name": "Older", "tools":
            {{"claude-code": {claude}, "antigravity": {antigravity}, "codex": {codex}}}}}]}}"#
    );
    home.write(FILE, &older);
    let before = settings(&home);
    switch_all(&home, false);
    let off = settings(&home);

    assert_eq!(find(&home, "Older").tools, TOOLS);
    let shown = preview(&home.places, &id).unwrap();
    let tools: Vec<_> = shown.tools.iter().map(|preview| preview.tool).collect();
    assert_eq!(tools, TOOLS);
    let mut loaded = Loaded::default();
    presets::load(&home.places, &id, Some(&shown), &mut loaded).unwrap();
    assert_eq!(settings(&home), before);
    // Antigravity has two files, but is one tool.
    assert_eq!(loaded.tools_left(), TOOLS);
    presets::undo(&home.places, &mut loaded).unwrap();
    assert_eq!(settings(&home), off);
    // Looking at a preset and loading it does not write it anew.
    assert_eq!(home.read(FILE), older);

    // The order in which the tools were picked does not matter.
    let picked = [ToolId::Antigravity, ToolId::Codex];
    save(&home.places, "Picked", &picked).unwrap();
    assert_eq!(find(&home, "Picked").tools, TOOLS[1..]);
}

#[test]
fn only_the_chosen_tools_are_saved_and_changed() {
    let home = home();
    assert_eq!(save(&home.places, "None", &[]), Err(PresetError::NoTools));
    save(&home.places, "One", &[ToolId::Codex]).unwrap();
    let id = find(&home, "One").id;
    switch_all(&home, false);
    let off = settings(&home);

    look_and_load(&home, &id).unwrap();
    assert_eq!(
        home.find_plugin(ToolId::Codex, "tools").state,
        SkillState::On
    );
    let now = settings(&home);
    assert_ne!(now[1], off[1]);
    assert_eq!((&now[0], &now[2..]), (&off[0], &off[2..]));
}

#[test]
fn what_is_new_stays_as_it_is_and_what_is_gone_is_skipped() {
    let home = home();
    let id = saved(&home, "Before");
    switch_all(&home, false);
    for name in [".agents/skills", ".claude/skills"] {
        home.skill(&format!("{name}/new-on"));
        home.skill(&format!("{name}/new-off"));
        std::fs::remove_dir_all(home.path(&format!("{name}/other"))).unwrap();
    }
    std::fs::remove_dir_all(home.path(".gemini/config/plugins/tools")).unwrap();
    for tool in TOOLS {
        home.switch(tool, "new-off", false).unwrap();
    }

    for one in TOOLS {
        let shown = tool(&home, &id, one);
        assert_eq!(names(&shown.added), "name-of-new-off, name-of-new-on");
        // The name went with the skill, so it is called by its folder.
        let (turn_on, missing) = match one {
            ToolId::Antigravity => ("name-of-tidy", "other, plugin tools"),
            _ => ("name-of-tidy, plugin tools", "other"),
        };
        assert_eq!(names(&shown.turn_on), turn_on);
        assert_eq!(names(&shown.missing), missing);
    }
    look_and_load(&home, &id).unwrap();
    for one in TOOLS {
        assert_ne!(home.find(one, "tidy").state, SkillState::Off);
        assert_eq!(home.find(one, "new-on").state, SkillState::On);
        assert_eq!(home.find(one, "new-off").state, SkillState::Off);
    }

    // A tool that is not there any more has nothing but missing things.
    std::fs::remove_dir_all(home.path(".codex")).unwrap();
    let shown = tool(&home, &id, ToolId::Codex);
    assert!(!shown.installed && shown.turn_on.is_empty());
    assert_eq!(names(&shown.missing), "plugin tools@market, other, tidy");
}

#[test]
fn what_cannot_be_switched_any_more_is_named_and_skipped() {
    let home = home();
    let id = saved(&home, "Before");
    home.switch_plugin(ToolId::Antigravity, "tools", false)
        .unwrap();
    home.switch(ToolId::Antigravity, "tidy", false).unwrap();
    // An update brought something that needs a key.
    antigravity_plugins::needs_a_key(&home, "tools");
    let shown = tool(&home, &id, ToolId::Antigravity);
    assert_eq!(names(&shown.locked), "plugin tools");
    assert_eq!(names(&shown.turn_on), "name-of-tidy");
    look_and_load(&home, &id).unwrap();
    assert_eq!(
        home.find_plugin(ToolId::Antigravity, "tools").state,
        SkillState::Off
    );
    assert_eq!(home.find(ToolId::Antigravity, "tidy").state, SkillState::On);
}

#[test]
fn nothing_is_written_if_one_file_has_a_problem() {
    for (tool, file, broken) in [
        (ToolId::ClaudeCode, 0, "{ \"env\": }"),
        (ToolId::Codex, 1, "key = "),
        (ToolId::Antigravity, 2, "{ \"exclude\": [ }"),
        (ToolId::Antigravity, 3, "{ \"plugins\": [] }"),
    ] {
        let home = home();
        let id = saved(&home, "Before");
        switch_all(&home, false);
        home.write(SETTINGS[file].0, broken);
        let before = home.snapshot();

        let shown = preview(&home.places, &id).unwrap();
        let halt = halt(load(&home.places, &id, Some(&shown)));
        assert_eq!(Some(&halt), shown.problem.as_ref());
        assert_eq!(halt.at.tool, tool);
        assert!(
            matches!(&halt.error, ChangeError::BrokenSettings(error) if error.file == halt.at.file)
        );
        assert!(halt.written.is_empty());
        let unreadable = shown.tools.iter().filter(|preview| !preview.readable);
        assert_eq!(
            unreadable.map(|preview| preview.tool).collect::<Vec<_>>(),
            [tool]
        );

        // Neither can it be saved, because nobody knows what is on.
        let failed = PresetError::Failed { error: halt.error };
        assert_eq!(save(&home.places, "Now", &TOOLS), Err(failed.clone()));
        assert_eq!(overwrite(&home.places, &id), Err(failed));
        assert_eq!(home.snapshot(), before);
    }
}

#[test]
fn a_rule_of_the_user_stops_the_whole_preset() {
    let home = home();
    let id = saved(&home, "Before");
    switch_all(&home, false);
    // The tool before it has no problem.
    let config = home.read(".codex/config.toml") + "\n[features]\nplugins = false\n";
    home.write(".codex/config.toml", &config);
    let before = home.snapshot();
    let halt = halt(look_and_load(&home, &id));
    assert_eq!(
        (halt.at.tool, halt.item.as_deref()),
        (ToolId::Codex, Some("tools"))
    );
    assert!(matches!(halt.error, ChangeError::OtherRule { .. }));
    assert_eq!(home.snapshot(), before);
}

/// Windows only refuses such a file at the very end, when others are already changed.
#[cfg(windows)]
#[test]
fn a_read_only_file_is_noticed_before_anything_is_written() {
    let home = home();
    let id = saved(&home, "Before");
    switch_all(&home, false);
    let file = home.path(".codex/config.toml");
    let set_read_only = |read_only| {
        let mut permissions = std::fs::metadata(&file).unwrap().permissions();
        permissions.set_readonly(read_only);
        std::fs::set_permissions(&file, permissions).unwrap();
    };
    set_read_only(true);
    let before = home.snapshot();
    let shown = preview(&home.places, &id).unwrap();
    let halt = halt(load(&home.places, &id, Some(&shown)));
    assert_eq!(shown.problem.as_ref(), Some(&halt));
    assert_eq!(halt.at.tool, ToolId::Codex);
    assert!(
        matches!(&halt.error, ChangeError::Failed { message, .. } if message.contains("read-only"))
    );
    assert_eq!(home.snapshot(), before);

    set_read_only(false);
    look_and_load(&home, &id).unwrap();
    assert_eq!(home.find(ToolId::Codex, "tidy").state, SkillState::On);

    // It is in nobody's way if nothing in it has to change.
    set_read_only(true);
    let loaded = home.find(ToolId::ClaudeCode, "tidy").state;
    home.switch(ToolId::ClaudeCode, "tidy", false).unwrap();
    look_and_load(&home, &id).unwrap();
    assert_eq!(home.find(ToolId::ClaudeCode, "tidy").state, loaded);
    home.switch(ToolId::Codex, "tidy", true).unwrap();
    set_read_only(false);
}

#[test]
fn plugins_that_need_each_other_are_judged_by_how_it_ends() {
    let home = home();
    let claude = ToolId::ClaudeCode;
    let on = saved(&home, "Both on");
    home.switch_plugin(claude, "tools", false).unwrap();
    home.switch_plugin(claude, "base", false).unwrap();
    let off = saved(&home, "Both off");
    let both = |state| {
        assert_eq!(home.find_plugin(claude, "base").state, state);
        assert_eq!(home.find_plugin(claude, "tools").state, state);
    };
    // One by one, one of these two would have to be refused.
    look_and_load(&home, &on).unwrap();
    both(SkillState::On);
    look_and_load(&home, &off).unwrap();
    both(SkillState::Off);

    // "newer" is not in the preset, so it stays on, and needs what would go off.
    let needs = json!({ "dependencies": ["base"] });
    let plugins = [
        ("base", json!({})),
        ("tools", needs.clone()),
        ("newer", needs),
    ];
    claude_plugins::install(&home, &plugins);
    home.switch_plugin(claude, "base", true).unwrap();
    home.switch_plugin(claude, "newer", true).unwrap();
    let before = home.snapshot();
    let halt = halt(look_and_load(&home, &off));
    assert_eq!(halt.item.as_deref(), Some("base"));
    let plugins = vec!["newer".to_string()];
    assert_eq!(halt.error, ChangeError::NeededByPlugins { plugins });
    assert_eq!(home.snapshot(), before);
}

#[test]
fn only_what_was_shown_is_done() {
    let home = home();
    let id = saved(&home, "Before");
    home.switch(ToolId::Codex, "tidy", false).unwrap();
    let shown = preview(&home.places, &id).unwrap();
    home.switch(ToolId::Codex, "other", false).unwrap();
    let before = home.snapshot();
    let outdated = Err(PresetError::Outdated);
    assert_eq!(load(&home.places, &id, Some(&shown)), outdated);
    assert_eq!(load(&home.places, &id, None), outdated);

    // Nor the preview of another preset, even if both would do the same.
    let twin = saved(&home, "Twin");
    overwrite(&home.places, &id).unwrap();
    let shown = preview(&home.places, &twin).unwrap();
    assert_eq!(load(&home.places, &id, Some(&shown)), outdated);
    let settings = |snapshot: Vec<(std::path::PathBuf, String)>| -> Vec<_> {
        let is_own = |path: &Path| path.ends_with("presets.json");
        snapshot
            .into_iter()
            .filter(|(path, _)| !is_own(path))
            .collect()
    };
    assert_eq!(settings(home.snapshot()), settings(before));
}

/// The first and the last file can be swapped, the one between them cannot.
#[test]
fn it_says_which_files_were_changed_before_a_problem() {
    struct Text<'a>(&'a Path, bool);
    impl Edit for Text<'_> {
        fn file(&self) -> &Path {
            self.0
        }
        fn new_text(&self, _: &str) -> Result<String, Refusal> {
            Ok("{}".into())
        }
        fn before_change(&self, _: &str) -> Result<(), ChangeError> {
            if self.1 {
                Ok(())
            } else {
                Err(ChangeError::ChangedMeanwhile)
            }
        }
    }
    let home = home();
    let files = SETTINGS.map(|(file, _)| home.path(file));
    let [first, second, third, last] = [0, 1, 2, 3].map(|at| Text(&files[at], at != 2));
    let edits: [&dyn Edit; 4] = [&first, &second, &third, &last];
    let mut done = Vec::new();
    let stopped = change_files(&home.places, &edits, &mut done).unwrap_err();
    assert_eq!(stopped.file, files[2]);
    assert_eq!(stopped.written, files[..2]);
    assert_eq!(stopped.left, files[3..]);
    let untouched = [SETTINGS[2].1, SETTINGS[3].1];
    assert_eq!(settings(&home), ["{}", "{}", untouched[0], untouched[1]]);
    // What was changed before the problem can be undone.
    let undo: Vec<_> = done.iter().map(|versions| versions as &dyn Edit).collect();
    change_all_or_none(&home.places, &undo).unwrap();
    assert_eq!(settings(&home), SETTINGS.map(|(_, text)| text));

    // For files that belong together it is all of them or none, also for a new one.
    std::fs::remove_file(&files[1]).unwrap();
    let before = outside(&home);
    let stopped = change_all_or_none(&home.places, &edits).unwrap_err();
    assert_eq!(stopped.file, files[2]);
    assert!(stopped.written.is_empty());
    assert_eq!(outside(&home), before);
}

/// Windows does not let a file be replaced while another program has it open like this.
#[cfg(windows)]
#[test]
fn a_file_that_another_program_holds_stops_the_rest() {
    use std::os::windows::fs::OpenOptionsExt;
    const SHARE_READ: u32 = 1;

    let home = home();
    let id = saved(&home, "Before");
    switch_all(&home, false);
    let off = settings(&home);
    let mut open = std::fs::File::options();
    let held = open.read(true).share_mode(SHARE_READ);
    let held = held.open(home.path(SETTINGS[2].0)).unwrap();
    let halt = halt(look_and_load(&home, &id));
    drop(held);

    let files = |files: &[skill_switchboard_lib::model::SettingsFile]| -> Vec<_> {
        let slashes = |file: &str| file.replace('\\', "/");
        files
            .iter()
            .map(|one| (one.tool, slashes(&one.file)))
            .collect()
    };
    let named = |tool, at: usize| (tool, format!("~/{}", SETTINGS[at].0));
    assert_eq!(files(&[halt.at]), [named(ToolId::Antigravity, 2)]);
    let written = [named(ToolId::ClaudeCode, 0), named(ToolId::Codex, 1)];
    assert_eq!(files(&halt.written), written);
    assert_eq!(files(&halt.left), [named(ToolId::Antigravity, 3)]);
    assert!(matches!(halt.error, ChangeError::Failed { .. }));

    let now = settings(&home);
    assert_ne!(now[0], off[0]);
    assert_ne!(now[1], off[1]);
    assert_eq!(now[2..], off[2..]);
    // The next try does the rest.
    look_and_load(&home, &id).unwrap();
    assert_eq!(home.find(ToolId::Antigravity, "tidy").state, SkillState::On);
}

#[test]
fn presets_have_a_name_of_their_own() {
    let home = home();
    let places = &home.places;
    let work = saved(&home, "Work");
    saved(&home, "회의");
    for (name, error) in [
        (" \n\t", PresetError::NoName),
        (&"가".repeat(61) as &str, PresetError::LongName),
        (" wORK ", PresetError::SameName),
    ] {
        assert_eq!(save(places, name, &TOOLS), Err(error.clone()), "{name}");
        let id = &find(&home, "회의").id;
        assert_eq!(rename(places, id, name), Err(error), "{name}");
    }
    // Its own name is not in the way.
    rename(places, &work, "WORK").unwrap();
    rename(places, &work, &"가".repeat(60)).unwrap();
    assert_eq!(find(&home, &"가".repeat(60)).id, work);

    delete(places, &work).unwrap();
    for result in [
        delete(places, &work),
        rename(places, &work, "Work"),
        overwrite(places, &work),
        look_and_load(&home, &work),
    ] {
        assert_eq!(result, Err(PresetError::Gone));
    }
    assert_eq!(presets::list(places).list.len(), 1);
}

#[test]
fn overwriting_keeps_the_name_the_tools_and_what_nobody_can_know() {
    let home = home();
    save(&home.places, "Two", &[ToolId::ClaudeCode, ToolId::Codex]).unwrap();
    let id = find(&home, "Two").id;
    let states = |tool: &str| {
        let file: Value = serde_json::from_str(&home.read(FILE)).unwrap();
        file["presets"][0]["tools"][tool].clone()
    };
    let codex = states("codex");
    switch_all(&home, false);
    // For now, Codex is not there.
    std::fs::rename(home.path(".codex"), home.path("elsewhere")).unwrap();
    overwrite(&home.places, &id).unwrap();
    assert_eq!(states("codex"), codex);
    assert_eq!(states("claude-code")["claude-code/personal/tidy"], false);
    assert_eq!(states("antigravity"), Value::Null);
    let info = find(&home, "Two");
    assert_eq!(
        (info.id, info.tools),
        (id, vec![ToolId::ClaudeCode, ToolId::Codex])
    );
}

#[test]
fn a_file_with_presets_that_cannot_be_read_is_left_alone() {
    let home = home();
    let id = saved(&home, "Before");
    let whole = home.read(FILE);
    for broken in [
        &whole[..whole.len() / 2],
        "[]",
        "{}",
        r#"{"presets": [{"id": 1}]}"#,
        // One of them was copied by hand.
        r#"{"presets": [{"id": "a", "name": "A", "tools": {}}, {"id": "a", "name": "B", "tools": {}}]}"#,
    ] {
        home.write(FILE, broken);
        let list = overview(&home.places).presets;
        assert!(list.list.is_empty() && list.error.is_some(), "{broken}");
        for result in [
            save(&home.places, "New", &TOOLS),
            overwrite(&home.places, &id),
            rename(&home.places, &id, "New"),
            delete(&home.places, &id),
            look_and_load(&home, &id),
        ] {
            let is_right = matches!(
                &result,
                Err(PresetError::Failed { error: ChangeError::BrokenSettings(error) })
                    if Some(error) == list.error.as_ref()
            );
            assert!(is_right, "{result:?}");
        }
        assert_eq!(home.read(FILE), broken);
        // Everything else goes on.
        home.switch(ToolId::Codex, "tidy", false).unwrap();
        home.switch(ToolId::Codex, "tidy", true).unwrap();
    }
}

/// What version 0.1.0 wrote, word for word but for the made-up names.
#[test]
fn the_data_of_the_first_version_is_still_read() {
    let home = home();
    let settings = home.path(".claude/settings.json");
    let settings = serde_json::to_string(&settings).unwrap();
    let state = format!(
        "{{\n  \"beforeOff\": {{\n    {settings}: {{\n      \"tidy\": \"user-invocable-only\"\n    }}\n  }},\n  \"folders\": {{\n    \"codex\": \"C:\\\\fake\"\n  }},\n  \"language\": \"ko\",\n  \"theme\": \"nord\",\n  \"pins\": {{\n    \"skills\": [\n      \"tidy\"\n    ],\n    \"plugins\": [\n      \"claude-code/plugins/tools@market\"\n    ]\n  }}\n}}"
    );
    home.write("app-data/state.json", &state);
    let shown = overview(&home.places);
    assert!(shown.theme == Theme::Nord && shown.presets.list.is_empty());
    assert!(shown.presets.error.is_none());
    assert!(home.find(ToolId::Codex, "tidy").pinned);
    assert!(home.find_plugin(ToolId::ClaudeCode, "tools").pinned);
    assert_eq!(
        memory::load(&home.places).folders[&ToolId::Codex],
        "C:\\fake"
    );

    // Presets are kept somewhere else, so an older version can still read its own file.
    let id = saved(&home, "New");
    rename(&home.places, &id, "Newer").unwrap();
    assert_eq!(home.read("app-data/state.json"), state);
}
