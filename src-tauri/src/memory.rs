//! What the app has to remember between runs, kept in `<app data>/state.json`.

use std::collections::BTreeMap;
use std::fs;
use std::path::Path;

use serde::{Deserialize, Serialize};

use crate::model::ChangeError;
use crate::paths::Places;
use crate::safe_write::save_own_file;

const FILE: &str = "state.json";

#[derive(Default, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
struct Memory {
    /// Settings file, then skill folder, then the value `skillOverrides` had
    /// before we wrote "off". Used to bring "name-only" back. It stays here after
    /// that, because restoring a backup can make the skill "off" again.
    before_off: BTreeMap<String, BTreeMap<String, String>>,
}

pub fn value_before_off(places: &Places, settings: &Path, folder: &str) -> Option<String> {
    let mut memory = load(places);
    memory.before_off.get_mut(&key(settings))?.remove(folder)
}

/// `None` forgets the skill.
pub fn remember_before_off(
    places: &Places,
    settings: &Path,
    folder: &str,
    value: Option<&str>,
) -> Result<(), ChangeError> {
    let mut memory = load(places);
    let skills = memory.before_off.entry(key(settings)).or_default();
    let old = match value {
        Some(value) => skills.insert(folder.to_string(), value.to_string()),
        None => skills.remove(folder),
    };
    if old.as_deref() == value {
        return Ok(());
    }
    memory.before_off.retain(|_, skills| !skills.is_empty());
    let text = serde_json::to_string_pretty(&memory).expect("plain strings are valid JSON");
    save_own_file(places, FILE, &text)
}

/// A lost or damaged file only means that "partly on" comes back as "on".
fn load(places: &Places) -> Memory {
    fs::read_to_string(places.app_data.join(FILE))
        .ok()
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_default()
}

fn key(settings: &Path) -> String {
    settings.to_string_lossy().into_owned()
}
