use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    collections::BTreeMap,
    fs::{self, File, Metadata, OpenOptions},
    io::{self, BufWriter, Write},
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
    time::SystemTime,
};
use tauri::{AppHandle, Emitter, State};

const VERSION: u32 = 1;
type Records = BTreeMap<String, String>;
type Changes = BTreeMap<String, Option<String>>;

#[derive(Clone, Deserialize, Serialize)]
struct ConfigFile {
    version: u32,
    entries: BTreeMap<String, Value>,
}

impl ConfigFile {
    fn as_storage(&self) -> Records {
        self.entries
            .iter()
            .map(|(key, value)| {
                let text = match value {
                    Value::String(text) => text.clone(),
                    other => other.to_string(),
                };
                (key.clone(), text)
            })
            .collect()
    }
}

fn app_key(key: &str) -> bool {
    key.starts_with("TerryPet.") || key.starts_with("terrypet.")
}

fn json_value(text: &str) -> Value {
    match serde_json::from_str(text) {
        Ok(
            value @ (Value::Object(_)
            | Value::Array(_)
            | Value::Number(_)
            | Value::Bool(_)
            | Value::Null),
        ) => value,
        _ => Value::String(text.into()),
    }
}

// Cheap signature used to notice external edits without re-parsing the JSON on
// every write. Our own saves refresh the stamp so in-process writes never reload.
#[derive(Clone, Copy, PartialEq, Debug)]
struct FileStamp {
    modified: Option<SystemTime>,
    len: u64,
}

impl FileStamp {
    fn of(meta: &Metadata) -> Self {
        Self {
            modified: meta.modified().ok(),
            len: meta.len(),
        }
    }

    fn current(path: &Path) -> Option<Self> {
        fs::metadata(path).ok().map(|meta| Self::of(&meta))
    }
}

struct ConfigState {
    data: ConfigFile,
    known_stamp: Option<FileStamp>,
    loaded: bool,
    revision: u64,
}

pub struct DesktopConfig {
    path: PathBuf,
    inner: Mutex<ConfigState>,
    lock_file: Mutex<Option<File>>,
}

#[derive(Serialize)]
pub struct Snapshot {
    revision: u64,
    entries: Records,
}

#[derive(Clone, Serialize)]
pub struct Patch {
    revision: u64,
    changes: Changes,
}

impl DesktopConfig {
    pub fn new(directory: PathBuf) -> Self {
        Self {
            path: directory.join("config.json"),
            inner: Mutex::new(ConfigState {
                data: ConfigFile {
                    version: VERSION,
                    entries: BTreeMap::new(),
                },
                known_stamp: None,
                loaded: false,
                revision: 0,
            }),
            lock_file: Mutex::new(None),
        }
    }

    // Serialize with one persistent lock handle and explicit unlock on exit.
    // Re-opening a fresh handle and relying on close to release a Windows byte
    // lock can deadlock against the not-yet-released previous lock.
    fn with_locks<T>(
        &self,
        run: impl FnOnce(&mut ConfigState) -> io::Result<T>,
    ) -> io::Result<T> {
        let mut inner = self
            .inner
            .lock()
            .map_err(|_| io::Error::other("config lock poisoned"))?;
        let mut slot = self
            .lock_file
            .lock()
            .map_err(|_| io::Error::other("lock file lock poisoned"))?;
        if slot.is_none() {
            fs::create_dir_all(self.path.parent().expect("config directory"))?;
            *slot = Some(
                OpenOptions::new()
                    .read(true)
                    .write(true)
                    .create(true)
                    .truncate(false)
                    .open(self.path.with_extension("lock"))?,
            );
        }
        let file = slot.as_ref().expect("lock file initialized");
        file.lock()?;
        let result = run(&mut inner);
        let _ = file.unlock();
        result
    }

    fn read_file(&self) -> io::Result<(ConfigFile, Option<FileStamp>)> {
        let data: ConfigFile = serde_json::from_slice(&fs::read(&self.path)?)?;
        if data.version != VERSION {
            return Err(io::Error::new(
                io::ErrorKind::InvalidData,
                "unsupported config version",
            ));
        }
        Ok((data, FileStamp::current(&self.path)))
    }

    #[cfg(test)]
    fn read(&self) -> io::Result<ConfigFile> {
        self.read_file().map(|(data, _)| data)
    }

