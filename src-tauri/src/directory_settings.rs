use crate::{atomic_file, photo_library::LibraryRoot};
use serde::{Deserialize, Serialize};
use std::{
    fs::{self, OpenOptions},
    io::ErrorKind,
    path::{Path, PathBuf},
    sync::Mutex,
};
use tauri::Manager;
use uuid::Uuid;

#[derive(Clone, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct DirectoryPreferences {
    project_directory: Option<PathBuf>,
    export_directory: Option<PathBuf>,
}

impl DirectoryPreferences {
    fn read(path: &Path) -> Result<Self, String> {
        match fs::read(path) {
            Ok(bytes) => serde_json::from_slice(&bytes).map_err(|error| error.to_string()),
            Err(error) if error.kind() == ErrorKind::NotFound => Ok(Self::default()),
            Err(error) => Err(error.to_string()),
        }
    }
}

pub(crate) struct DirectorySettings {
    path: PathBuf,
    preferences: DirectoryPreferences,
    default_library: LibraryRoot,
    default_export_directory: PathBuf,
    active_library: LibraryRoot,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) enum DirectorySetting {
    ProjectDirectory,
    ExportDirectory,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct DirectorySnapshot {
    project_directory: PathBuf,
    export_directory: PathBuf,
    project_restart_required: bool,
}

impl DirectorySettings {
    pub(crate) fn load(app: &tauri::AppHandle) -> Result<Self, Box<dyn std::error::Error>> {
        let paths = app.path();
        let path = paths.app_config_dir()?.join("directory-preferences.json");
        let default_library = LibraryRoot::new(paths.app_data_dir()?.join("photo-library"));
        let pictures = paths
            .picture_dir()
            .or_else(|_| paths.home_dir().map(|path| path.join("Pictures")))?;
        Ok(Self::read(path, default_library, pictures.join("Rawer"))?)
    }

    fn read(
        path: PathBuf,
        default_library: LibraryRoot,
        default_export_directory: PathBuf,
    ) -> Result<Self, String> {
        let preferences = DirectoryPreferences::read(&path)?;
        let active_library = preferences
            .project_directory
            .clone()
            .map(LibraryRoot::at_projects_directory)
            .unwrap_or_else(|| default_library.clone());
        Ok(Self {
            path,
            preferences,
            default_library,
            default_export_directory,
            active_library,
        })
    }

    fn project_directory(&self) -> &Path {
        self.preferences
            .project_directory
            .as_deref()
            .unwrap_or(self.default_library.projects_directory())
    }

    fn export_directory(&self) -> &Path {
        self.preferences
            .export_directory
            .as_deref()
            .unwrap_or(&self.default_export_directory)
    }

    fn snapshot(&self) -> DirectorySnapshot {
        DirectorySnapshot {
            project_directory: self.project_directory().to_path_buf(),
            export_directory: self.export_directory().to_path_buf(),
            project_restart_required: self.project_directory()
                != self.active_library.projects_directory(),
        }
    }

    fn set(
        &mut self,
        setting: DirectorySetting,
        path: PathBuf,
        canonical: &Path,
    ) -> Result<DirectorySnapshot, String> {
        let mut next = self.preferences.clone();
        let (preference, default) = match setting {
            DirectorySetting::ProjectDirectory => (
                &mut next.project_directory,
                self.default_library.projects_directory(),
            ),
            DirectorySetting::ExportDirectory => (
                &mut next.export_directory,
                self.default_export_directory.as_path(),
            ),
        };
        *preference = (path != default
            && default.canonicalize().ok().as_deref() != Some(canonical))
        .then_some(path);
        atomic_file::write_json(&self.path, &next)?;
        self.preferences = next;
        Ok(self.snapshot())
    }
}

fn validate_directory(path: &Path) -> Result<PathBuf, String> {
    if !path.is_absolute() {
        return Err("请输入绝对文件夹路径".into());
    }
    let canonical = path.canonicalize().map_err(|error| error.to_string())?;
    let probe = canonical.join(format!(".rawer-write-test-{}", Uuid::new_v4().simple()));
    OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&probe)
        .map_err(|error| error.to_string())?;
    fs::remove_file(&probe).map_err(|error| error.to_string())?;
    Ok(canonical)
}

pub(crate) fn library_root(app: &tauri::AppHandle) -> Result<LibraryRoot, String> {
    let settings = app.state::<Mutex<DirectorySettings>>();
    let settings = settings.lock().map_err(|_| "目录设置不可用")?;
    Ok(settings.active_library.clone())
}

pub(crate) fn export_directory(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let settings = app.state::<Mutex<DirectorySettings>>();
    let settings = settings.lock().map_err(|_| "目录设置不可用")?;
    Ok(settings.export_directory().to_path_buf())
}

#[tauri::command]
pub(crate) fn get_directory_settings(
    settings: tauri::State<'_, Mutex<DirectorySettings>>,
) -> Result<DirectorySnapshot, String> {
    Ok(settings.lock().map_err(|_| "目录设置不可用")?.snapshot())
}

