//! Going back to how it was before a preset was loaded, with all files at once.

use std::path::{Path, PathBuf};

use skill_switchboard_lib::adapters::restore;
use skill_switchboard_lib::folders;
use skill_switchboard_lib::model::{
    ChangeError, PresetError, Refusal, SettingsFile, SkillState, ToolId,
};
use skill_switchboard_lib::presets::{Loaded, load, preview, undo};
use skill_switchboard_lib::safe_write::{Edit, change_all_or_none};

use crate::home::FakeHome;
use crate::presets::{SETTINGS, TOOLS, backups, home, saved, settings, switch_all};

fn load_preset(home: &FakeHome, id: &str) -> Loaded {
    let mut loaded = Loaded::default();
    let shown = preview(&home.places, id).unwrap();
    load(&home.places, id, Some(&shown), &mut loaded).unwrap();
    loaded
}

/// Everything is off, and then a preset has switched it on.
fn with_loaded_preset() -> (FakeHome, Vec<String>, Loaded) {
    let home = home();
    let id = saved(&home, "All on");
    switch_all(&home, false);
    let before = settings(&home);
    let loaded = load_preset(&home, &id);
    assert_ne!(settings(&home), before);
    (home, before, loaded)
}

/// What the app says about these files. A test names them with slashes.
fn changed_since(result: Result<(), PresetError>) -> Vec<(ToolId, String)> {
    let Err(PresetError::ChangedSince { files }) = result else {
        panic!("{result:?}");
    };
    let named = |SettingsFile { tool, file }| (tool, file.replace('\\', "/"));
    files.into_iter().map(named).collect()
}

#[test]
fn undoing_brings_every_file_back_at_once() {
    let (home, before, mut loaded) = with_loaded_preset();
    let on = settings(&home);
    let kept = SETTINGS.map(|(file, _)| backups(&home, file));
    assert_eq!(loaded.tools_left(), TOOLS);
    undo(&home.places, &mut loaded).unwrap();
    assert_eq!(settings(&home), before);
    assert_eq!(loaded.tools_left(), []);

    // With one backup of each file, like every change.
    let now = SETTINGS.map(|(file, _)| backups(&home, file));
    assert_eq!(now, kept.map(|count| count + 1));

    // It was only good for one time.
    let after = home.snapshot();
    undo(&home.places, &mut loaded).unwrap();
    assert_eq!(home.snapshot(), after);

    // The button in each tab goes back to the last change, and that was this one.
    for tool in TOOLS {
        restore(&home.places, tool).unwrap();
    }
    assert_eq!(settings(&home), on);
    // The files say what the preset has written, but the app no longer knows that.
    assert_eq!(loaded.tools_left(), []);
}

#[test]
fn nothing_is_undone_if_a_file_was_changed_since() {
    let (home, before, mut loaded) = with_loaded_preset();
    let on = settings(&home);
    // One by another program, one with a switch in this app.
    let (claude, config) = (SETTINGS[0].0, SETTINGS[3].0);
    home.write(config, &on[3].replace("secret", "new secret"));
    home.switch(ToolId::ClaudeCode, "other", false).unwrap();
    let now = home.snapshot();
    assert_eq!(loaded.tools_left(), TOOLS);
    assert_eq!(
        changed_since(undo(&home.places, &mut loaded)),
        [
            (ToolId::ClaudeCode, format!("~/{claude}")),
            (ToolId::Antigravity, format!("~/{config}")),
        ]
    );
    assert_eq!(home.snapshot(), now);

    // As soon as they are as the preset has left them, it works.
    home.write(config, &on[3]);
    home.write(claude, &on[0]);
    undo(&home.places, &mut loaded).unwrap();
    assert_eq!(settings(&home), before);
}

