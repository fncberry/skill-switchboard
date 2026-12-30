//! Reads settings files. A missing file is fine, a broken one is an error.

use std::collections::HashSet;
use std::fs;
use std::io::ErrorKind;
use std::path::Path;

use jsonc_parser::ast;
use jsonc_parser::common::Ranged;
use jsonc_parser::cst::{CstObject, CstRootNode};
use jsonc_parser::errors::{ParseError, ParseErrorKind};
use jsonc_parser::{CollectOptions, ParseOptions, ParseStringErrorKind, parse_to_ast};
use serde_json::{Map, Value};
use toml_edit::Document;

use crate::model::{ChangeError, ConfigError, Position};
use crate::paths::Places;

/// Comments and trailing commas are fine for Antigravity. With anything looser,
/// such as a missing comma, it ignores the whole file, so we must not accept it.
pub const RELAXED: ParseOptions = ParseOptions {
    allow_comments: true,
    allow_trailing_commas: true,
    ..STRICT
};

/// Plain JSON. Claude Code treats a comment or a trailing comma as an error.
pub const STRICT: ParseOptions = ParseOptions {
    allow_comments: false,
    allow_loose_object_property_names: false,
    allow_trailing_commas: false,
    allow_missing_commas: false,
    allow_single_quoted_strings: false,
    allow_hexadecimal_numbers: false,
    allow_unary_plus_numbers: false,
    allow_bare_decimal_point_numbers: false,
    allow_non_finite_numbers: false,
    allow_extended_string_escapes: false,
};

/// What the mistake is, and the byte the parser stopped at. Never a piece of the file:
/// it can hold keys, and people send these errors to others. See `tests/adapters/keys.rs`.
pub struct SyntaxError {
    pub message: String,
    pub offset: Option<usize>,
}

pub fn parse_json(text: &str, options: &ParseOptions) -> Result<Value, SyntaxError> {
    if text.trim().is_empty() {
        return Ok(Value::Object(Map::new()));
    }
    jsonc_parser::parse_to_serde_value::<Value>(text, options).map_err(json_error)
}

/// Where a key is for the second time in the same object, if there is one. Some tools do not
/// accept that, and the parser does not mind.
pub fn repeated_key(text: &str) -> Option<usize> {
    fn find(value: &ast::Value) -> Option<usize> {
        match value {
            ast::Value::Object(object) => {
                let mut seen = HashSet::new();
                let mut entries = object.properties.iter();
                entries.find_map(|entry| {
                    if seen.insert(entry.name.as_str()) {
                        find(&entry.value)
                    } else {
                        Some(entry.start())
                    }
                })
            }
            ast::Value::Array(list) => list.elements.iter().find_map(find),
            _ => None,
        }
    }
    let parsed = parse_to_ast(text, &CollectOptions::default(), &RELAXED);
    find(parsed.ok()?.value.as_ref()?)
}

/// The same JSON as a tree that can be edited and written back with its comments
/// and spacing. The object is the top level of the file.
pub fn editable_json(
    text: &str,
    options: &ParseOptions,
) -> Result<(CstRootNode, CstObject), ChangeError> {
    let root = CstRootNode::parse(text, options).map_err(|_| ChangeError::UnexpectedShape)?;
    let object = root.object_value_or_create();
    Ok((root, object.ok_or(ChangeError::UnexpectedShape)?))
}

fn json_error(error: ParseError) -> SyntaxError {
    let message = match error.kind() {
        // The only two kinds that can repeat what the file says.
        ParseErrorKind::String(ParseStringErrorKind::InvalidUnicodeEscapeSequence(_)) => {
            "Invalid unicode escape sequence".to_string()
        }
        ParseErrorKind::Custom(_) => "Invalid value".to_string(),
        kind => kind.to_string(),
    };
    SyntaxError {
        message,
        offset: Some(error.range().start),
    }
}

/// This kind of document remembers where in the text everything is.
pub fn parse_toml(text: &str) -> Result<Document<String>, SyntaxError> {
    Document::parse(text.to_string()).map_err(|error| SyntaxError {
        // `to_string` would add the whole line.
        message: error.message().to_string(),
        offset: error.span().map(|span| span.start),
    })
}

/// Reads and parses one file. A missing file is read as an empty one.
pub fn read<T>(
    places: &Places,
    path: &Path,
    parser: impl Fn(&str) -> Result<T, SyntaxError>,
) -> Result<T, ConfigError> {
    let text = match fs::read_to_string(path) {
        Ok(text) => text,
        Err(error) if error.kind() == ErrorKind::NotFound => String::new(),
        Err(error) => {
            return Err(ConfigError {
                file: places.display(path),
                position: None,
                message: error.to_string(),
            });
        }
    };
    let text = without_bom(&text);
    parser(text).map_err(|error| describe(places, path, text, error))
}

/// Some Windows editors put an invisible mark at the start of a file.
pub fn without_bom(text: &str) -> &str {
    text.trim_start_matches('\u{feff}')
}

pub fn describe(places: &Places, path: &Path, text: &str, error: SyntaxError) -> ConfigError {
    ConfigError {
        file: places.display(path),
        position: error.offset.map(|offset| position(text, offset)),
        message: error.message,
    }
}

/// Line and letter of a byte offset, both counted from 1.
fn position(text: &str, offset: usize) -> Position {
    let before = &text[..text.floor_char_boundary(offset)];
    let line_start = before.rfind('\n').map_or(0, |newline| newline + 1);
    Position {
        line: before.matches('\n').count() + 1,
        column: before[line_start..].chars().count() + 1,
    }
}
