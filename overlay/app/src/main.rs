#![cfg_attr(windows, windows_subsystem = "windows")]

#[cfg(windows)]
mod avatars;
mod config_file;
#[cfg(windows)]
mod credentials;
#[cfg(windows)]
mod member;
#[cfg(windows)]
mod sync;
#[cfg(windows)]
mod system;
#[cfg(windows)]
mod win;

#[cfg(windows)]
fn main() {
    std::process::exit(win::run(config_file::load()));
}

#[cfg(not(windows))]
fn main() {
    let loaded = config_file::load();
    match loaded.config {
        Ok(config) => {
            eprintln!("Configuration valide ({}), mais l'overlay ne s'affiche que sous Windows.", config.host())
        }
        Err(problem) => eprintln!("{problem} ({})", loaded.location),
    }
    std::process::exit(2);
}
