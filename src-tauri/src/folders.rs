//! The tool folders the user picked in the settings screen. They are kept in
//! `state.json`, and come before environment variables and the default folders.

use std::path::Path;

use crate::adapters;
use crate::memory;
use crate::model::{ChangeError, FolderError, FolderSource, ToolId};
use crate::paths::{Places, real_path};

/// The same places, but with the picked folders.
pub fn with_picked(mut places: Places) -> Places {
    for (tool, folder) in memory::load(&places).folders {
        let folder = Path::new(&folder);
        if may_use(&places, folder) {
            places.move_folder(tool, folder.to_path_buf(), FolderSource::Picked);
        }
    }
    places
}

/// Remembers a folder, if it looks like one of this tool. Changes nothing in it.
pub fn pick(places: &Places, tool: ToolId, folder: &Path) -> Result<(), FolderError> {
    if !may_use(places, folder) {
        return Err(FolderError::OutsideTestHome);
    }
    let contents = adapters::folder_contents(tool);
    if !contents.iter().any(|name| folder.join(name).exists()) {
        return Err(FolderError::WrongFolder { contents });
    }
    let folder = folder.to_str().ok_or_else(|| FolderError::Failed {
        message: "The path of this folder is not valid Unicode.".into(),
    })?;
    remember(places, tool, Some(folder))
}

/// Goes back to finding the folder automatically.
pub fn forget(places: &Places, tool: ToolId) -> Result<(), FolderError> {
    remember(places, tool, None)
}

fn remember(places: &Places, tool: ToolId, folder: Option<&str>) -> Result<(), FolderError> {
    let _turn = adapters::wait_for_turn();
    memory::change(places, |memory| {
        match folder {
            Some(folder) => memory.folders.insert(tool, folder.to_string()),
            None => memory.folders.remove(&tool),
        };
    })
    .map_err(|error| FolderError::Failed {
        message: match error {
            ChangeError::Failed { file, message } => format!("{file} {message}"),
            other => format!("{other:?}"),
        },
    })
}

/// A test must not reach the real settings, even when someone picks them.
fn may_use(places: &Places, folder: &Path) -> bool {
    !places.test_home || real_path(folder).starts_with(real_path(&places.home))
}
