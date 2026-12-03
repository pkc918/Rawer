use crate::{atomic_file::write_bytes, xmp_edits};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    fs,
    io::{ErrorKind, Read},
    path::{Path, PathBuf},
    time::SystemTime,
};

const COMPONENTS: &[&str] = &[
    "light",
    "color",
    "effects",
    "curves",
    "mixer",
    "grading",
    "details",
    "optics",
    "lensBlur",
    "calibration",
    "crop",
    "retouch",
    "masks",
    "blemishes",
];

#[derive(Clone, Debug, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PhotoEditDocument {
    pub version: u32,
    pub editor_state: Value,
}

impl PhotoEditDocument {
    pub fn validate(&self, asset_id: &str) -> Result<(), String> {
        if self.version != 1 {
            return Err("照片配置文件版本暂不支持".into());
        }
        let state = &self.editor_state;
        if !matches!(state["schemaVersion"].as_u64(), Some(1 | 2)) {
            return Err("照片的编辑参数结构版本暂不支持".into());
        }
        if state["source"]["assetKey"].as_str() != Some(asset_id) {
            return Err("照片配置文件与原片不匹配".into());
        }
        for section in ["defaults", "values"] {
            let groups = state[section]
                .as_object()
                .ok_or("照片配置文件缺少组件参数")?;
            if groups.keys().any(|key| !COMPONENTS.contains(&key.as_str()))
                || COMPONENTS.iter().any(|key| {
                    // These components were added after the first sidecar format.
                    if matches!(*key, "crop" | "retouch" | "blemishes" | "masks")
                        && !groups.contains_key(*key)
                    {
                        return false;
                    }
                    !groups.get(*key).is_some_and(Value::is_object)
                })
            {
                return Err("照片配置文件的组件参数不完整或包含未知组件".into());
            }
            if let Some(masks) = groups.get("masks") {
                serde_json::from_value::<rawer_engine::MaskSettings>(masks.clone())
                    .map_err(|_| "蒙版参数无效".to_string())?
                    .validate()?;
            }
        }
        Ok(())
    }
}

pub fn sidecar_path(original: &Path) -> PathBuf {
    original.with_extension("xmp")
}

fn read_optional(path: &Path) -> Result<Option<String>, String> {
    let file = match fs::File::open(path) {
        Ok(file) => file,
        Err(error) if error.kind() == ErrorKind::NotFound => return Ok(None),
        Err(error) => return Err(format!("无法读取照片配置 {}：{error}", path.display())),
    };
    let mut bytes = Vec::new();
    file.take(xmp_edits::MAX_BYTES as u64 + 1)
        .read_to_end(&mut bytes)
        .map_err(|e| e.to_string())?;
    if bytes.len() > xmp_edits::MAX_BYTES {
        return Err("照片配置文件过大".into());
    }
    String::from_utf8(bytes)
        .map(Some)
        .map_err(|e| format!("照片配置不是 UTF-8：{e}"))
}

pub fn load(original: &Path, asset_id: &str) -> Result<Option<PhotoEditDocument>, String> {
    let Some(xml) = read_optional(&sidecar_path(original))? else {
        return Ok(None);
    };
    let document = xmp_edits::read(&xml)?;
    if let Some(document) = &document {
        document.validate(asset_id)?;
    }
    Ok(document)
}

pub fn save(original: &Path, asset_id: &str, document: &PhotoEditDocument) -> Result<(), String> {
    document.validate(asset_id)?;
    // Invalid XML and future versions are never overwritten.
    if load(original, asset_id)?.as_ref() == Some(document) {
        return Ok(());
    }
    let existing = read_optional(&sidecar_path(original))?;
    let xml = xmp_edits::update(existing.as_deref(), document)?;
    write_bytes(&sidecar_path(original), xml.as_bytes())
}

pub fn modified_at(original: &Path) -> Option<SystemTime> {
    fs::metadata(sidecar_path(original))
        .and_then(|meta| meta.modified())
        .ok()
}

