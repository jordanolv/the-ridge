use ridge_overlay_core::config::{Config, ENV_CONFIG_PATH};
use std::path::PathBuf;

const FILE_NAME: &str = "overlay.toml";

pub struct LoadedConfig {
    pub config: Result<Config, String>,
    pub location: String,
}

fn candidates() -> Vec<PathBuf> {
    let explicit = std::env::var_os(ENV_CONFIG_PATH).map(PathBuf::from);
    let beside_exe = std::env::current_exe().ok().and_then(|exe| exe.parent().map(|dir| dir.join(FILE_NAME)));
    let appdata = std::env::var_os("APPDATA").map(|dir| PathBuf::from(dir).join("TheRidgeOverlay").join(FILE_NAME));
    [explicit, beside_exe, appdata].into_iter().flatten().collect()
}

pub fn load() -> LoadedConfig {
    let paths = candidates();
    let found = paths.iter().find_map(|path| std::fs::read_to_string(path).ok().map(|text| (path.clone(), text)));
    let location = found
        .as_ref()
        .map(|(path, _)| path.clone())
        .or_else(|| paths.first().cloned())
        .map(|path| path.display().to_string())
        .unwrap_or_else(|| FILE_NAME.into());
    let text = found.map(|(_, text)| text).unwrap_or_default();
    let config = Config::resolve(&text, |key| std::env::var(key).ok()).map_err(|e| e.to_string());
    LoadedConfig { config, location }
}
