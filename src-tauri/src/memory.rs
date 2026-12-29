//! What the app has to remember between runs, kept in `<app data>/state.json`.

use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::path::Path;

use serde::de::DeserializeOwned;
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::Value;

use crate::model::{ChangeError, Language, Theme, ToolId};
use crate::paths::Places;
use crate::safe_write::save_own_file;

const FILE: &str = "state.json";

#[derive(Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Memory {
    /// Settings file, then skill folder, then the value `skillOverrides` had
    /// before we wrote "off". Used to bring "name-only" back. It stays here after
    /// that, because restoring a backup can make the skill "off" again.
    before_off: BTreeMap<String, BTreeMap<String, String>>,
    /// Tool folders picked in the settings screen.
    pub folders: BTreeMap<ToolId, String>,
    /// Picked in the settings screen. `None` follows the operating system.
    #[serde(deserialize_with = "known_or_default")]
    pub language: Option<Language>,
    /// Picked in the settings screen.
    #[serde(deserialize_with = "known_or_default")]
    pub theme: Theme,
    #[serde(deserialize_with = "known_or_default")]
    pub pins: Pins,
}

/// What the user keeps at the top of the lists. A pin stays when its skill or plugin
/// is gone, so that it is back when that is installed again.
#[derive(Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Pins {
    /// Folder names, because the same skill can be there for several tools.
    pub skills: BTreeSet<String>,
    /// IDs.
    pub plugins: BTreeSet<String>,
}

/// Another version of the app can know other themes and languages. Without this,
/// one of those would make the whole file unreadable.
fn known_or_default<'de, D, T>(file: D) -> Result<T, D::Error>
where
    D: Deserializer<'de>,
    T: DeserializeOwned + Default,
{
    let value = Value::deserialize(file)?;
    Ok(serde_json::from_value(value).unwrap_or_default())
}

/// A lost or damaged file means that the choices made in the settings screen are
/// gone, that nothing is pinned, and that "partly on" comes back as "on".
pub fn load(places: &Places) -> Memory {
    fs::read_to_string(places.app_data.join(FILE))
        .ok()
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_default()
}

/// Writes only when something is different afterwards.
pub fn change(places: &Places, edit: impl FnOnce(&mut Memory)) -> Result<(), ChangeError> {
    let old = load(places);
    let mut new = old.clone();
    edit(&mut new);
    if new == old {
        return Ok(());
    }
    let text = serde_json::to_string_pretty(&new).expect("plain strings are valid JSON");
    save_own_file(places, FILE, &text)
}

pub fn value_before_off(places: &Places, settings: &Path, folder: &str) -> Option<String> {
    let mut memory = load(places);
    memory.before_off.get_mut(&key(settings))?.remove(folder)
}

/// Takes the folders of skills and their values. `None` forgets the skill.
pub fn remember_before_off(
    places: &Places,
    settings: &Path,
    values: &[(&str, Option<&str>)],
) -> Result<(), ChangeError> {
    change(places, |memory| {
        let skills = memory.before_off.entry(key(settings)).or_default();
        for (folder, value) in values {
            match value {
                Some(value) => skills.insert(folder.to_string(), value.to_string()),
                None => skills.remove(*folder),
            };
        }
        memory.before_off.retain(|_, skills| !skills.is_empty());
    })
}

fn key(settings: &Path) -> String {
    settings.to_string_lossy().into_owned()
}
