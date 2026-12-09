use crate::{directory_settings, export_metadata};
use serde::Deserialize;
use std::{
    fs::{self, OpenOptions},
    io::{BufWriter, ErrorKind, Write},
    path::{Path, PathBuf},
};
use tauri::Manager;

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "lowercase")]
pub(crate) enum PhotoFormat {
    Png,
    Jpeg,
}

impl PhotoFormat {
    fn extension(self) -> &'static str {
        match self {
            Self::Png => "png",
            Self::Jpeg => "jpg",
        }
    }

    fn matches(self, bytes: &[u8]) -> bool {
        match self {
            Self::Png => bytes.starts_with(b"\x89PNG\r\n\x1a\n"),
            Self::Jpeg => bytes.starts_with(b"\xff\xd8\xff"),
        }
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ExportOptions {
    pub(crate) file_name: String,
    pub(crate) format: PhotoFormat,
    pub(crate) image_size: Option<ImageSize>,
    pub(crate) metadata: Option<export_metadata::ExportMetadata>,
    directory: Option<PathBuf>,
}

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ImageSize {
    pub(crate) width: u32,
    pub(crate) height: u32,
}

impl ExportOptions {
    pub(crate) fn output_directory(&self, app: &tauri::AppHandle) -> Result<PathBuf, String> {
        match &self.directory {
            Some(directory) if directory.is_absolute() => Ok(directory.clone()),
            Some(_) => Err("导出位置无效".into()),
            None => directory_settings::export_directory(app),
        }
    }
}

fn validate_file_name(name: &str) -> Result<&str, String> {
    let name = name.trim();
    let first_component = name.split('.').next().unwrap_or_default().trim_end();
    let first_component = first_component.to_ascii_uppercase();
    let reserved = matches!(first_component.as_str(), "CON" | "PRN" | "AUX" | "NUL")
        || first_component
            .strip_prefix("COM")
            .or_else(|| first_component.strip_prefix("LPT"))
            .is_some_and(|number| {
                matches!(number.as_bytes(), [b'1'..=b'9']) || matches!(number, "¹" | "²" | "³")
            });
    if reserved
        || name.is_empty()
        || name.ends_with('.')
        || name
            .chars()
            .any(|character| character.is_control() || "/\\:<>|\"?*".contains(character))
    {
        return Err("请输入有效的文件名".into());
    }
    Ok(name)
}

pub(crate) fn write_export(
    output: &Path,
    name: &str,
    format: PhotoFormat,
    write: impl FnOnce(&mut BufWriter<fs::File>) -> Result<(), String>,
) -> Result<String, String> {
    let name = validate_file_name(name)?;
    let extension = format.extension();
    fs::create_dir_all(output).map_err(|error| error.to_string())?;
    let mut index = 1;
    let (path, file) = loop {
        let file_name = if index == 1 {
            format!("{name}.{extension}")
        } else {
            format!("{name} ({index}).{extension}")
        };
        let path = output.join(file_name);
        match OpenOptions::new().write(true).create_new(true).open(&path) {
            Ok(file) => break (path, file),
            Err(error) if error.kind() == ErrorKind::AlreadyExists => index += 1,
            Err(error) => return Err(error.to_string()),
        }
    };
    let mut writer = BufWriter::new(file);
    let result =
        write(&mut writer).and_then(|()| writer.flush().map_err(|error| error.to_string()));
    drop(writer);
    if let Err(error) = result {
        let _ = fs::remove_file(&path);
        return Err(error);
    }
    Ok(path.to_string_lossy().into_owned())
}

#[tauri::command]
pub(crate) async fn choose_export_directory(
    window: tauri::Window,
    directory: Option<PathBuf>,
) -> Result<Option<PathBuf>, String> {
    let current = match directory {
        Some(directory) if directory.is_absolute() => directory,
        _ => directory_settings::export_directory(window.app_handle())?,
    };
    tauri::async_runtime::spawn_blocking(move || {
        directory_settings::pick_directory(&window, &current)
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
pub(crate) async fn export_bitmap_photo(
    app: tauri::AppHandle,
    request: tauri::ipc::Request<'_>,
) -> Result<String, String> {
    let options = request
        .headers()
        .get("x-export-options")
        .and_then(|value| value.to_str().ok())
        .ok_or("缺少导出设置")?;
    let options = percent_encoding::percent_decode_str(options)
        .decode_utf8()
        .map_err(|_| "导出设置无效")?;
    let options: ExportOptions = serde_json::from_str(&options).map_err(|_| "导出设置无效")?;
    let output = options.output_directory(&app)?;
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("缺少图片数据".into());
    };
    if !options.format.matches(bytes) {
        return Err("图片导出数据格式无效".into());
    }
    let bytes = bytes.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let bytes = match options.metadata.as_ref() {
            Some(metadata) => export_metadata::embed(bytes, options.format, metadata)?,
            None => bytes,
        };
        write_export(&output, &options.file_name, options.format, |writer| {
            writer.write_all(&bytes).map_err(|error| error.to_string())
        })
    })
    .await
    .map_err(|error| error.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn exports_with_the_requested_name_and_preserves_an_existing_file() {
        let directory =
            std::env::temp_dir().join(format!("rawer-exports-{}", uuid::Uuid::new_v4()));
        let write = |data: &'static [u8]| {
            move |out: &mut BufWriter<fs::File>| {
                out.write_all(data).map_err(|error| error.to_string())
            }
        };
        let first =
            write_export(&directory, "山野", PhotoFormat::Jpeg, write(b"original")).unwrap();
        let second = write_export(&directory, "山野", PhotoFormat::Jpeg, write(b"next")).unwrap();
        assert_eq!(Path::new(&first), directory.join("山野.jpg"));
        assert_eq!(Path::new(&second), directory.join("山野 (2).jpg"));
        assert_eq!(fs::read(first).unwrap(), b"original");
        assert_eq!(fs::read(second).unwrap(), b"next");

        assert!(write_export(&directory, "../unsafe", PhotoFormat::Png, write(b"")).is_err());
        assert!(write_export(&directory, "CON", PhotoFormat::Png, write(b"")).is_err());
        assert!(
            write_export(&directory, "partial", PhotoFormat::Png, |_| Err(
                "failed".into()
            ))
            .is_err()
        );
        assert!(!directory.join("partial.png").exists());
        fs::remove_dir_all(directory).unwrap();
    }
}