#[tauri::command]
pub(crate) async fn choose_directory_setting(
    window: tauri::Window,
    setting: DirectorySetting,
) -> Result<Option<DirectorySnapshot>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = window.state::<Mutex<DirectorySettings>>();
        let current = {
            let settings = state.lock().map_err(|_| "目录设置不可用")?;
            match setting {
                DirectorySetting::ProjectDirectory => settings.project_directory(),
                DirectorySetting::ExportDirectory => settings.export_directory(),
            }
            .to_path_buf()
        };
        let Some(path) = pick_directory(&window, &current)? else {
            return Ok(None);
        };
        let canonical = validate_directory(&path)?;
        state
            .lock()
            .map_err(|_| "目录设置不可用")?
            .set(setting, path, &canonical)
            .map(Some)
    })
    .await
    .map_err(|error| error.to_string())?
}

// Native picker dispatches to the main thread while the caller waits on a worker.
#[cfg(desktop)]
pub(crate) fn pick_directory(
    window: &tauri::Window,
    current: &Path,
) -> Result<Option<PathBuf>, String> {
    use tauri_plugin_dialog::DialogExt;

    let mut dialog = window.dialog().file().set_can_create_directories(true);
    #[cfg(any(windows, target_os = "macos"))]
    {
        dialog = dialog.set_parent(window);
    }
    let current: PathBuf = current.components().collect();
    if let Some(directory) = current.ancestors().find(|directory| directory.is_dir()) {
        dialog = dialog.set_directory(directory);
    }
    dialog
        .blocking_pick_folder()
        .map(|folder| {
            folder
                .simplified()
                .into_path()
                .map_err(|error| error.to_string())
        })
        .transpose()
}

#[cfg(not(desktop))]
pub(crate) fn pick_directory(
    _window: &tauri::Window,
    _current: &Path,
) -> Result<Option<PathBuf>, String> {
    Err("当前平台不支持选择文件夹".into())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{photo_export, photo_library};
    use std::io::Write;

    struct TestDirectory(PathBuf);

    impl Drop for TestDirectory {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn exports_switch_on_save_and_projects_switch_on_restart() {
        let temp = TestDirectory(std::env::temp_dir().join(format!("rawer-{}", Uuid::new_v4())));
        let config = temp.0.join("config/directories.json");
        let default_library = LibraryRoot::new(temp.0.join("data/photo-library"));
        let default_export = temp.0.join("Pictures/Rawer");
        let reopen = || {
            DirectorySettings::read(
                config.clone(),
                default_library.clone(),
                default_export.clone(),
            )
            .unwrap()
        };
        let mut settings = reopen();
        let defaults = settings.snapshot();
        assert_eq!(
            defaults.project_directory,
            default_library.projects_directory()
        );
        assert_eq!(defaults.export_directory, default_export);
        assert!(!defaults.project_restart_required);
        let original = photo_library::create_project(&settings.active_library, "Original").unwrap();

        let custom_project = temp.0.join("Custom projects");
        let unrelated_folder = custom_project.join("Unrelated");
        fs::create_dir_all(&unrelated_folder).unwrap();
        let canonical = validate_directory(&custom_project).unwrap();
        let pending = settings
            .set(
                DirectorySetting::ProjectDirectory,
                custom_project.clone(),
                &canonical,
            )
            .unwrap();
        assert_eq!(pending.project_directory, custom_project);
        assert!(pending.project_restart_required);
        assert_eq!(settings.active_library, default_library);

        let custom_export = temp.0.join("Custom exports");
        fs::create_dir_all(&custom_export).unwrap();
        let canonical = validate_directory(&custom_export).unwrap();
        settings
            .set(
                DirectorySetting::ExportDirectory,
                custom_export.clone(),
                &canonical,
            )
            .unwrap();
        let file = photo_export::write_export(
            settings.export_directory(),
            "photo-edited",
            photo_export::PhotoFormat::Png,
            |out| {
                out.write_all(b"test image")
                    .map_err(|error| error.to_string())
            },
        )
        .unwrap();
        let file = PathBuf::from(file);
        assert_eq!(file.parent(), Some(custom_export.as_path()));
        assert_eq!(fs::read(file).unwrap(), b"test image");

        let restarted = reopen();
        assert_eq!(restarted.export_directory(), custom_export);
        assert!(!restarted.snapshot().project_restart_required);
        let catalog = photo_library::load_workspace(&restarted.active_library)
            .unwrap()
            .unwrap();
        assert_eq!(catalog.len(), 1);
        assert_ne!(catalog[0].id, original.id);
        assert!(custom_project.join(&catalog[0].name).is_dir());
        assert!(!unrelated_folder.join(".rawer").exists());
        assert!(
            default_library
                .projects_directory()
                .join("Original")
                .is_dir()
        );
    }

    #[test]
    fn validates_a_directory_before_committing_it() {
        let temp = TestDirectory(std::env::temp_dir().join(format!("rawer-{}", Uuid::new_v4())));
        fs::create_dir_all(&temp.0).unwrap();
        let file = temp.0.join("file");
        fs::write(&file, b"keep").unwrap();

        assert!(validate_directory(Path::new("relative/path")).is_err());
        assert!(validate_directory(&file).is_err());
        assert_eq!(fs::read(file).unwrap(), b"keep");
    }
}
