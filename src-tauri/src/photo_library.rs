use std::{
    fs,
    io::{BufReader, Cursor},
    panic::{AssertUnwindSafe, catch_unwind},
    path::{Path, PathBuf},
};

use crate::{
    atomic_file::write_json,
    photo_edits::{self, PhotoEditDocument},
};
use exif::{In, Reader, Tag, Value};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

const RAW_EXTENSIONS: &[&str] = &[
    "3fr", "ari", "arq", "arw", "cr2", "cr3", "crw", "dcs", "dcr", "dng", "erf", "fff", "iiq",
    "kdc", "mef", "mos", "mrw", "nef", "nrw", "orf", "pef", "raf", "raw", "rw2", "rwl", "sr2",
    "srf", "srw", "x3f",
];

#[derive(Clone, Debug, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PhotoMetadata {
    pub iso: Option<f64>,
    pub focal_length: Option<f64>,
    pub lens_range: Option<[f64; 2]>,
    pub aperture: Option<f64>,
    pub exposure_time: Option<f64>,
    pub exposure_bias: Option<f64>,
    pub make: Option<String>,
    pub model: Option<String>,
    pub lens_model: Option<String>,
    pub captured_at: Option<String>,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub orientation: Option<u16>,
    pub bit_depth: Option<usize>,
    pub white_balance_coefficients: Option<Vec<f32>>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StoredPhoto {
    pub id: String,
    pub name: String,
    pub byte_length: u64,
    pub original_path: String,
    pub preview_path: Option<String>,
    pub preview_kind: String,
    pub metadata: PhotoMetadata,
    pub metadata_status: String,
    pub is_raw: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub edit_document: Option<PhotoEditDocument>,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct AssetRecord {
    id: String,
    name: String,
    byte_length: u64,
    original_file: String,
    preview_file: Option<String>,
    preview_kind: String,
    metadata: PhotoMetadata,
    metadata_status: String,
    is_raw: bool,
    // Preserve the decoder's detailed information independently of UI fields.
    raw_details: Option<serde_json::Value>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogPhoto {
    pub id: String,
    pub name: String,
    pub asset_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub adjustments: Option<serde_json::Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub editor_state: Option<serde_json::Value>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogProject {
    pub id: String,
    pub name: String,
    pub created_at: String,
    pub updated_at: String,
    pub photos: Vec<CatalogPhoto>,
}

#[derive(Deserialize, Serialize)]
struct Catalog {
    version: u32,
    projects: Vec<CatalogProject>,
}

fn positive(value: f64) -> Option<f64> {
    (value.is_finite() && value > 0.0).then_some(value)
}

fn nonempty(value: &str) -> Option<String> {
    let value = value.trim_matches('\0').trim();
    (!value.is_empty()).then(|| value.to_owned())
}

fn exif_number(exif: &exif::Exif, tag: Tag) -> Option<f64> {
    match &exif
        .get_field(tag, In::PRIMARY)
        .or_else(|| {
            exif.fields()
                .find(|field| field.tag.number() == tag.number())
        })?
        .value
    {
        Value::Rational(values) => values.first().map(|v| v.to_f64()),
        Value::SRational(values) => values.first().map(|v| v.to_f64()),
        value => value.get_uint(0).map(f64::from),
    }
}

fn exif_text(exif: &exif::Exif, tag: Tag) -> Option<String> {
    match &exif
        .get_field(tag, In::PRIMARY)
        .or_else(|| {
            exif.fields()
                .find(|field| field.tag.number() == tag.number())
        })?
        .value
    {
        Value::Ascii(values) => values
            .first()
            .and_then(|v| nonempty(&String::from_utf8_lossy(v))),
        _ => None,
    }
}

fn read_standard_metadata(bytes: &[u8]) -> PhotoMetadata {
    let mut metadata = PhotoMetadata::default();
    if let Ok(exif) = Reader::new().read_from_container(&mut BufReader::new(Cursor::new(bytes))) {
        metadata.iso = exif_number(&exif, Tag::PhotographicSensitivity)
            .and_then(positive)
            .or_else(|| exif_number(&exif, Tag::ISOSpeed).and_then(positive));
        metadata.focal_length = exif_number(&exif, Tag::FocalLength).and_then(positive);
        metadata.aperture = exif_number(&exif, Tag::FNumber).and_then(positive);
        metadata.exposure_time = exif_number(&exif, Tag::ExposureTime).and_then(positive);
        metadata.exposure_bias =
            exif_number(&exif, Tag::ExposureBiasValue).filter(|v| v.is_finite());
        metadata.make = exif_text(&exif, Tag::Make);
        metadata.model = exif_text(&exif, Tag::Model);
        metadata.lens_model = exif_text(&exif, Tag::LensModel);
        metadata.captured_at = exif_text(&exif, Tag::DateTimeOriginal);
        metadata.orientation = exif_number(&exif, Tag::Orientation).map(|v| v as u16);
        metadata.bit_depth = exif_number(&exif, Tag::BitsPerSample).map(|v| v as usize);
        metadata.width = exif_number(&exif, Tag::PixelXDimension).map(|v| v as u32);
        metadata.height = exif_number(&exif, Tag::PixelYDimension).map(|v| v as u32);
        if let Some(field) = exif.get_field(Tag::LensSpecification, In::PRIMARY)
            && let Value::Rational(values) = &field.value
            && values.len() >= 2
        {
            metadata.lens_range = lens_range(values[0].to_f64(), values[1].to_f64());
        }
    }
    if let Ok(reader) = image::ImageReader::new(Cursor::new(bytes)).with_guessed_format()
        && let Ok((width, height)) = reader.into_dimensions()
    {
        metadata.width = Some(width);
        metadata.height = Some(height);
    }
    metadata
}

fn lens_range(min: f64, max: f64) -> Option<[f64; 2]> {
    (positive(min).is_some() && positive(max).is_some() && min <= max).then_some([min, max])
}

fn read_raw_metadata(
    _path: &Path,
    bytes: &[u8],
) -> Result<
    (
        PhotoMetadata,
        serde_json::Value,
        Option<image::DynamicImage>,
    ),
    String,
> {
    let mut metadata = read_standard_metadata(bytes);
    let preview = rawer_engine::embedded_preview(bytes).ok();
    let sensor = match rawer_engine::decode_sensor_data(
        bytes,
        &rawer_raw::Limits {
            max_width: 32_768,
            max_height: 32_768,
            max_pixels: 80_000_000,
            max_alloc: 768 * 1024 * 1024,
        },
    ) {
        Ok(sensor) => sensor,
        Err(error) => {
            if preview.is_none() {
                return Err(error.to_string());
            }
            return Ok((
                metadata,
                serde_json::json!({"decoder": "rawer-raw", "sensorDecodeError": error.to_string(), "previewOnly": true}),
                preview,
            ));
        }
    };
    metadata.width = u32::try_from(sensor.width).ok();
    metadata.height = u32::try_from(sensor.height).ok();
    metadata.make = metadata.make.or_else(|| sensor.make.clone());
    metadata.model = metadata.model.or_else(|| sensor.model.clone());
    metadata.orientation = metadata.orientation.or(Some(sensor.orientation));
    metadata.white_balance_coefficients = sensor
        .camera_wb
        .or_else(|| sensor.color.as_shot_neutral.map(|v| v.map(|v| 1.0 / v)))
        .map(|v| v.map(|v| v as f32).to_vec());
    let details = serde_json::json!({
        "capture": { "make": metadata.make, "model": metadata.model },
        "decoder": if sensor.format == rawer_raw::RawFormat::Cr3 { "rawer-cr3" } else { "rawer-raw" },
        "format": sensor.format.name(),
        "rawParameters": {
            "rawWidth": sensor.width, "rawHeight": sensor.height,
            "whiteBalanceCoefficients": sensor.camera_wb,
            "blackLevels": sensor.black.values, "whiteLevels": sensor.white,
            "activeArea": [sensor.active.x, sensor.active.y, sensor.active.width, sensor.active.height],
            "cropArea": [sensor.crop.x, sensor.crop.y, sensor.crop.width, sensor.crop.height],
            "baselineExposure": sensor.baseline_exposure,
            "cameraCalibrations": sensor.color.calibrations.iter().map(|c| c.color_matrix).collect::<Vec<_>>()
        }
    });
    Ok((metadata, details, preview))
}

pub fn import_photo(root: &Path, name: &str, bytes: &[u8]) -> Result<StoredPhoto, String> {
    if bytes.is_empty() {
        return Err("图片文件为空".into());
    }
    let name = Path::new(name)
        .file_name()
        .and_then(|v| v.to_str())
        .ok_or("无效的图片名称")?;
    let extension = Path::new(name)
        .extension()
        .and_then(|v| v.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    let is_raw = RAW_EXTENSIONS.contains(&extension.as_str());
    if !is_raw
        && ![
            "avif", "bmp", "gif", "heic", "heif", "jpeg", "jpg", "png", "tif", "tiff", "webp",
        ]
        .contains(&extension.as_str())
    {
        return Err("暂不支持此图片格式".into());
    }
    let id = Uuid::new_v4().to_string();
    let directory = root.join("assets").join(&id);
    fs::create_dir_all(&directory).map_err(|e| e.to_string())?;
    let original_file = name.to_owned();
    let original_path = directory.join(&original_file);
    fs::write(&original_path, bytes).map_err(|e| e.to_string())?;
    let mut record = AssetRecord {
        id,
        name: name.to_owned(),
        byte_length: bytes.len() as u64,
        preview_file: (!is_raw).then(|| original_file.clone()),
        original_file,
        preview_kind: if is_raw { "none" } else { "original" }.into(),
        metadata: PhotoMetadata::default(),
        metadata_status: "unavailable".into(),
        is_raw,
        raw_details: None,
    };
    if is_raw {
        // A malformed/unsupported file must not discard its imported original.
        if let Ok(Ok((metadata, details, preview))) = catch_unwind(AssertUnwindSafe(|| {
            read_raw_metadata(&original_path, bytes)
        })) {
            record.metadata = metadata;
            record.raw_details = Some(details);
            record.metadata_status = "ready".into();
            if let Some(preview) = preview {
                let preview = preview.thumbnail(2400, 2400);
                if preview
                    .save_with_format(directory.join("preview.jpg"), image::ImageFormat::Jpeg)
                    .is_ok()
                {
                    record.preview_file = Some("preview.jpg".into());
                    record.preview_kind = "embedded".into();
                }
            }
        }
    } else {
        record.metadata = read_standard_metadata(bytes);
        record.metadata_status = if serde_json::to_value(&record.metadata)
            .ok()
            .and_then(|v| {
                v.as_object()
                    .map(|fields| fields.values().any(|value| !value.is_null()))
            })
            .unwrap_or(false)
        {
            "ready"
        } else {
            "unavailable"
        }
        .into();
    }
    write_json(&directory.join("metadata.json"), &record)?;
    load_photo(root, &record.id)
}

fn read_asset(root: &Path, id: &str) -> Result<(PathBuf, AssetRecord), String> {
    Uuid::parse_str(id).map_err(|_| "无效的照片标识")?;
    let directory = root.join("assets").join(id);
    let record: AssetRecord = serde_json::from_slice(
        &fs::read(directory.join("metadata.json")).map_err(|e| e.to_string())?,
    )
    .map_err(|e| e.to_string())?;
    Ok((directory, record))
}

fn local_file(directory: &Path, name: &str) -> Result<PathBuf, String> {
    if name.is_empty() || Path::new(name).file_name().and_then(|v| v.to_str()) != Some(name) {
        return Err("无效的照片存储路径".into());
    }
    Ok(directory.join(name))
}

pub fn load_photo(root: &Path, id: &str) -> Result<StoredPhoto, String> {
    let (directory, record) = read_asset(root, id)?;
    let original = local_file(&directory, &record.original_file)?;
    if !original.is_file() {
        return Err("原始图片文件不存在".into());
    }
    let preview = record
        .preview_file
        .as_deref()
        .map(|v| local_file(&directory, v))
        .transpose()?
        .filter(|v| v.is_file());
    let edit_document = photo_edits::load(&original, id)?;
    Ok(StoredPhoto {
        id: record.id,
        name: record.name,
        byte_length: record.byte_length,
        original_path: original.to_string_lossy().into_owned(),
        preview_path: preview.map(|v| v.to_string_lossy().into_owned()),
        preview_kind: record.preview_kind,
        metadata: record.metadata,
        metadata_status: record.metadata_status,
        is_raw: record.is_raw,
        edit_document,
    })
}

/// Local reopening reuses the original and its sidecar, not a fresh asset with empty edits.
pub fn reopen_photo(root: &Path, name: &str, bytes: &[u8]) -> Result<StoredPhoto, String> {
    let mut candidates = Vec::new();
    if let Ok(entries) = fs::read_dir(root.join("assets")) {
        for entry in entries.flatten() {
            let Some(id) = entry.file_name().to_str().map(str::to_owned) else {
                continue;
            };
            let Ok((directory, record)) = read_asset(root, &id) else {
                continue;
            };
            if record.name != name || record.byte_length != bytes.len() as u64 {
                continue;
            }
            let original = local_file(&directory, &record.original_file)?;
            let modified = photo_edits::modified_at(&original);
            candidates.push((modified, id, original));
        }
    }
    candidates.sort_by(|a, b| b.0.cmp(&a.0));
    for (_, id, original) in candidates {
        if fs::read(original).ok().as_deref() == Some(bytes) {
            return load_photo(root, &id);
        }
    }
    import_photo(root, name, bytes)
}

pub fn save_photo_edits(root: &Path, id: &str, document: &PhotoEditDocument) -> Result<(), String> {
    let photo = load_photo(root, id)?;
    photo_edits::save(Path::new(&photo.original_path), id, document)
}

pub fn load_workspace(root: &Path) -> Result<Option<Vec<CatalogProject>>, String> {
    let path = root.join("workspace.json");
    if !path.exists() {
        return Ok(None);
    }
    let mut catalog: Catalog = serde_json::from_slice(&fs::read(path).map_err(|e| e.to_string())?)
        .map_err(|e| e.to_string())?;
    if ![1, 2, 3].contains(&catalog.version) {
        return Err("照片库版本暂不支持".into());
    }
    for project in &mut catalog.projects {
        for photo in &mut project.photos {
            // JSON is only the project index. Edits come exclusively from XMP.
            photo.editor_state = None;
            photo.adjustments = None;
            let Some(id) = &photo.asset_id else {
                continue;
            };
            if !root.join("assets").join(id).join("metadata.json").is_file() {
                continue;
            }
            let (directory, record) = read_asset(root, id)?;
            let original = local_file(&directory, &record.original_file)?;
            if let Some(document) = photo_edits::load(&original, id)? {
                photo.editor_state = Some(document.editor_state);
                photo.adjustments = None;
            }
        }
    }
    Ok(Some(catalog.projects))
}

pub fn save_workspace(root: &Path, mut projects: Vec<CatalogProject>) -> Result<(), String> {
    for project in &mut projects {
        for photo in &mut project.photos {
            let state = photo.editor_state.take();
            photo.adjustments = None;
            let Some(id) = &photo.asset_id else {
                continue;
            };
            if !root.join("assets").join(id).join("metadata.json").is_file() {
                continue;
            }
            if let Some(state) = state {
                save_photo_edits(
                    root,
                    id,
                    &PhotoEditDocument {
                        version: 1,
                        editor_state: state,
                    },
                )?;
            }
        }
    }
    write_json(
        &root.join("workspace.json"),
        &Catalog {
            version: 3,
            projects,
        },
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    struct TestLibrary(PathBuf);
    impl TestLibrary {
        fn new() -> Self {
            Self(std::env::temp_dir().join(format!("rawer-library-test-{}", Uuid::new_v4())))
        }
    }
    impl Drop for TestLibrary {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    // An uncompressed 8×8 DNG with real TIFF/EXIF tags and a neutral camera matrix.
    // This exercises rawer-raw's decoder rather than substituting mocked metadata.
    fn dng_fixture() -> Vec<u8> {
        dng_fixture_size(8, 8)
    }

    #[test]
    fn converted_dng_coordinates_preserve_as_shot_pixels_and_original_bytes() {
        use rawer_engine::{Adjustments, OutputDepth, decode_raw, render_png};
        let library = TestLibrary::new();
        let mut bytes = dng_fixture();
        let ifd = u32::from_le_bytes(bytes[4..8].try_into().unwrap()) as usize;
        let count = u16::from_le_bytes(bytes[ifd..ifd + 2].try_into().unwrap()) as usize;
        let entry = (0..count)
            .map(|i| ifd + 2 + i * 12)
            .find(|&p| u16::from_le_bytes(bytes[p..p + 2].try_into().unwrap()) == 50728)
            .unwrap();
        let offset = u32::from_le_bytes(bytes[entry + 8..entry + 12].try_into().unwrap()) as usize;
        for (i, n) in [95047u32, 100000, 108883].into_iter().enumerate() {
            bytes[offset + i * 8..offset + i * 8 + 4].copy_from_slice(&n.to_le_bytes());
            bytes[offset + i * 8 + 4..offset + i * 8 + 8].copy_from_slice(&100000u32.to_le_bytes());
        }
        let photo = import_photo(&library.0, "coordinates.DNG", &bytes).unwrap();
        let decoded = decode_raw(Path::new(&photo.original_path)).unwrap();
        let wb = decoded.image.white_balance.as_ref().unwrap();
        let coordinates = wb.as_shot.unwrap();
        assert!((coordinates.temperature - 6504.0).abs() < 5.0);
        assert!((coordinates.tint - 9.77).abs() < 0.1);
        let restored = Adjustments {
            temperature_kelvin: Some(coordinates.temperature as f32),
            tint_absolute: Some(coordinates.tint as f32),
            ..Default::default()
        };
        for depth in [OutputDepth::Eight, OutputDepth::Sixteen] {
            assert_eq!(
                render_png(&decoded.image, &Adjustments::default(), depth).unwrap(),
                render_png(&decoded.image, &restored, depth).unwrap()
            );
        }
        let edited = Adjustments {
            temperature_kelvin: Some(5000.0),
            ..restored
        };
        assert_ne!(
            render_png(&decoded.image, &Adjustments::default(), OutputDepth::Eight).unwrap(),
            render_png(&decoded.image, &edited, OutputDepth::Eight).unwrap()
        );
        assert_eq!(fs::read(&photo.original_path).unwrap(), bytes);
    }

    fn dng_fixture_size(width: u32, height: u32) -> Vec<u8> {
        fn shorts(values: &[u16]) -> Vec<u8> {
            values.iter().flat_map(|v| v.to_le_bytes()).collect()
        }
        fn longs(values: &[u32]) -> Vec<u8> {
            values.iter().flat_map(|v| v.to_le_bytes()).collect()
        }
        fn rationals(values: &[(u32, u32)]) -> Vec<u8> {
            values
                .iter()
                .flat_map(|(n, d)| [n.to_le_bytes(), d.to_le_bytes()].concat())
                .collect()
        }
        let mut tags: Vec<(u16, u16, u32, Vec<u8>)> = vec![
            (256, 4, 1, longs(&[width])),
            (257, 4, 1, longs(&[height])),
            (258, 3, 1, shorts(&[16])),
            (259, 3, 1, shorts(&[1])),
            (262, 3, 1, shorts(&[32803])),
            (271, 2, 6, b"Rawer\0".to_vec()),
            (272, 2, 9, b"Test DNG\0".to_vec()),
            (273, 4, 1, longs(&[0])),
            (277, 3, 1, shorts(&[1])),
            (278, 4, 1, longs(&[height])),
            (279, 4, 1, longs(&[width * height * 2])),
            (284, 3, 1, shorts(&[1])),
            (33421, 3, 2, shorts(&[2, 2])),
            (33422, 1, 4, vec![0, 1, 1, 2]),
            (33434, 5, 1, rationals(&[(1, 250)])),
            (33437, 5, 1, rationals(&[(28, 10)])),
            (34855, 3, 1, shorts(&[400])),
            (37386, 5, 1, rationals(&[(35, 1)])),
            (50706, 1, 4, vec![1, 4, 0, 0]),
            (50707, 1, 4, vec![1, 1, 0, 0]),
            (50708, 2, 15, b"Rawer Test DNG\0".to_vec()),
            (50710, 1, 3, vec![0, 1, 2]),
            (50711, 3, 1, shorts(&[1])),
            (50714, 5, 1, rationals(&[(0, 1)])),
            (50717, 4, 1, longs(&[65535])),
            (
                50721,
                10,
                9,
                rationals(&[
                    (1, 1),
                    (0, 1),
                    (0, 1),
                    (0, 1),
                    (1, 1),
                    (0, 1),
                    (0, 1),
                    (0, 1),
                    (1, 1),
                ]),
            ),
            (50728, 5, 3, rationals(&[(1, 2), (1, 1), (2, 3)])),
            (50778, 3, 1, shorts(&[21])),
        ];
        tags.sort_by_key(|tag| tag.0);
        let count = tags.len();
        let mut bytes = vec![0; 8 + 2 + 12 * count + 4];
        bytes[0..8].copy_from_slice(&[73, 73, 42, 0, 8, 0, 0, 0]);
        bytes[8..10].copy_from_slice(&(count as u16).to_le_bytes());
        let mut strip_entry = 0;
        for (index, (tag, kind, length, data)) in tags.iter().enumerate() {
            let entry = 10 + index * 12;
            bytes[entry..entry + 2].copy_from_slice(&tag.to_le_bytes());
            bytes[entry + 2..entry + 4].copy_from_slice(&kind.to_le_bytes());
            bytes[entry + 4..entry + 8].copy_from_slice(&length.to_le_bytes());
            if *tag == 273 {
                strip_entry = entry + 8;
            }
            if data.len() <= 4 {
                bytes[entry + 8..entry + 8 + data.len()].copy_from_slice(data);
            } else {
                let offset = bytes.len() as u32;
                bytes[entry + 8..entry + 12].copy_from_slice(&offset.to_le_bytes());
                bytes.extend(data);
                if !bytes.len().is_multiple_of(2) {
                    bytes.push(0);
                }
            }
        }
        let offset = bytes.len() as u32;
        bytes[strip_entry..strip_entry + 4].copy_from_slice(&offset.to_le_bytes());
        for index in 0..width * height {
            bytes.extend(((index % 64) as u16 * 512).to_le_bytes());
        }
        bytes
    }

    #[test]
    fn rawer_raw_metadata_and_original_survive_reopening_the_library() {
        let library = TestLibrary::new();
        let bytes = dng_fixture();
        let photo = import_photo(&library.0, "测试照片.DNG", &bytes).unwrap();
        assert_eq!(photo.metadata_status, "ready");
        assert_eq!(photo.metadata.iso, Some(400.0));
        assert_eq!(photo.metadata.aperture, Some(2.8));
        assert_eq!(photo.metadata.exposure_time, Some(1.0 / 250.0));
        assert_eq!(photo.metadata.focal_length, Some(35.0));
        assert_eq!(photo.metadata.width, Some(8));
        assert_eq!(photo.metadata.height, Some(8));
        assert_eq!(photo.metadata.bit_depth, Some(16));
        assert_eq!(
            photo.metadata.white_balance_coefficients,
            Some(vec![2.0, 1.0, 1.5])
        );
        assert!(photo.is_raw);
        assert_eq!(fs::read(&photo.original_path).unwrap(), bytes);
        let reopened = load_photo(&library.0, &photo.id).unwrap();
        assert_eq!(reopened.metadata.iso, Some(400.0));
        assert_eq!(reopened.original_path, photo.original_path);
        let record: serde_json::Value = serde_json::from_slice(
            &fs::read(
                library
                    .0
                    .join("assets")
                    .join(&photo.id)
                    .join("metadata.json"),
            )
            .unwrap(),
        )
        .unwrap();
        assert_eq!(record["rawDetails"]["capture"]["make"], "Rawer");
        assert!(record["rawDetails"]["rawParameters"].is_object());
    }

    #[test]
    #[ignore = "full-resolution bundled RAW smoke test; run explicitly when changing demo assets"]
    fn bundled_raw_demos_import_develop_adjust_and_export() {
        use rawer_engine::{Adjustments, OutputDepth, render_png};
        let samples = Path::new(env!("CARGO_MANIFEST_DIR")).join("../src/assets/demo");
        let manifest: Vec<serde_json::Value> =
            serde_json::from_slice(&fs::read(samples.join("sources.json")).unwrap()).unwrap();
        assert_eq!(manifest.len(), 5);
        for sample in manifest {
            let name = sample["file"].as_str().unwrap();
            let library = TestLibrary::new();
            let bytes = fs::read(samples.join(name)).unwrap();
            let photo = import_photo(&library.0, name, &bytes).unwrap();
            assert!(photo.is_raw, "{name}");
            assert_eq!(photo.metadata_status, "ready", "{name}");
            assert!(photo.preview_path.is_some(), "{name}: embedded thumbnail");
            let mut service = crate::raw_render::RawRenderService::default();
            let (preview, _info) = service.prepare(&library.0, &photo.id).unwrap();
            #[cfg(not(feature = "apple-raw-reference"))]
            assert_eq!(
                serde_json::to_value(_info).unwrap()["systemRendered"],
                false,
                "{name}: normal app builds must use the cross-platform engine"
            );
            let sensor = rawer_engine::decode_sensor_data(&bytes, &Default::default()).unwrap();
            let (width, height) = if sensor.orientation >= 5 {
                (sensor.crop.height, sensor.crop.width)
            } else {
                (sensor.crop.width, sensor.crop.height)
            };
            {
                assert_eq!(
                    (preview.width as u64, preview.height as u64),
                    (width as u64, height as u64),
                    "{name}: original-resolution editing"
                );
            }
            let dimensions = (preview.width, preview.height);
            drop(preview);
            let mut render = |settings: &Adjustments| {
                let preview = service
                    .working_image(&library.0, &photo.id, settings)
                    .unwrap();
                image::load_from_memory(
                    &render_png(&preview, settings, OutputDepth::Eight).unwrap(),
                )
                .unwrap()
                .to_rgb8()
            };
            let baseline = render(&Adjustments::default());
            for settings in [
                Adjustments {
                    highlights: -80.0,
                    ..Default::default()
                },
                Adjustments {
                    shadows: 80.0,
                    ..Default::default()
                },
                Adjustments {
                    whites: -80.0,
                    ..Default::default()
                },
                Adjustments {
                    blacks: 80.0,
                    ..Default::default()
                },
            ] {
                assert_ne!(
                    baseline.as_raw(),
                    render(&settings).as_raw(),
                    "{name}: {settings:?}"
                );
            }
            let exported = crate::raw_render::export_to(
                &library.0,
                &photo.id,
                &Adjustments {
                    exposure: 0.5,
                    highlights: -50.0,
                    ..Default::default()
                },
                &library.0.join("exports"),
            )
            .unwrap();
            let full = image::open(exported).unwrap();
            assert_eq!(full.color(), image::ColorType::Rgb16, "{name}");
            assert_eq!((full.width(), full.height()), dimensions, "{name}");
            assert_eq!(fs::read(photo.original_path).unwrap(), bytes, "{name}");
            eprintln!(
                "{name}: {:?}, {}×{} → {}×{} preview; tonal controls and 16-bit export OK",
                photo.metadata.model,
                full.width(),
                full.height(),
                dimensions.0,
                dimensions.1
            );
        }
    }

    #[test]
    fn sensor_development_preview_cache_and_full_depth_export_share_one_engine() {
        use rawer_engine::{Adjustments, OutputDepth, render_png};
        let library = TestLibrary::new();
        let bytes = dng_fixture_size(1608, 8);
        let photo = import_photo(&library.0, "sensor.DNG", &bytes).unwrap();
        let mut service = crate::raw_render::RawRenderService::default();
        let (preview, info) = service.prepare(&library.0, &photo.id).unwrap();
        let info = serde_json::to_value(info).unwrap();
        let (cached, _) = service.prepare(&library.0, &photo.id).unwrap();
        assert!(std::sync::Arc::ptr_eq(&preview, &cached));
        assert_eq!((preview.width, preview.height), (1608, 8));
        assert_eq!(info["width"], 1608);
        assert_eq!(info["height"], 8);
        assert_eq!(info["previewWidth"], 1608);
        assert_eq!(info["previewHeight"], 8);
        assert_eq!(info["systemRendered"], false);
        assert_eq!(info["rawParameters"]["decoder"], "rawer-raw");
        assert_eq!(info["rawParameters"]["rawWidth"], 1608);
        assert!(info.get("cameraLook").is_none());
        for removed in [
            "asShotTemperatureKelvin",
            "asShotTint",
            "samples",
            "legacyTemperatures",
            "legacyTints",
        ] {
            assert!(info["whiteBalance"].get(removed).is_none());
        }
        // Preparing GPU editing must not encode or write a full-size PNG first.
        assert!(info.get("baselinePath").is_none());
        assert!(
            !library
                .0
                .join("assets")
                .join(&photo.id)
                .join("rawer-v1-baseline.png")
                .exists()
        );
        let neutral = render_png(&preview, &Adjustments::default(), OutputDepth::Sixteen).unwrap();
        assert_eq!(
            image::load_from_memory(&neutral).unwrap().color(),
            image::ColorType::Rgb16
        );
        let settings = Adjustments {
            exposure: 0.7,
            temperature: 20.0,
            shadows: 30.0,
            ..Default::default()
        };
        // Preview and export apply the same user edits to the immutable base development.
        let small = render_png(&preview, &settings, OutputDepth::Eight).unwrap();
        let full = crate::raw_render::export_to(
            &library.0,
            &photo.id,
            &settings,
            &library.0.join("exports"),
        )
        .unwrap();
        let small = image::load_from_memory(&small).unwrap().to_rgb8();
        let full = image::open(full).unwrap().to_rgb16();
        assert_eq!(small.dimensions(), full.dimensions());
        for (a, b) in small.as_raw().iter().zip(full.as_raw()) {
            assert!((*a as f32 / 255.0 - *b as f32 / 65535.0).abs() <= 1.0 / 255.0);
        }
        assert_eq!(fs::read(&photo.original_path).unwrap(), bytes);
        // Repeated edits must always read the immutable sensor development;
        // returning to default must reproduce the same full-resolution pixels.
        for exposure in [-2.0, 2.0, -1.0, 1.0] {
            render_png(
                &preview,
                &Adjustments {
                    exposure,
                    ..Default::default()
                },
                OutputDepth::Sixteen,
            )
            .unwrap();
        }
        assert_eq!(
            neutral,
            render_png(&preview, &Adjustments::default(), OutputDepth::Sixteen).unwrap()
        );
    }

    #[test]
    fn switching_recent_raws_reuses_original_pixels_without_reopening_files() {
        let library = TestLibrary::new();
        let first = import_photo(&library.0, "first.DNG", &dng_fixture()).unwrap();
        let second = import_photo(&library.0, "second.DNG", &dng_fixture()).unwrap();
        let mut service = crate::raw_render::RawRenderService::default();
        let (original, _) = service.prepare(&library.0, &first.id).unwrap();
        service.prepare(&library.0, &second.id).unwrap();
        fs::remove_file(first.original_path).unwrap();
        let (reused, _) = service.prepare(&library.0, &first.id).unwrap();
        assert!(std::sync::Arc::ptr_eq(&original, &reused));
        assert_eq!(original.pixels, reused.pixels);
    }

    #[test]
    fn raw_engine_rejects_corruption_and_unknown_versions_without_fake_previews() {
        let library = TestLibrary::new();
        let photo = import_photo(&library.0, "broken.CR3", b"not a RAW").unwrap();
        assert!(
            crate::raw_render::RawRenderService::default()
                .prepare(&library.0, &photo.id)
                .is_err()
        );
        let output = library.0.join("exports");
        let invalid = rawer_engine::Adjustments {
            engine_version: 9,
            ..Default::default()
        };
        assert!(crate::raw_render::export_to(&library.0, &photo.id, &invalid, &output).is_err());
        assert!(!output.exists());
        assert_eq!(fs::read(photo.original_path).unwrap(), b"not a RAW");
    }

    #[test]
    fn ordinary_images_keep_their_original_and_do_not_invent_shooting_settings() {
        let library = TestLibrary::new();
        let mut bytes = Cursor::new(Vec::new());
        image::DynamicImage::new_rgb8(12, 9)
            .write_to(&mut bytes, image::ImageFormat::Png)
            .unwrap();
        let photo = import_photo(&library.0, "没有EXIF.png", bytes.get_ref()).unwrap();
        assert_eq!(photo.metadata.width, Some(12));
        assert_eq!(photo.metadata.height, Some(9));
        assert_eq!(photo.metadata.iso, None);
        assert_eq!(photo.metadata.aperture, None);
        assert_eq!(
            photo.preview_path.as_deref(),
            Some(photo.original_path.as_str())
        );
        assert!(!photo.is_raw);
    }

    #[test]
    fn ordinary_exif_tags_are_read_from_the_exif_sub_ifd() {
        let mut bytes = vec![0_u8; 122];
        fn short(bytes: &mut [u8], offset: usize, value: u16) {
            bytes[offset..offset + 2].copy_from_slice(&value.to_le_bytes());
        }
        fn long(bytes: &mut [u8], offset: usize, value: u32) {
            bytes[offset..offset + 4].copy_from_slice(&value.to_le_bytes());
        }
        fn entry(bytes: &mut [u8], offset: usize, tag: u16, kind: u16, value: u32) {
            short(bytes, offset, tag);
            short(bytes, offset + 2, kind);
            long(bytes, offset + 4, 1);
            long(bytes, offset + 8, value);
        }
        short(&mut bytes, 0, 0x4949);
        short(&mut bytes, 2, 42);
        long(&mut bytes, 4, 8);
        short(&mut bytes, 8, 1);
        entry(&mut bytes, 10, 0x8769, 4, 26);
        short(&mut bytes, 26, 4);
        entry(&mut bytes, 28, 0x829a, 5, 80);
        entry(&mut bytes, 40, 0x829d, 5, 88);
        entry(&mut bytes, 52, 0x8827, 3, 640);
        entry(&mut bytes, 64, 0x920a, 5, 96);
        long(&mut bytes, 80, 1);
        long(&mut bytes, 84, 125);
        long(&mut bytes, 88, 56);
        long(&mut bytes, 92, 10);
        long(&mut bytes, 96, 50);
        long(&mut bytes, 100, 1);
        let metadata = read_standard_metadata(&bytes);
        assert_eq!(metadata.iso, Some(640.0));
        assert_eq!(metadata.aperture, Some(5.6));
        assert_eq!(metadata.exposure_time, Some(1.0 / 125.0));
        assert_eq!(metadata.focal_length, Some(50.0));
    }

    #[test]
    fn unsupported_raw_files_are_kept_without_crashing_or_fake_metadata() {
        let library = TestLibrary::new();
        let photo = import_photo(&library.0, "损坏的照片.CR3", &[0; 512]).unwrap();
        assert_eq!(photo.metadata_status, "unavailable");
        assert_eq!(photo.metadata.iso, None);
        assert!(photo.preview_path.is_none());
        assert!(Path::new(&photo.original_path).is_file());
        assert!(load_photo(&library.0, "../outside").is_err());
        assert!(import_photo(&library.0, "empty.jpg", &[]).is_err());
    }

    #[test]
    fn json_index_does_not_restore_or_migrate_photo_edits() {
        let library = TestLibrary::new();
        let photo = import_photo(&library.0, "old.DNG", &dng_fixture()).unwrap();
        let document = component_document(&photo.id, 0.7);
        let mut projects = project_for(&photo, &document);
        projects[0].photos[0].adjustments = Some(serde_json::json!({"exposure":-2}));
        write_json(
            &library.0.join("workspace.json"),
            &Catalog {
                version: 2,
                projects,
            },
        )
        .unwrap();
        let loaded = load_workspace(&library.0).unwrap().unwrap();
        assert!(loaded[0].photos[0].editor_state.is_none());
        assert!(loaded[0].photos[0].adjustments.is_none());
        assert!(!photo_edits::sidecar_path(Path::new(&photo.original_path)).exists());
        save_workspace(&library.0, loaded).unwrap();
        let index: serde_json::Value =
            serde_json::from_slice(&fs::read(library.0.join("workspace.json")).unwrap()).unwrap();
        assert!(
            index["projects"][0]["photos"][0]
                .get("editorState")
                .is_none()
        );
        assert!(
            index["projects"][0]["photos"][0]
                .get("adjustments")
                .is_none()
        );
    }

    #[test]
    fn catalog_links_assets_and_editing_values_without_mutating_capture_data() {
        let library = TestLibrary::new();
        assert!(load_workspace(&library.0).unwrap().is_none());
        let photo = import_photo(&library.0, "photo.dng", &dng_fixture()).unwrap();
        save_workspace(
            &library.0,
            vec![CatalogProject {
                id: "project-1".into(),
                name: "照片项目".into(),
                created_at: "2026-11-04".into(),
                updated_at: "2026-11-04".into(),
                photos: vec![CatalogPhoto {
                    id: photo.id.clone(),
                    name: photo.name.clone(),
                    asset_id: Some(photo.id.clone()),
                    editor_state: Some(component_document(&photo.id, 0.5).editor_state),
                    adjustments: None,
                }],
            }],
        )
        .unwrap();
        let projects = load_workspace(&library.0).unwrap().unwrap();
        assert_eq!(
            projects[0].photos[0].asset_id.as_deref(),
            Some(photo.id.as_str())
        );
        assert_eq!(
            projects[0].photos[0].editor_state.as_ref().unwrap()["values"]["light"]["exposure"],
            0.5
        );
        assert_eq!(
            load_photo(&library.0, &photo.id)
                .unwrap()
                .metadata
                .exposure_time,
            Some(1.0 / 250.0)
        );
        save_workspace(&library.0, vec![]).unwrap();
        assert!(load_workspace(&library.0).unwrap().unwrap().is_empty());
    }

    fn component_document(asset: &str, exposure: f64) -> PhotoEditDocument {
        let groups: serde_json::Map<String, serde_json::Value> = [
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
        ]
        .into_iter()
        .map(|key| (key.into(), serde_json::json!({})))
        .collect();
        let mut state = serde_json::json!({
            "schemaVersion": 2, "source": {"assetKey": asset, "initialized": true},
            "defaults": groups, "values": groups,
        });
        state["defaults"]["light"] = serde_json::json!({"exposure": 0});
        state["values"]["light"] = serde_json::json!({"exposure": exposure});
        state["values"]["color"] =
            serde_json::json!({"whiteBalance": "custom", "temperature": 4800, "tint": 12});
        state["values"]["calibration"] = serde_json::json!({"enabled": false, "blueHue": -70});
        PhotoEditDocument {
            version: 1,
            editor_state: state,
        }
    }

    fn project_for(photo: &StoredPhoto, document: &PhotoEditDocument) -> Vec<CatalogProject> {
        vec![CatalogProject {
            id: "project".into(),
            name: "test".into(),
            created_at: "now".into(),
            updated_at: "now".into(),
            photos: vec![CatalogPhoto {
                id: photo.id.clone(),
                name: photo.name.clone(),
                asset_id: Some(photo.id.clone()),
                adjustments: None,
                editor_state: Some(document.editor_state.clone()),
            }],
        }]
    }

    #[test]
    fn component_sidecar_owns_latest_edits_and_the_catalog_only_links_the_original() {
        let library = TestLibrary::new();
        let original = dng_fixture();
        let photo = import_photo(&library.0, "照片.DNG", &original).unwrap();
        let document = component_document(&photo.id, 0.7);
        save_workspace(&library.0, project_for(&photo, &document)).unwrap();
        let path = photo_edits::sidecar_path(Path::new(&photo.original_path));
        assert_eq!(path.file_name().unwrap().to_str().unwrap(), "照片.xmp");
        let stored = serde_json::to_value(
            photo_edits::load(Path::new(&photo.original_path), &photo.id)
                .unwrap()
                .unwrap(),
        )
        .unwrap();
        assert_eq!(
            stored["editorState"]["values"].as_object().unwrap().len(),
            10
        );
        assert!(stored.get("adjustments").is_none());
        let catalog: serde_json::Value =
            serde_json::from_slice(&fs::read(library.0.join("workspace.json")).unwrap()).unwrap();
        assert_eq!(catalog["version"], 3);
        assert!(
            catalog["projects"][0]["photos"][0]
                .get("editorState")
                .is_none()
        );
        assert!(
            catalog["projects"][0]["photos"][0]
                .get("adjustments")
                .is_none()
        );
        let latest = component_document(&photo.id, -0.4);
        save_photo_edits(&library.0, &photo.id, &latest).unwrap();
        assert_eq!(
            load_workspace(&library.0).unwrap().unwrap()[0].photos[0]
                .editor_state
                .as_ref(),
            Some(&latest.editor_state)
        );
        let reopened = reopen_photo(&library.0, &photo.name, &original).unwrap();
        assert_eq!(reopened.id, photo.id);
        assert_eq!(reopened.edit_document, Some(latest));
        assert_eq!(fs::read(&photo.original_path).unwrap(), original);
        let before = fs::read(
            library
                .0
                .join("assets")
                .join(&photo.id)
                .join("metadata.json"),
        )
        .unwrap();
        save_photo_edits(&library.0, &photo.id, &document).unwrap();
        assert_eq!(
            fs::read(
                library
                    .0
                    .join("assets")
                    .join(&photo.id)
                    .join("metadata.json")
            )
            .unwrap(),
            before
        );
    }

    #[test]
    fn json_index_never_overrides_existing_xmp_edits() {
        let library = TestLibrary::new();
        let photo = import_photo(&library.0, "photo.DNG", &dng_fixture()).unwrap();
        let current = component_document(&photo.id, 0.7);
        save_photo_edits(&library.0, &photo.id, &current).unwrap();
        let stale = component_document(&photo.id, -2.0);
        write_json(
            &library.0.join("workspace.json"),
            &Catalog {
                version: 2,
                projects: project_for(&photo, &stale),
            },
        )
        .unwrap();
        let loaded = load_workspace(&library.0).unwrap().unwrap();
        assert_eq!(
            loaded[0].photos[0].editor_state.as_ref(),
            Some(&current.editor_state)
        );
        assert!(loaded[0].photos[0].adjustments.is_none());
        assert_eq!(
            load_photo(&library.0, &photo.id).unwrap().edit_document,
            Some(current)
        );
    }

    #[test]
    fn invalid_sidecars_are_reported_without_overwriting_them_or_the_original() {
        let library = TestLibrary::new();
        let original = dng_fixture();
        let photo = import_photo(&library.0, "bad.DNG", &original).unwrap();
        let document = component_document(&photo.id, 0.7);
        save_workspace(&library.0, project_for(&photo, &document)).unwrap();
        let path = photo_edits::sidecar_path(Path::new(&photo.original_path));
        for bytes in [
            b"{broken".as_slice(),
            br#"<x:xmpmeta xmlns:x="adobe:ns:meta/"><broken></x:xmpmeta>"#.as_slice(),
        ] {
            fs::write(&path, bytes).unwrap();
            assert!(load_workspace(&library.0).is_err());
            assert!(save_workspace(&library.0, project_for(&photo, &document)).is_err());
            assert_eq!(fs::read(&path).unwrap(), bytes);
            assert_eq!(fs::read(&photo.original_path).unwrap(), original);
        }
        let mut missing = document.clone();
        missing.editor_state["values"]
            .as_object_mut()
            .unwrap()
            .remove("color");
        assert!(missing.validate(&photo.id).is_err());
        assert!(document.validate("another-photo").is_err());
    }

    #[test]
    fn local_reopening_does_not_reuse_an_unrelated_image_with_the_same_name() {
        let library = TestLibrary::new();
        let bytes = dng_fixture();
        let first = reopen_photo(&library.0, "same.DNG", &bytes).unwrap();
        let mut changed = bytes.clone();
        *changed.last_mut().unwrap() ^= 1;
        let second = reopen_photo(&library.0, "same.DNG", &changed).unwrap();
        assert_ne!(first.id, second.id);
        assert!(second.edit_document.is_none());
        assert_eq!(
            reopen_photo(&library.0, "same.DNG", &bytes).unwrap().id,
            first.id
        );
    }
}
