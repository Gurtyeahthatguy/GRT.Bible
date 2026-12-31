//! The reader's file and the interface preferences on disk.

use std::collections::BTreeMap;
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};

use grtb::userdata::UserData;
use serde::Serialize;

use crate::library::Origin;

/// How many copies of the reader's file are kept.
pub const BACKUPS_KEPT: usize = 10;

/// Milliseconds since 1970, the clock of every date in the reader's file.
pub fn now_ms() -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

/// A UTC time as `2026-12-05T145200Z`, which sorts like the time itself.
fn stamp_of(ms: u64) -> String {
    let secs = (ms / 1000) as i64;
    let (y, m, d) = grtb::liturgy::civil_from_days(secs.div_euclid(86_400));
    let t = secs.rem_euclid(86_400);
    format!("{y:04}-{m:02}-{d:02}T{:02}{:02}{:02}Z", t / 3600, t / 60 % 60, t % 60)
}

/// One of the kept copies, as the settings list them.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Backup {
    pub name: String,
    /// The UTC time of the copy, as in its name.
    pub taken: String,
    pub notes: usize,
    pub highlights: usize,
    pub bookmarks: usize,
}

fn is_backup_name(name: &str) -> bool {
    name.starts_with("user-") && name.ends_with(".grt") && name.len() <= 40 && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '.')
}

pub struct Store {
    pub user_file: PathBuf,
    pub settings_file: PathBuf,
    /// Which file each installed module came from.
    pub origins_file: PathBuf,
    /// The data file is there but can be neither read nor set aside: nothing may be written over it.
    pub locked: AtomicBool,
}

fn temp_beside(target: &Path) -> PathBuf {
    let name = target.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
    target.with_file_name(format!(".{name}.writing"))
}

/// Replaces a file only once the new bytes are safely on disk.
pub fn atomic_write(target: &Path, bytes: &[u8]) -> Result<(), String> {
    if let Some(dir) = target.parent() {
        fs::create_dir_all(dir).map_err(|e| format!("Cannot create {}: {e}", dir.display()))?;
    }
    let temp = temp_beside(target);
    let written = (|| -> std::io::Result<()> {
        let mut file = fs::File::create(&temp)?;
        file.write_all(bytes)?;
        file.sync_all()
    })();
    if let Err(e) = written {
        let _ = fs::remove_file(&temp);
        return Err(format!("Cannot write {}: {e}", target.display()));
    }
    fs::rename(&temp, target).map_err(|e| {
        let _ = fs::remove_file(&temp);
        format!("Cannot replace {}: {e}", target.display())
    })
}

impl Store {
    /// The reader's data, and a message when an unreadable file had to be set aside.
    pub fn load_user(&self) -> (UserData, Option<String>) {
        let read = match fs::read(&self.user_file) {
            Ok(bytes) => UserData::from_archive(&bytes),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return (UserData::default(), None),
            Err(e) => Err(e.to_string()),
        };
        match read {
            Ok(data) => (data, None),
            Err(e) => {
                // An earlier unreadable file is never overwritten.
                let aside = (0..1000)
                    .map(|n| self.user_file.with_extension(if n == 0 { "grt.unreadable".to_string() } else { format!("grt.unreadable.{n}") }))
                    .find(|p| !p.exists())
                    .unwrap_or_else(|| self.user_file.with_extension("grt.unreadable"));
                if let Err(why) = fs::rename(&self.user_file, &aside) {
                    self.locked.store(true, Ordering::Relaxed);
                    return (UserData::default(), Some(format!("Your data file {} could not be read ({e}) nor set aside ({why}). Nothing will be saved until it can be.", self.user_file.display())));
                }
                (UserData::default(), Some(format!("Your data file could not be read ({e}). It was kept as {}. Settings › Earlier copies… puts an older one back.", aside.display())))
            }
        }
    }

    /// Saves the reader's data, first keeping a copy of the file if none was taken today.
    pub fn save_user(&self, data: &UserData) -> Result<(), String> {
        if self.locked.load(Ordering::Relaxed) {
            return Err(format!("{} could not be read when the program started", self.user_file.display()));
        }
        let today = stamp_of(now_ms())[..10].to_string();
        if !self.backup_names().last().is_some_and(|n| n[5..15] == today) {
            self.backup()?;
        }
        atomic_write(&self.user_file, &data.to_archive()?)
    }