#[test]
fn a_file_that_is_gone_or_cannot_be_read_is_not_made_again() {
    for (at, (file, _)) in SETTINGS.iter().enumerate() {
        let (home, _, mut loaded) = with_loaded_preset();
        std::fs::remove_file(home.path(file)).unwrap();
        let now = home.snapshot();
        let files = changed_since(undo(&home.places, &mut loaded));
        assert_eq!(files.len(), 1, "{at}");
        assert_eq!(files[0].1, format!("~/{file}"));
        assert_eq!(home.snapshot(), now);
    }

    let (home, _, mut loaded) = with_loaded_preset();
    let file = home.path(SETTINGS[3].0);
    std::fs::write(&file, b"\xff\xfe").unwrap();
    let on = std::fs::read(home.path(SETTINGS[0].0)).unwrap();
    undo(&home.places, &mut loaded).unwrap_err();
    assert_eq!(std::fs::read(file).unwrap(), b"\xff\xfe");
    assert_eq!(std::fs::read(home.path(SETTINGS[0].0)).unwrap(), on);
}

#[test]
fn a_tool_that_was_already_restored_is_not_in_the_way() {
    let (home, before, mut loaded) = with_loaded_preset();
    restore(&home.places, ToolId::Antigravity).unwrap();
    assert_eq!(loaded.tools_left(), [ToolId::ClaudeCode, ToolId::Codex]);
    undo(&home.places, &mut loaded).unwrap();
    assert_eq!(settings(&home), before);

    let (home, before, mut loaded) = with_loaded_preset();
    for (at, tool) in TOOLS.into_iter().enumerate() {
        assert_eq!(loaded.tools_left(), TOOLS[at..]);
        restore(&home.places, tool).unwrap();
    }
    assert_eq!(loaded.tools_left(), []);
    undo(&home.places, &mut loaded).unwrap();
    assert_eq!(settings(&home), before);
}

#[test]
fn a_file_that_was_not_there_says_nothing_again() {
    let home = home();
    switch_all(&home, false);
    let id = saved(&home, "All off");
    for (file, _) in SETTINGS {
        std::fs::remove_file(home.path(file)).unwrap();
    }
    let states = || TOOLS.map(|tool| home.find(tool, "tidy").state);
    let before = states();
    let mut loaded = load_preset(&home, &id);
    assert_eq!(states(), [SkillState::Off; 3]);
    undo(&home.places, &mut loaded).unwrap();
    assert_eq!(states(), before);
    assert_eq!(home.read(SETTINGS[1].0), "");
    assert_eq!(home.read(SETTINGS[2].0), "{}\n");
}

#[test]
fn a_preset_that_is_not_loaded_leaves_the_way_back_of_the_last_one() {
    let (home, before, mut loaded) = with_loaded_preset();
    let id = saved(&home, "Another");
    let outdated = load(&home.places, &id, None, &mut loaded);
    assert_eq!(outdated, Err(PresetError::Outdated));
    // This one is as it is now, so it changes nothing.
    let shown = preview(&home.places, &id).unwrap();
    load(&home.places, &id, Some(&shown), &mut loaded).unwrap();
    undo(&home.places, &mut loaded).unwrap();
    assert_eq!(settings(&home), before);
}

#[test]
fn a_file_in_a_folder_that_is_no_longer_used_is_not_written_to() {
    let (mut home, before, mut loaded) = with_loaded_preset();
    let on = settings(&home);
    home.start_with(&[]);
    home.write("moved/config.toml", "");
    folders::pick(&home.places, ToolId::Codex, &home.path("moved")).unwrap();
    home.start_with(&[]);
    let halt = crate::presets::halt(undo(&home.places, &mut loaded));
    assert_eq!(halt.at.tool, ToolId::Codex);
    assert_eq!(
        halt.at.file.replace('\\', "/"),
        format!("~/{}", SETTINGS[1].0)
    );
    assert_eq!(halt.error, ChangeError::NotAllowed);
    assert!(halt.written.is_empty());
    assert_eq!(settings(&home), on);

    // It is not in the way if there is nothing to do in it.
    home.write(SETTINGS[1].0, &before[1]);
    undo(&home.places, &mut loaded).unwrap();
    assert_eq!(settings(&home), before);
}

#[test]
fn the_folder_can_be_picked_again_to_undo_it() {
    let (mut home, before, mut loaded) = with_loaded_preset();
    home.start_with(&[]);
    home.write("moved/config.toml", "");
    folders::pick(&home.places, ToolId::Codex, &home.path("moved")).unwrap();
    home.start_with(&[]);
    undo(&home.places, &mut loaded).unwrap_err();
    folders::forget(&home.places, ToolId::Codex).unwrap();
    home.start_with(&[]);
    undo(&home.places, &mut loaded).unwrap();
    assert_eq!(settings(&home), before);
}

