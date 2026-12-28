//! Reads settings files. A missing file is fine, a broken one is an error.

use std::fs;
use std::io::ErrorKind;
use std::path::Path;

use jsonc_parser::ParseOptions;
use serde_json::{Map, Value};
use toml_edit::DocumentMut;

use crate::model::ConfigError;
use crate::paths::Places;

/// Strict JSON.
pub fn read_json(places: &Places, path: &Path) -> Result<Value, ConfigError> {
    parse(places, path, empty_object(), |text| {
        serde_json::from_str(text).map_err(|error| error.to_string())
    })
}

/// JSON that may have comments and trailing commas, which Antigravity accepts.
pub fn read_relaxed_json(places: &Places, path: &Path) -> Result<Value, ConfigError> {
    parse(places, path, empty_object(), |text| {
        jsonc_parser::parse_to_serde_value::<Value>(text, &ParseOptions::default())
            .map_err(|error| error.to_string())
    })
}

pub fn read_toml(places: &Places, path: &Path) -> Result<DocumentMut, ConfigError> {
    parse(places, path, DocumentMut::new(), |text| {
        text.parse::<DocumentMut>()
            .map_err(|error| error.to_string())
    })
}

fn empty_object() -> Value {
    Value::Object(Map::new())
}

/// Returns `empty` for a missing or blank file.
fn parse<T>(
    places: &Places,
    path: &Path,
    empty: T,
    parser: impl Fn(&str) -> Result<T, String>,
) -> Result<T, ConfigError> {
    let failed = |message| ConfigError {
        file: places.display(path),
        message,
    };
    let text = match fs::read_to_string(path) {
        Ok(text) => text,
        Err(error) if error.kind() == ErrorKind::NotFound => return Ok(empty),
        Err(error) => return Err(failed(error.to_string())),
    };
    let text = text.trim_start_matches('\u{feff}');
    if text.trim().is_empty() {
        return Ok(empty);
    }
    parser(text).map_err(failed)
}