    // Caller holds the in-memory mutex and the cross-process file lock.
    fn save(&self, data: &ConfigFile) -> io::Result<()> {
        let staged = self.path.with_extension("json.tmp");
        let file = File::create(&staged)?;
        // One buffered compact write instead of tens of thousands of tiny pretty
        // fragments, and no fsync on routine saves. Atomic rename still protects
        // against partial files; OS write-back flushes pages shortly after.
        let mut writer = BufWriter::new(file);
        serde_json::to_writer(&mut writer, data)?;
        writer.write_all(b"\n")?;
        writer.flush()?;
        let file = writer.into_inner().map_err(|err| err.into_error())?;
        drop(file);
        fs::rename(staged, &self.path)
    }

    fn reload(&self, inner: &mut ConfigState) -> io::Result<()> {
        let (data, stamp) = self.read_file()?;
        inner.data = data;
        inner.known_stamp = stamp;
        inner.loaded = true;
        Ok(())
    }

    fn ensure_fresh(&self, inner: &mut ConfigState) -> io::Result<()> {
        if inner.loaded
            && let Some(stamp) = FileStamp::current(&self.path)
            && Some(stamp) == inner.known_stamp
        {
            return Ok(());
        }
        self.reload(inner)
    }

    fn open(&self, legacy: Option<Records>) -> io::Result<Snapshot> {
        self.with_locks(|inner| {
            match self.read_file() {
                Ok((data, stamp)) => {
                    inner.data = data;
                    inner.known_stamp = stamp;
                    inner.loaded = true;
                }
                Err(err) if err.kind() == io::ErrorKind::NotFound => {
                    let data = ConfigFile {
                        version: VERSION,
                        entries: legacy
                            .ok_or_else(|| {
                                io::Error::other("could not read legacy WebView2 storage")
                            })?
                            .into_iter()
                            .filter(|(key, _)| app_key(key))
                            .map(|(key, text)| (key, json_value(&text)))
                            .collect(),
                    };
                    self.save(&data)?;
                    inner.data = data;
                    inner.known_stamp = FileStamp::current(&self.path);
                    inner.loaded = true;
                }
                Err(err) => {
                    inner.loaded = false;
                    return Err(err);
                }
            }
            Ok(Snapshot {
                revision: inner.revision,
                entries: inner.data.as_storage(),
            })
        })
    }

    fn update(&self, changes: Changes) -> io::Result<Patch> {
        for key in changes.keys() {
            if !app_key(key) {
                return Err(io::Error::new(
                    io::ErrorKind::InvalidInput,
                    "invalid config key",
                ));
            }
        }
        self.with_locks(|inner| {
            self.ensure_fresh(inner)?;
            // Apply to a candidate copy so a failed disk write leaves the cache as
            // committed on disk (the caller keeps its batch and can retry).
            let mut entries = inner.data.entries.clone();
            let mut changed = false;
            for (key, value) in &changes {
                if let Some(text) = value {
                    let value = json_value(text);
                    if entries.get(key) != Some(&value) {
                        entries.insert(key.clone(), value);
                        changed = true;
                    }
                } else {
                    changed |= entries.remove(key).is_some();
                }
            }
            if changed {
                let next = ConfigFile {
                    version: VERSION,
                    entries,
                };
                self.save(&next)?;
                inner.data = next;
                inner.known_stamp = FileStamp::current(&self.path);
            }
            inner.revision += 1;
            Ok(Patch {
                revision: inner.revision,
                changes,
            })
        })
    }

    fn error(&self, error: io::Error) -> String {
        format!("{}: {error}", self.path.display())
    }
}

// Async commands run off the main thread; spawn_blocking further isolates the
// blocking filesystem work from the async runtime.
#[tauri::command]
pub async fn open_desktop_config(
    state: State<'_, Arc<DesktopConfig>>,
    legacy: Option<Records>,
) -> Result<Snapshot, String> {
    let store = Arc::clone(state.inner());
    tauri::async_runtime::spawn_blocking(move || store.open(legacy).map_err(|err| store.error(err)))
        .await
        .map_err(|err| err.to_string())?
}