    fn backups_dir(&self) -> PathBuf {
        self.user_file.with_file_name("backups")
    }

    /// The kept copies, oldest first.
    fn backup_names(&self) -> Vec<String> {
        let mut names: Vec<String> = fs::read_dir(self.backups_dir())
            .map(|dir| dir.flatten().map(|e| e.file_name().to_string_lossy().to_string()).filter(|n| is_backup_name(n)).collect())
            .unwrap_or_default();
        names.sort();
        names
    }

    /// Copies the reader's file aside and keeps only the latest copies.
    pub fn backup(&self) -> Result<(), String> {
        let Ok(bytes) = fs::read(&self.user_file) else { return Ok(()) };
        let dir = self.backups_dir();
        let stamp = stamp_of(now_ms());
        let target = (0..100)
            .map(|n| dir.join(format!("user-{stamp}-{n:02}.grt")))
            .find(|p| !p.exists())
            .ok_or("Too many copies in the same second")?;
        atomic_write(&target, &bytes)?;
        let names = self.backup_names();
        for old in names.iter().take(names.len().saturating_sub(BACKUPS_KEPT)) {
            let _ = fs::remove_file(dir.join(old));
        }
        Ok(())
    }

    /// The kept copies, newest first, with what each holds.
    pub fn backups(&self) -> Vec<Backup> {
        let dir = self.backups_dir();
        self.backup_names()
            .into_iter()
            .rev()
            .map(|name| {
                let data = fs::read(dir.join(&name)).ok().and_then(|b| UserData::from_archive(&b).ok()).unwrap_or_default();
                Backup {
                    taken: name[5..22].to_string(),
                    notes: data.notes.len(),
                    highlights: data.highlights.len(),
                    bookmarks: data.bookmarks.len(),
                    name,
                }
            })
            .collect()
    }

    /// Reads a kept copy by name; only names the list gave are accepted.
    pub fn read_backup(&self, name: &str) -> Result<UserData, String> {
        if !is_backup_name(name) || !self.backup_names().iter().any(|n| n == name) {
            return Err("There is no such copy".into());
        }
        let bytes = fs::read(self.backups_dir().join(name)).map_err(|e| format!("Cannot read the copy: {e}"))?;
        UserData::from_archive(&bytes)
    }

    pub fn load_origins(&self) -> BTreeMap<String, Origin> {
        fs::read(&self.origins_file).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default()
    }

    pub fn save_origins(&self, origins: &BTreeMap<String, Origin>) -> Result<(), String> {
        let mut text = serde_json::to_string_pretty(origins).map_err(|e| e.to_string())?;
        text.push('\n');
        atomic_write(&self.origins_file, text.as_bytes())
    }

    pub fn load_settings(&self) -> serde_json::Value {
        fs::read(&self.settings_file)
            .ok()
            .and_then(|b| serde_json::from_slice(&b).ok())
            .filter(serde_json::Value::is_object)
            .unwrap_or_else(|| serde_json::json!({}))
    }