#[cfg(test)]
mod tests {
    use super::*;
    struct Directory(PathBuf);
    impl Directory {
        fn new() -> Self {
            let path = std::env::temp_dir()
                .join(format!("rawer-xmp-test-{}", uuid::Uuid::new_v4().simple()));
            fs::create_dir_all(&path).unwrap();
            Self(path)
        }
        fn original(&self) -> PathBuf {
            self.0.join("照片.ARW")
        }
    }
    impl Drop for Directory {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }
    fn document(exposure: f64) -> PhotoEditDocument {
        let groups: serde_json::Map<String, Value> = COMPONENTS
            .iter()
            .map(|key| {
                let value = if *key == "masks" {
                    serde_json::json!({"items":[]})
                } else {
                    serde_json::json!({})
                };
                ((*key).into(), value)
            })
            .collect();
        let mut state = serde_json::json!({"schemaVersion":2,"source":{"assetKey":"asset"},"defaults":groups,"values":groups});
        state["values"]["light"] = serde_json::json!({"exposure":exposure});
        state["values"]["color"] = serde_json::json!({"temperature":null,"whiteBalance":"as-shot"});
        PhotoEditDocument {
            version: 1,
            editor_state: state,
        }
    }
    #[test]
    fn accepts_old_sidecars_and_roundtrips_crop_retouch_and_masks() {
        let directory = Directory::new();
        let original = directory.original();
        let mut old = document(0.7);
        for section in ["defaults", "values"] {
            let groups = old.editor_state[section].as_object_mut().unwrap();
            for key in ["crop", "retouch", "blemishes", "masks"] {
                groups.remove(key);
            }
        }
        save(&original, "asset", &old).unwrap();
        assert_eq!(load(&original, "asset").unwrap(), Some(old));
        let mut cropped = document(0.7);
        cropped.editor_state["values"]["crop"] = serde_json::json!({"x":0.1,"y":0.2,"width":0.6,"height":0.5,"angle":0,"aspect":null,"locked":false});
        let retouch = serde_json::json!({"enabled":true,"strokes":[{"mode":"remove","radius":0.02,"points":[{"x":0.1,"y":0.25}],"opacity":1.0,"feather":0.35}]});
        cropped.editor_state["values"]["retouch"] = retouch.clone();
        cropped.editor_state["values"]["blemishes"] = retouch;
        cropped.editor_state["values"]["masks"] = serde_json::json!({"items":[{
            "id": "mask1", "name": "蒙版 1", "enabled": true, "inverted": false,
            "adjustments": {"exposure":1,"shadows":0,"highlights":0,"saturation":0},
            "components": [{"kind":"linear","operation":"add",
                "start":{"x":0,"y":0.5},"end":{"x":1,"y":0.5}}]
        }]});
        save(&original, "asset", &cropped).unwrap();
        assert_eq!(load(&original, "asset").unwrap(), Some(cropped));
    }
    #[test]
    fn ignores_json_without_migrating_archiving_or_resurrecting_it() {
        let directory = Directory::new();
        let original = directory.original();
        let json = PathBuf::from(format!("{}.rawer.json", original.display()));
        fs::write(&json, b"broken JSON must be ignored too").unwrap();
        assert!(load(&original, "asset").unwrap().is_none());
        assert!(!sidecar_path(&original).exists());
        assert!(modified_at(&original).is_none());
        save(&original, "asset", &document(1.3)).unwrap();
        let modified = fs::metadata(sidecar_path(&original))
            .unwrap()
            .modified()
            .unwrap();
        assert_eq!(modified_at(&original), Some(modified));
        assert_eq!(load(&original, "asset").unwrap(), Some(document(1.3)));
        assert_eq!(fs::read(&json).unwrap(), b"broken JSON must be ignored too");
        assert!(!PathBuf::from(format!("{}.bak", json.display())).exists());
        fs::remove_file(sidecar_path(&original)).unwrap();
        assert!(load(&original, "asset").unwrap().is_none());
    }
    #[test]
    fn updates_xmp_and_retains_foreign_metadata_without_rewriting_unchanged_settings() {
        let directory = Directory::new();
        let original = directory.original();
        let xml = r#"<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns:crs="http://ns.adobe.com/camera-raw-settings/1.0/" xmlns:future="urn:future/"><rdf:Description rdf:about="" crs:Exposure2012="+0.50"><future:Custom>保留 &amp; unchanged</future:Custom></rdf:Description></rdf:RDF>"#;
        fs::write(sidecar_path(&original), xml).unwrap();
        save(&original, "asset", &document(1.3)).unwrap();
        let saved = fs::read_to_string(sidecar_path(&original)).unwrap();
        assert!(saved.contains(r#"crs:Exposure2012="+0.50""#));
        assert!(saved.contains("<future:Custom>保留 &amp; unchanged</future:Custom>"));
        assert_eq!(load(&original, "asset").unwrap(), Some(document(1.3)));
        save(&original, "asset", &document(1.3)).unwrap();
        assert_eq!(fs::read_to_string(sidecar_path(&original)).unwrap(), saved);
    }
    #[test]
    fn corrupt_or_future_xmp_is_not_overwritten() {
        let directory = Directory::new();
        let original = directory.original();
        let mut future = document(0.7);
        future.version = 99;
        for xml in [
            "<broken>".to_string(),
            xmp_edits::update(None, &future).unwrap(),
        ] {
            fs::write(sidecar_path(&original), &xml).unwrap();
            assert!(load(&original, "asset").is_err());
            assert!(save(&original, "asset", &document(1.3)).is_err());
            assert_eq!(fs::read_to_string(sidecar_path(&original)).unwrap(), xml);
        }
    }
}