#[tauri::command]
pub async fn write_desktop_config(
    app: AppHandle,
    state: State<'_, Arc<DesktopConfig>>,
    changes: Changes,
) -> Result<Patch, String> {
    let store = Arc::clone(state.inner());
    tauri::async_runtime::spawn_blocking(move || {
        let patch = store.update(changes).map_err(|err| store.error(err))?;
        if let Err(error) = app.emit("desk-config-changed", &patch) {
            eprintln!("Could not announce desktop config change: {error}");
        }
        Ok(patch)
    })
    .await
    .map_err(|err| err.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_config<T>(run: impl FnOnce(DesktopConfig) -> T) -> T {
        use std::sync::atomic::{AtomicUsize, Ordering};
        static NEXT: AtomicUsize = AtomicUsize::new(0);
        let path = std::env::temp_dir().join(format!(
            "terrypet-config-{}-{}",
            std::process::id(),
            NEXT.fetch_add(1, Ordering::Relaxed)
        ));
        struct Cleanup(PathBuf);
        impl Drop for Cleanup {
            fn drop(&mut self) {
                let _ = fs::remove_dir_all(&self.0);
            }
        }
        let cleanup = Cleanup(path);
        run(DesktopConfig::new(cleanup.0.clone()))
    }

    #[test]
    fn migrates_legacy_data_once_and_keeps_json_values_editable() {
        temp_config(|store| {
            let pet = "TerryPet.desktop.profile.v1";
            let care = "TerryPet.care.v1:main";
            let imported = store
                .open(Some(BTreeMap::from([
                    (
                        pet.into(),
                        r#"{"petName":"团子","outfit":{"head":"straw"}}"#.into(),
                    ),
                    (care.into(), r#"{"affinity":0.7}"#.into()),
                    ("terrypet.circleToy".into(), "1".into()),
                    ("TerryPet.lan.uuid.v1".into(), "a-legacy-id".into()),
                    ("other".into(), "ignore".into()),
                ])))
                .unwrap();
            assert_eq!(imported.entries.len(), 4);
            assert_eq!(imported.entries["TerryPet.lan.uuid.v1"], "a-legacy-id");
            let file = store.read().unwrap();
            assert_eq!(file.entries[pet]["petName"], "团子");
            assert_eq!(file.entries["terrypet.circleToy"], 1);

            store
                .update(BTreeMap::from([
                    (pet.into(), None),
                    (care.into(), Some(r#"{"affinity":0.9}"#.into())),
                ]))
                .unwrap();
            let sibling = DesktopConfig::new(store.path.parent().unwrap().to_owned());
            sibling
                .update(BTreeMap::from([(
                    "terrypet.circleToy".into(),
                    Some("0".into()),
                )]))
                .unwrap();
            let reopened = store.open(Some(imported.entries)).unwrap();
            assert!(!reopened.entries.contains_key(pet));
            assert_eq!(reopened.entries[care], r#"{"affinity":0.9}"#);
            assert_eq!(reopened.entries["terrypet.circleToy"], "0");
            assert_eq!(store.open(None).unwrap().entries, reopened.entries);
        });
    }

    #[test]
    fn preserves_invalid_and_newer_files_and_can_retry_migration() {
        temp_config(|store| {
            assert!(store.open(None).is_err());
            assert!(!store.path.exists());
            assert!(store.open(Some(Records::new())).is_ok());
            for text in ["{invalid", r#"{"version":2,"entries":{}}"#] {
                fs::write(&store.path, text).unwrap();
                assert!(store.open(Some(Records::new())).is_err());
                assert!(store.update(Changes::new()).is_err());
                assert_eq!(fs::read_to_string(&store.path).unwrap(), text);
            }
        });
    }

    #[test]
    fn reuses_in_memory_cache_between_own_updates_and_writes_compact_json() {
        temp_config(|store| {
            let care = "TerryPet.care.v1:main";
            store.open(Some(Records::new())).unwrap();
            store
                .update(BTreeMap::from([(
                    care.into(),
                    Some(r#"{"hunger":0.7}"#.into()),
                )]))
                .unwrap();
            let key = "TerryPet.desktop.profile.v1";
            for i in 0..25 {
                store
                    .update(BTreeMap::from([(
                        key.into(),
                        Some(format!(r#"{{"n":{i}}}"#)),
                    )]))
                    .unwrap();
            }
            let raw = fs::read_to_string(&store.path).unwrap();
            assert!(!raw.contains("\n  "), "routine saves are compact, not pretty");
            {
                let inner = store.inner.lock().unwrap();
                assert_eq!(inner.data.entries[key]["n"], 24);
                assert_eq!(inner.data.entries[care]["hunger"], 0.7);
            }

            // A failed staging write must leave the cache at the last committed
            // state so the caller's retry starts from a clean base.
            let staged_dir = store.path.with_extension("json.tmp");
            fs::remove_file(&staged_dir).ok();
            fs::create_dir(&staged_dir).unwrap();
            let blocked = store.update(BTreeMap::from([(care.into(), None)]));
            assert!(blocked.is_err());
            assert_eq!(store.inner.lock().unwrap().data.entries[care]["hunger"], 0.7);
            fs::remove_dir(&staged_dir).unwrap();
            store
                .update(BTreeMap::from([(care.into(), None)]))
                .unwrap();
            assert!(!store.read().unwrap().entries.contains_key(care));
        });
    }
}
