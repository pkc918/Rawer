use crate::directory_settings;
use std::{
    fs::{self, OpenOptions},
    io::{BufWriter, Write},
    path::Path,
};

pub(crate) fn write_edited_png(
    output: &Path,
    source_name: &str,
    write: impl FnOnce(&mut BufWriter<fs::File>) -> Result<(), String>,
) -> Result<String, String> {
    fs::create_dir_all(output).map_err(|error| error.to_string())?;
    let name = Path::new(source_name)
        .file_stem()
        .and_then(|name| name.to_str())
        .filter(|name| !name.is_empty())
        .unwrap_or("photo")
        .chars()
        .map(|character| {
            if character.is_control() || "/\\:<>|\"?*".contains(character) {
                '_'
            } else {
                character
            }
        })
        .collect::<String>();
    let path = output.join(format!(
        "{name}-edited-{}.png",
        uuid::Uuid::new_v4().simple()
    ));
    let file = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&path)
        .map_err(|error| error.to_string())?;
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
pub(crate) async fn export_bitmap_photo(
    app: tauri::AppHandle,
    request: tauri::ipc::Request<'_>,
) -> Result<String, String> {
    let output = directory_settings::export_directory(&app)?;
    let name = request
        .headers()
        .get("x-file-name")
        .and_then(|value| value.to_str().ok())
        .ok_or("缺少图片名称")?;
    let name = percent_encoding::percent_decode_str(name)
        .decode_utf8()
        .map_err(|error| error.to_string())?
        .into_owned();
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("缺少图片数据".into());
    };
    if !bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        return Err("图片导出数据格式无效".into());
    }
    let bytes = bytes.clone();
    tauri::async_runtime::spawn_blocking(move || {
        write_edited_png(&output, &name, |writer| {
            writer.write_all(&bytes).map_err(|error| error.to_string())
        })
    })
    .await
    .map_err(|error| error.to_string())?
}