/// Some keep their settings in another folder and link to it.
#[test]
fn a_link_that_became_a_folder_does_not_matter() {
    let home = home();
    std::fs::rename(home.path(".codex"), home.path("dotfiles")).unwrap();
    home.link(".codex", "dotfiles");
    let id = saved(&home, "All on");
    switch_all(&home, false);
    let before = settings(&home);
    let mut loaded = load_preset(&home, &id);
    let on = settings(&home);

    // The same text, but now in a folder of its own. Then only the old one changes.
    std::fs::rename(home.path(".codex"), home.path("old link")).unwrap();
    home.write(SETTINGS[1].0, &on[1]);
    home.write("dotfiles/config.toml", "# old");

    home.write(SETTINGS[0].0, "{}");
    home.write(SETTINGS[1].0, "# new");
    let files = changed_since(undo(&home.places, &mut loaded));
    assert_eq!(files.len(), 2, "{files:?}");

    home.write(SETTINGS[0].0, &on[0]);
    home.write(SETTINGS[1].0, &on[1]);
    undo(&home.places, &mut loaded).unwrap();
    assert_eq!(settings(&home), before);
    assert_eq!(home.read("dotfiles/config.toml"), "# old");
}

/// Turns a settings file into this text. Before that, `first` happens.
struct Rewrite<'a> {
    file: PathBuf,
    first: &'a dyn Fn() -> Result<(), ChangeError>,
}

impl Edit for Rewrite<'_> {
    fn file(&self) -> &Path {
        &self.file
    }

    fn new_text(&self, _old: &str) -> Result<String, Refusal> {
        Ok("new".into())
    }

    fn before_change(&self, _old: &str) -> Result<(), ChangeError> {
        (self.first)()
    }
}

#[test]
fn what_cannot_be_put_back_is_said() {
    let home = home();
    let [first, second, last, _] = SETTINGS.map(|(file, _)| home.path(file));
    let old = std::fs::read_to_string(&first).unwrap();
    let nothing = || Ok(());
    // While the last file is the next one, another program saves the second one.
    let stop = || {
        std::fs::write(&second, "theirs").unwrap();
        Err(ChangeError::ChangedMeanwhile)
    };
    let edit = |file: &PathBuf, first| Rewrite {
        file: file.clone(),
        first,
    };
    let (a, b, c) = (
        edit(&first, &nothing),
        edit(&second, &nothing),
        edit(&last, &stop),
    );
    let stopped = change_all_or_none(&home.places, &[&a, &b, &c]).unwrap_err();
    assert_eq!(stopped.file, last);
    assert_eq!((stopped.written.len(), stopped.left.len()), (1, 1));
    assert_eq!((&stopped.written[0], &stopped.left[0]), (&second, &first));
    assert_eq!(std::fs::read_to_string(first).unwrap(), old);
    assert_eq!(std::fs::read_to_string(second).unwrap(), "theirs");
}

/// The last file cannot be replaced, so those before it stay as well.
#[cfg(windows)]
#[test]
fn a_problem_with_one_file_undoes_nothing() {
    use std::os::windows::fs::OpenOptionsExt;
    const SHARE_READ: u32 = 1;

    let (home, before, mut loaded) = with_loaded_preset();
    let on = settings(&home);
    let file = home.path(SETTINGS[3].0);
    let held = std::fs::OpenOptions::new()
        .read(true)
        .share_mode(SHARE_READ)
        .open(&file)
        .unwrap();
    let halt = crate::presets::halt(undo(&home.places, &mut loaded));
    assert_eq!(halt.at.tool, ToolId::Antigravity);
    assert!(matches!(halt.error, ChangeError::Failed { .. }));
    assert!(halt.written.is_empty());
    assert_eq!(halt.left.len(), 3);
    assert_eq!(settings(&home), on);

    drop(held);
    undo(&home.places, &mut loaded).unwrap();
    assert_eq!(settings(&home), before);
}