    pub fn save_settings(&self, value: &serde_json::Value) -> Result<(), String> {
        if !value.is_object() {
            return Err("settings must be an object".into());
        }
        let mut text = serde_json::to_string_pretty(value).map_err(|e| e.to_string())?;
        text.push('\n');
        atomic_write(&self.settings_file, text.as_bytes())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn store(dir: &Path) -> Store {
        Store { user_file: dir.join("user.grt"), settings_file: dir.join("settings.json"), origins_file: dir.join("origins.json"), locked: AtomicBool::new(false) }
    }

    #[test]
    fn missing_files_give_defaults() {
        let dir = tempfile::tempdir().unwrap();
        let s = store(dir.path());
        assert_eq!(s.load_user().0, UserData::default());
        assert_eq!(s.load_settings(), serde_json::json!({}));
    }

    #[test]
    fn an_unreadable_file_is_kept_aside() {
        let dir = tempfile::tempdir().unwrap();
        let s = store(dir.path());
        fs::write(&s.user_file, b"not a zip").unwrap();
        let (data, message) = s.load_user();
        assert_eq!(data, UserData::default());
        assert!(message.unwrap().contains("could not be read"));
        assert!(dir.path().join("user.grt.unreadable").exists());
        fs::write(&s.user_file, b"broken again").unwrap();
        s.load_user();
        assert_eq!(fs::read(dir.path().join("user.grt.unreadable")).unwrap(), b"not a zip");
        assert_eq!(fs::read(dir.path().join("user.grt.unreadable.1")).unwrap(), b"broken again");
    }

    #[cfg(unix)]
    #[test]
    fn a_file_that_cannot_be_opened_is_never_written_over() {
        use std::os::unix::fs::PermissionsExt;
        let mode = |path: &Path, mode| fs::set_permissions(path, fs::Permissions::from_mode(mode)).unwrap();
        let mut data = UserData::default();
        data.saved_videos.push("precious".into());

        let dir = tempfile::tempdir().unwrap();
        let s = store(dir.path());
        s.save_user(&data).unwrap();
        mode(&s.user_file, 0);
        if fs::read(&s.user_file).is_ok() {
            // Root reads anything.
            return;
        }
        let (empty, message) = s.load_user();
        assert_eq!(empty, UserData::default());
        assert!(message.unwrap().contains("Earlier copies"));
        s.save_user(&empty).unwrap();
        let aside = dir.path().join("user.grt.unreadable");
        mode(&aside, 0o600);
        assert_eq!(UserData::from_archive(&fs::read(aside).unwrap()).unwrap(), data);

        // Where it cannot even be moved, nothing is saved.
        let dir = tempfile::tempdir().unwrap();
        let s = store(dir.path());
        s.save_user(&data).unwrap();
        mode(&s.user_file, 0);
        mode(dir.path(), 0o500);
        let (empty, message) = s.load_user();
        mode(dir.path(), 0o700);
        assert!(message.unwrap().contains("Nothing will be saved"));
        assert!(s.save_user(&empty).is_err());
        mode(&s.user_file, 0o600);
        assert_eq!(store(dir.path()).load_user().0, data);
    }

    #[test]
    fn a_damaged_byte_never_opens_as_other_data() {
        let mut data = UserData::from_archive(include_bytes!("../../tests/fixtures/user-0.5.grt")).unwrap();
        data.saved_videos.push("x".into());
        let whole = data.to_archive().unwrap();
        for i in 0..whole.len() {
            let mut damaged = whole.clone();
            damaged[i] ^= 1;
            if let Ok(read) = UserData::from_archive(&damaged) {
                assert_eq!(read, data, "byte {i}");
            }
        }
    }

    #[test]
    fn copies_are_kept_daily_and_only_the_latest_ten() {
        let dir = tempfile::tempdir().unwrap();
        let s = store(dir.path());
        let mut data = UserData::default();
        s.save_user(&data).unwrap();
        // The first save has no file to copy yet.
        assert!(s.backups().is_empty());
        data.saved_videos.push("one".into());
        s.save_user(&data).unwrap();
        assert_eq!(s.backups().len(), 1);
        // Later saves the same day add no copy.
        data.saved_videos.push("two".into());
        s.save_user(&data).unwrap();
        assert_eq!(s.backups().len(), 1);
        for _ in 0..12 {
            s.backup().unwrap();
        }
        let kept = s.backups();
        assert_eq!(kept.len(), BACKUPS_KEPT);
        assert!(kept[0].name > kept[9].name);
        assert_eq!(s.read_backup(&kept[0].name).unwrap().saved_videos, ["one", "two"]);
        assert!(s.read_backup("../user.grt").is_err());
        assert!(s.read_backup("user-1999-01-01T000000Z.grt").is_err());
    }

    #[test]
    fn times_read_as_utc() {
        assert_eq!(stamp_of(0), "1970-01-01T000000Z");
        assert_eq!(stamp_of(1_764_945_120_000), "2025-12-05T143200Z");
    }

    #[test]
    fn saves_round_trip() {
        let dir = tempfile::tempdir().unwrap();
        let s = store(dir.path());
        let mut data = UserData::default();
        data.saved_videos.push("x".into());
        s.save_user(&data).unwrap();
        assert_eq!(s.load_user().0, data);
        s.save_settings(&serde_json::json!({"theme": "sepia"})).unwrap();
        assert_eq!(s.load_settings()["theme"], "sepia");
    }
}
