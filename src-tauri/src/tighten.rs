//! The user's "Tighten pauses" setting, kept on this Mac beside their editing rules. Magic Cut shortens
//! pauses by it; see `autocut::tighten`.

use crate::autocut::tighten::Tighten;
use crate::error::AppError;
use std::path::{Path, PathBuf};

pub fn path() -> PathBuf {
    crate::paths::data("tighten.json")
}

/// No file yet means the default. A file that isn't a known setting is an error, never a silent default.
pub fn load(file: &Path) -> Result<Tighten, AppError> {
    match crate::atomic::read(file).map_err(|e| err(file, &e))? {
        Some(text) => serde_json::from_str(&text).map_err(|e| err(file, &e)),
        None => Ok(Tighten::default()),
    }
}

pub fn save(file: &Path, tighten: Tighten) -> Result<Tighten, AppError> {
    let json = serde_json::to_string(&tighten).expect("a setting always serializes");
    crate::atomic::write(file, &json).map_err(|e| err(file, &e))?;
    Ok(tighten)
}

fn err(file: &Path, why: &dyn std::fmt::Display) -> AppError {
    AppError::Rules(format!("{}: {why}", file.display()))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_file(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("supercut-tighten-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        d.join("nested/tighten.json")
    }

    #[test]
    fn a_saved_setting_loads_back_and_no_file_means_natural() {
        let f = temp_file("round-trip");
        assert_eq!(load(&f).unwrap(), Tighten::Natural);
        save(&f, Tighten::Off).unwrap();
        assert_eq!(load(&f).unwrap(), Tighten::Off);
    }

    #[test]
    fn a_broken_file_is_an_error_not_the_default() {
        let f = temp_file("broken");
        std::fs::create_dir_all(f.parent().unwrap()).unwrap();
        std::fs::write(&f, "\"loose\"").unwrap();
        assert!(matches!(load(&f), Err(AppError::Rules(_))));
    }
}
