use std::{
    collections::{HashMap, HashSet},
    fs,
    io::{BufReader, Cursor},
    panic::{AssertUnwindSafe, catch_unwind},
    path::{Path, PathBuf},
    sync::{LazyLock, Mutex},
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use crate::{
    atomic_file::write_json,
    photo_edits::{self, PhotoEditDocument},
};
use exif::{In, Reader, Tag, Value};
use quick_xml::{Reader as XmlReader, events::Event};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

const PROJECTS_DIRECTORY: &str = "projects";
const LOCAL_PROJECT_DIRECTORY: &str = ".local";
const META_DIRECTORY: &str = ".rawer";
const MANIFEST_FILE: &str = "project.json";
const PREVIEWS_DIRECTORY: &str = "previews";
const METADATA_DIRECTORY: &str = "metadata";
const ASSET_CACHE_VERSION: u32 = 4;
const DEFAULT_PROJECT_NAME: &str = "默认项目";

#[derive(Clone, Debug, Eq, Hash, PartialEq)]
pub(crate) struct LibraryRoot {
    projects: PathBuf,
    data: PathBuf,
    discover_folders: bool,
}

impl LibraryRoot {
    pub(crate) fn new(data: PathBuf) -> Self {
        Self {
            projects: data.join(PROJECTS_DIRECTORY),
            data,
            discover_folders: true,
        }
    }

    pub(crate) fn at_projects_directory(projects: PathBuf) -> Self {
        Self {
            data: projects.join(".rawer-library"),
            projects,
            discover_folders: false,
        }
    }

    pub(crate) fn projects_directory(&self) -> &Path {
        &self.projects
    }

    pub(crate) fn asset_directory(&self) -> &Path {
        if self.discover_folders {
            &self.data
        } else {
            &self.projects
        }
    }
}

const RAW_EXTENSIONS: &[&str] = &[
    "3fr", "ari", "arq", "arw", "cr2", "cr3", "crw", "dcs", "dcr", "dng", "erf", "fff", "iiq",
    "kdc", "mef", "mos", "mrw", "nef", "nrw", "orf", "pef", "raf", "raw", "rw2", "rwl", "sr2",
    "srf", "srw", "x3f",
];

const IMAGE_EXTENSIONS: &[&str] = &[
    "avif", "bmp", "gif", "heic", "heif", "jpeg", "jpg", "png", "tif", "tiff", "webp",
];

#[derive(Clone, Debug, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CreatorContactInfo {
    pub city: Option<String>,
    pub country: Option<String>,
    pub address: Option<String>,
    pub postal_code: Option<String>,
    pub phone: Option<String>,
    pub email: Option<String>,
    pub website: Option<String>,
}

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
    pub artist: Option<String>,
    pub copyright: Option<String>,
    pub description: Option<String>,
    pub credit: Option<String>,
    pub creator_contact_info: Option<CreatorContactInfo>,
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

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct ProjectManifest {
    version: u32,
    id: String,
    created_at: String,
    #[serde(default)]
    photos: Vec<PhotoRecord>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct PhotoRecord {
    id: String,
    file: String,
    added_at: String,
}

#[derive(Clone, Debug)]
struct CachedPhoto {
    directory: PathBuf,
    record: PhotoRecord,
}

// Folder contents stay authoritative, but photo lookups should not rescan every
// project for each render, thumbnail, or edit save. The index is rebuilt only
// after a structural operation or an explicit workspace refresh.
static PHOTO_INDEX: LazyLock<Mutex<HashMap<LibraryRoot, HashMap<String, CachedPhoto>>>> =
    LazyLock::new(|| Mutex::new(HashMap::new()));
static PROJECT_INDEX: LazyLock<Mutex<HashMap<LibraryRoot, HashMap<String, PathBuf>>>> =
    LazyLock::new(|| Mutex::new(HashMap::new()));

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct AssetCache {
    #[serde(default)]
    cache_version: u32,
    source_file: String,
    source_size: u64,
    source_modified: u64,
    byte_length: u64,
    preview_kind: String,
    metadata: PhotoMetadata,
    metadata_status: String,
    is_raw: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    raw_details: Option<serde_json::Value>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct LegacyCatalog {
    #[serde(default)]
    projects: Vec<LegacyCatalogProject>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct LegacyCatalogProject {
    id: String,
    name: String,
    created_at: String,
    #[serde(default)]
    photos: Vec<LegacyCatalogPhoto>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct LegacyCatalogPhoto {
    name: String,
    asset_id: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct LegacyAssetRecord {
    original_file: String,
}

fn positive(value: f64) -> Option<f64> {
    (value.is_finite() && value > 0.0).then_some(value)
}

fn nonempty(value: &str) -> Option<String> {
    let value = value.trim_matches('\0').trim();
    (!value.is_empty()).then(|| value.to_owned())
}

fn extension(name: &str) -> String {
    Path::new(name)
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or("")
        .to_ascii_lowercase()
}

fn is_raw_name(name: &str) -> bool {
    RAW_EXTENSIONS.contains(&extension(name).as_str())
}

fn is_supported_image(name: &str) -> bool {
    let extension = extension(name);
    RAW_EXTENSIONS.contains(&extension.as_str()) || IMAGE_EXTENSIONS.contains(&extension.as_str())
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
        Value::Rational(values) => values.first().map(|value| value.to_f64()),
        Value::SRational(values) => values.first().map(|value| value.to_f64()),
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
            .and_then(|value| nonempty(&String::from_utf8_lossy(value))),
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
            exif_number(&exif, Tag::ExposureBiasValue).filter(|value| value.is_finite());
        metadata.make = exif_text(&exif, Tag::Make);
        metadata.model = exif_text(&exif, Tag::Model);
        metadata.lens_model = exif_text(&exif, Tag::LensModel);
        metadata.captured_at = exif_text(&exif, Tag::DateTimeOriginal);
        metadata.orientation = exif_number(&exif, Tag::Orientation).map(|value| value as u16);
        metadata.bit_depth = exif_number(&exif, Tag::BitsPerSample).map(|value| value as usize);
        metadata.artist = exif_text(&exif, Tag::Artist);
        metadata.copyright = exif_text(&exif, Tag::Copyright);
        metadata.description = exif_text(&exif, Tag::ImageDescription);
        metadata.width = exif_number(&exif, Tag::PixelXDimension)
            .or_else(|| exif_number(&exif, Tag::ImageWidth))
            .map(|value| value as u32);
        metadata.height = exif_number(&exif, Tag::PixelYDimension)
            .or_else(|| exif_number(&exif, Tag::ImageLength))
            .map(|value| value as u32);
        if let Some(field) = exif.get_field(Tag::LensSpecification, In::PRIMARY)
            && let Value::Rational(values) = &field.value
            && values.len() >= 2
        {
            metadata.lens_range = lens_range(values[0].to_f64(), values[1].to_f64());
        }
    }
    let xmp = read_xmp_metadata(bytes);
    metadata.artist = metadata.artist.or(xmp.artist);
    metadata.copyright = metadata.copyright.or(xmp.copyright);
    metadata.description = metadata.description.or(xmp.description);
    metadata.credit = xmp.credit;
    metadata.creator_contact_info = xmp.creator_contact_info;
    if let Ok(reader) = image::ImageReader::new(Cursor::new(bytes)).with_guessed_format()
        && let Ok((width, height)) = reader.into_dimensions()
    {
        metadata.width = Some(width);
        metadata.height = Some(height);
    }
    metadata
}

fn xmp_segment(bytes: &[u8]) -> Option<&[u8]> {
    let range = |start: &[u8], end: &[u8]| {
        let offset = bytes.windows(start.len()).position(|part| part == start)?;
        let rest = &bytes[offset..];
        let length = rest.windows(end.len()).position(|part| part == end)?;
        Some(&rest[..length + end.len()])
    };
    range(b"<x:xmpmeta", b"</x:xmpmeta>").or_else(|| range(b"<rdf:RDF", b"</rdf:RDF>"))
}

fn xml_local_name(name: &str) -> String {
    name.rsplit(':').next().unwrap_or(name).to_owned()
}

fn set_xmp_value(metadata: &mut PhotoMetadata, name: &str, text: &str, parents: &[String]) {
    let text = text.trim();
    if text.is_empty() {
        return;
    }
    let within = |parent: &str| parents.iter().any(|name| name == parent);
    match name {
        "creator" => {
            metadata.artist.get_or_insert_with(|| text.to_owned());
        }
        "rights" => {
            metadata.copyright.get_or_insert_with(|| text.to_owned());
        }
        "description" => {
            metadata.description.get_or_insert_with(|| text.to_owned());
        }
        "li" if within("creator") => {
            metadata.artist.get_or_insert_with(|| text.to_owned());
        }
        "li" if within("rights") => {
            metadata.copyright.get_or_insert_with(|| text.to_owned());
        }
        "li" if within("description") => {
            metadata.description.get_or_insert_with(|| text.to_owned());
        }
        "Credit" => {
            metadata.credit.get_or_insert_with(|| text.to_owned());
        }
        _ => {}
    };
    if !name.starts_with("Ci") {
        return;
    }
    let contact = metadata
        .creator_contact_info
        .get_or_insert_with(Default::default);
    match name {
        "CiAdrCity" => {
            contact.city.get_or_insert_with(|| text.to_owned());
        }
        "CiAdrCtry" => {
            contact.country.get_or_insert_with(|| text.to_owned());
        }
        "CiAdrExtadr" => {
            contact.address.get_or_insert_with(|| text.to_owned());
        }
        "CiAdrPcode" => {
            contact.postal_code.get_or_insert_with(|| text.to_owned());
        }
        "CiTelWork" => {
            contact.phone.get_or_insert_with(|| text.to_owned());
        }
        "CiEmailWork" => {
            contact.email.get_or_insert_with(|| text.to_owned());
        }
        "CiUrlWork" => {
            contact.website.get_or_insert_with(|| text.to_owned());
        }
        _ => {}
    };
}

fn read_xmp_metadata(bytes: &[u8]) -> PhotoMetadata {
    let mut metadata = PhotoMetadata::default();
    let Some(segment) = xmp_segment(bytes).filter(|segment| segment.len() <= 16 * 1024 * 1024)
    else {
        return metadata;
    };
    let Some(xml) = std::str::from_utf8(segment).ok() else {
        return metadata;
    };
    let mut reader = XmlReader::from_str(xml);
    let mut stack: Vec<(String, String)> = Vec::new();
    let mut events = 0;
    loop {
        events += 1;
        if events > 100_000 || stack.len() > 128 {
            break;
        }
        match reader.read_event() {
            Ok(Event::Start(element)) => {
                stack.push((xml_local_name(element.name().as_ref()), String::new()));
            }
            Ok(Event::Text(value)) => {
                if let Some((_, text)) = stack.last_mut() {
                    text.push_str(&value.xml10_content());
                }
            }
            Ok(Event::CData(value)) => {
                if let Some((_, text)) = stack.last_mut() {
                    text.push_str(&value.xml10_content());
                }
            }
            Ok(Event::GeneralRef(value)) => {
                if let Some((_, text)) = stack.last_mut() {
                    let escaped = format!("&{};", value.as_ref());
                    if let Ok(decoded) = quick_xml::escape::unescape(&escaped) {
                        text.push_str(&decoded);
                    }
                }
            }
            Ok(Event::End(_)) => {
                let Some((name, text)) = stack.pop() else {
                    break;
                };
                let parents = stack
                    .iter()
                    .map(|(name, _)| name.clone())
                    .collect::<Vec<_>>();
                set_xmp_value(&mut metadata, &name, &text, &parents);
            }
            Ok(Event::Eof) | Err(_) => break,
            _ => {}
        }
    }
    if metadata
        .creator_contact_info
        .as_ref()
        .is_some_and(|contact| {
            contact.city.is_none()
                && contact.country.is_none()
                && contact.address.is_none()
                && contact.postal_code.is_none()
                && contact.phone.is_none()
                && contact.email.is_none()
                && contact.website.is_none()
        })
    {
        metadata.creator_contact_info = None;
    }
    metadata
}

fn lens_range(min: f64, max: f64) -> Option<[f64; 2]> {
    (positive(min).is_some() && positive(max).is_some() && min <= max).then_some([min, max])
}

fn civil_from_days(days: i64) -> (i64, u32, u32) {
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let day_of_era = z - era * 146_097;
    let year_of_era =
        (day_of_era - day_of_era / 1_460 + day_of_era / 36_524 - day_of_era / 146_096) / 365;
    let year = year_of_era + era * 400;
    let day_of_year = day_of_era - (365 * year_of_era + year_of_era / 4 - year_of_era / 100);
    let month_prime = (5 * day_of_year + 2) / 153;
    let day = day_of_year - (153 * month_prime + 2) / 5 + 1;
    let month = month_prime + if month_prime < 10 { 3 } else { -9 };
    (
        year + i64::from(month <= 2),
        u32::try_from(month).unwrap_or(1),
        u32::try_from(day).unwrap_or(1),
    )
}

fn iso8601(time: SystemTime) -> String {
    let duration = time.duration_since(UNIX_EPOCH).unwrap_or(Duration::ZERO);
    let seconds = duration.as_secs() as i64;
    let days = seconds.div_euclid(86_400);
    let day_seconds = seconds.rem_euclid(86_400);
    let (year, month, day) = civil_from_days(days);
    format!(
        "{year:04}-{month:02}-{day:02}T{:02}:{:02}:{:02}Z",
        day_seconds / 3_600,
        (day_seconds % 3_600) / 60,
        day_seconds % 60
    )
}

fn now_iso() -> String {
    iso8601(SystemTime::now())
}

fn modified_millis(path: &Path) -> u64 {
    fs::metadata(path)
        .and_then(|metadata| metadata.modified())
        .ok()
        .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or(0)
}

fn created_iso(path: &Path) -> String {
    fs::metadata(path)
        .and_then(|metadata| metadata.created().or_else(|_| metadata.modified()))
        .map(iso8601)
        .unwrap_or_else(|_| now_iso())
}

fn local_project_root(root: &LibraryRoot) -> PathBuf {
    root.data.join(LOCAL_PROJECT_DIRECTORY)
}

fn meta_root(project: &Path) -> PathBuf {
    project.join(META_DIRECTORY)
}

fn manifest_path(project: &Path) -> PathBuf {
    meta_root(project).join(MANIFEST_FILE)
}

fn metadata_cache_path(project: &Path, id: &str) -> PathBuf {
    meta_root(project)
        .join(METADATA_DIRECTORY)
        .join(format!("{id}.json"))
}

fn preview_cache_path(project: &Path, id: &str) -> PathBuf {
    meta_root(project)
        .join(PREVIEWS_DIRECTORY)
        .join(format!("{id}.jpg"))
}

fn safe_project_name(name: &str) -> Result<String, String> {
    let name = name.trim().trim_end_matches(['.', ' ']);
    if name.is_empty() {
        return Err("项目名称不能为空".into());
    }
    if name
        .chars()
        .any(|character| character.is_control() || matches!(character, '/' | '\\' | ':' | '\0'))
    {
        return Err("项目名称不能包含 / \\ : 等路径字符".into());
    }
    if name.starts_with('.') {
        return Err("项目名称不能以 . 开头".into());
    }
    if name.chars().count() > 80 {
        return Err("项目名称不能超过 80 个字符".into());
    }
    Ok(name.to_owned())
}

fn unique_directory_name(parent: &Path, name: &str) -> String {
    if !parent.join(name).exists() {
        return name.to_owned();
    }
    for index in 2..10_000 {
        let candidate = format!("{name} {index}");
        if !parent.join(&candidate).exists() {
            return candidate;
        }
    }
    format!("{name} {}", Uuid::new_v4().simple())
}

fn unique_file_name(directory: &Path, name: &str) -> String {
    if !directory.join(name).exists() {
        return name.to_owned();
    }
    let path = Path::new(name);
    let stem = path
        .file_stem()
        .and_then(|value| value.to_str())
        .unwrap_or("photo");
    let extension = path.extension().and_then(|value| value.to_str());
    for index in 2..10_000 {
        let candidate = match extension {
            Some(extension) => format!("{stem} ({index}).{extension}"),
            None => format!("{stem} ({index})"),
        };
        if !directory.join(&candidate).exists() {
            return candidate;
        }
    }
    match extension {
        Some(extension) => format!("{stem} ({}).{extension}", Uuid::new_v4().simple()),
        None => format!("{stem} ({})", Uuid::new_v4().simple()),
    }
}

fn file_name_from(value: &str) -> Result<String, String> {
    let name = Path::new(value)
        .file_name()
        .and_then(|value| value.to_str())
        .ok_or("无效的图片名称")?;
    if name.is_empty() || name != value {
        return Err("无效的图片名称".into());
    }
    Ok(name.to_owned())
}

fn ensure_project_directory(directory: &Path) -> Result<(), String> {
    fs::create_dir_all(directory).map_err(|error| error.to_string())
}

fn write_manifest(project: &Path, manifest: &ProjectManifest) -> Result<(), String> {
    write_json(&manifest_path(project), manifest)
}

fn read_manifest(project: &Path) -> Result<ProjectManifest, String> {
    let path = manifest_path(project);
    if !path.is_file() {
        let manifest = ProjectManifest {
            version: 1,
            id: Uuid::new_v4().simple().to_string(),
            created_at: created_iso(project),
            photos: Vec::new(),
        };
        write_manifest(project, &manifest)?;
        return Ok(manifest);
    }
    let manifest: ProjectManifest =
        serde_json::from_slice(&fs::read(path).map_err(|error| error.to_string())?)
            .map_err(|error| format!("项目目录元数据损坏：{error}"))?;
    if manifest.version != 1 {
        return Err("项目目录版本暂不支持".into());
    }
    Ok(manifest)
}

fn project_dirs(root: &LibraryRoot) -> Result<Vec<(PathBuf, ProjectManifest)>, String> {
    let directory = root.projects_directory();
    ensure_project_directory(directory)?;
    let mut projects = Vec::new();
    for entry in fs::read_dir(directory).map_err(|error| error.to_string())? {
        let entry = entry.map_err(|error| error.to_string())?;
        if !entry
            .file_type()
            .map_err(|error| error.to_string())?
            .is_dir()
        {
            continue;
        }
        let name = entry.file_name();
        let Some(name) = name.to_str() else {
            continue;
        };
        if name.starts_with('.') {
            continue;
        }
        let path = entry.path();
        if !root.discover_folders && !manifest_path(&path).is_file() {
            continue;
        }
        projects.push((path.clone(), read_manifest(&path)?));
    }
    Ok(projects)
}

fn managed_dirs(root: &LibraryRoot) -> Result<Vec<(PathBuf, ProjectManifest)>, String> {
    let mut projects = project_dirs(root)?;
    let local = local_project_root(root);
    if local.is_dir() {
        projects.push((local.clone(), read_manifest(&local)?));
    }
    Ok(projects)
}

fn invalidate_workspace_index(root: &LibraryRoot) {
    if let Ok(mut index) = PHOTO_INDEX.lock() {
        index.remove(root);
    }
    if let Ok(mut index) = PROJECT_INDEX.lock() {
        index.remove(root);
    }
}

fn build_photo_index(root: &LibraryRoot) -> Result<HashMap<String, CachedPhoto>, String> {
    let mut index = HashMap::new();
    for (directory, manifest) in managed_dirs(root)? {
        for record in manifest.photos {
            index.entry(record.id.clone()).or_insert(CachedPhoto {
                directory: directory.clone(),
                record,
            });
        }
    }
    Ok(index)
}

fn ensure_photo_index(root: &LibraryRoot) -> Result<(), String> {
    let ready = PHOTO_INDEX
        .lock()
        .map_err(|_| "照片索引不可用")?
        .contains_key(root);
    if ready {
        return Ok(());
    }
    let built = build_photo_index(root)?;
    PHOTO_INDEX
        .lock()
        .map_err(|_| "照片索引不可用")?
        .insert(root.clone(), built);
    Ok(())
}

fn photo_location(root: &LibraryRoot, id: &str) -> Result<Option<CachedPhoto>, String> {
    ensure_photo_index(root)?;
    Ok(PHOTO_INDEX
        .lock()
        .map_err(|_| "照片索引不可用")?
        .get(root)
        .and_then(|index| index.get(id))
        .cloned())
}

fn cached_photos(root: &LibraryRoot) -> Result<Vec<CachedPhoto>, String> {
    ensure_photo_index(root)?;
    Ok(PHOTO_INDEX
        .lock()
        .map_err(|_| "照片索引不可用")?
        .get(root)
        .map(|index| index.values().cloned().collect())
        .unwrap_or_default())
}

fn ensure_project_index(root: &LibraryRoot) -> Result<(), String> {
    let ready = PROJECT_INDEX
        .lock()
        .map_err(|_| "项目索引不可用")?
        .contains_key(root);
    if ready {
        return Ok(());
    }
    let mut index = HashMap::new();
    for (directory, manifest) in project_dirs(root)? {
        index.insert(manifest.id, directory);
    }
    PROJECT_INDEX
        .lock()
        .map_err(|_| "项目索引不可用")?
        .insert(root.clone(), index);
    Ok(())
}

fn cache_photo_entry(root: &LibraryRoot, directory: &Path, record: &PhotoRecord) {
    if let Ok(mut index) = PHOTO_INDEX.lock()
        && let Some(photos) = index.get_mut(root)
    {
        photos.insert(
            record.id.clone(),
            CachedPhoto {
                directory: directory.to_path_buf(),
                record: record.clone(),
            },
        );
    }
}

fn remove_cached_photo(root: &LibraryRoot, id: &str) {
    if let Ok(mut index) = PHOTO_INDEX.lock()
        && let Some(photos) = index.get_mut(root)
    {
        photos.remove(id);
    }
}

fn cache_project_entry(root: &LibraryRoot, id: &str, directory: &Path) {
    if let Ok(mut index) = PROJECT_INDEX.lock()
        && let Some(projects) = index.get_mut(root)
    {
        projects.insert(id.to_owned(), directory.to_path_buf());
    }
}

fn move_cached_project(root: &LibraryRoot, id: &str, from: &Path, to: &Path) {
    cache_project_entry(root, id, to);
    if let Ok(mut index) = PHOTO_INDEX.lock()
        && let Some(photos) = index.get_mut(root)
    {
        for photo in photos.values_mut() {
            if photo.directory == from {
                photo.directory = to.to_path_buf();
            }
        }
    }
}

fn remove_cached_project(root: &LibraryRoot, id: &str, directory: &Path) {
    if let Ok(mut index) = PROJECT_INDEX.lock()
        && let Some(projects) = index.get_mut(root)
    {
        projects.remove(id);
    }
    if let Ok(mut index) = PHOTO_INDEX.lock()
        && let Some(photos) = index.get_mut(root)
    {
        photos.retain(|_, photo| photo.directory != directory);
    }
}

fn find_project_dir(root: &LibraryRoot, id: &str) -> Result<Option<PathBuf>, String> {
    ensure_project_index(root)?;
    Ok(PROJECT_INDEX
        .lock()
        .map_err(|_| "项目索引不可用")?
        .get(root)
        .and_then(|index| index.get(id))
        .cloned())
}

fn find_photo_entry(
    root: &LibraryRoot,
    id: &str,
) -> Result<Option<(PathBuf, ProjectManifest, PhotoRecord)>, String> {
    let Some(cached) = photo_location(root, id)? else {
        return Ok(None);
    };
    let manifest = read_manifest(&cached.directory)?;
    Ok(Some((cached.directory, manifest, cached.record)))
}

fn scan_image_files(directory: &Path) -> Result<Vec<String>, String> {
    let mut files = Vec::new();
    for entry in fs::read_dir(directory).map_err(|error| error.to_string())? {
        let entry = entry.map_err(|error| error.to_string())?;
        if !entry
            .file_type()
            .map_err(|error| error.to_string())?
            .is_file()
        {
            continue;
        }
        let name = entry.file_name();
        let Some(name) = name.to_str() else {
            continue;
        };
        if name.starts_with('.') || !is_supported_image(name) {
            continue;
        }
        files.push(name.to_owned());
    }
    files.sort_by_key(|name| name.to_lowercase());
    Ok(files)
}

fn sync_project(directory: &Path) -> Result<(ProjectManifest, Vec<PhotoRecord>), String> {
    let mut manifest = read_manifest(directory)?;
    let files = scan_image_files(directory)?;
    let available: HashSet<_> = files.iter().cloned().collect();
    let before = manifest.photos.len();
    manifest
        .photos
        .retain(|record| available.contains(&record.file));
    let mut changed = manifest.photos.len() != before;
    let mut known: HashSet<_> = manifest
        .photos
        .iter()
        .map(|record| record.file.clone())
        .collect();
    for file in files {
        if known.insert(file.clone()) {
            manifest.photos.push(PhotoRecord {
                id: Uuid::new_v4().simple().to_string(),
                file,
                added_at: now_iso(),
            });
            changed = true;
        }
    }
    manifest
        .photos
        .sort_by_key(|record| record.file.to_lowercase());
    let mut unique = HashSet::new();
    let before_deduplication = manifest.photos.len();
    manifest
        .photos
        .retain(|record| unique.insert(record.id.clone()));
    if manifest.photos.len() != before_deduplication {
        changed = true;
    }
    if changed {
        write_manifest(directory, &manifest)?;
    }
    let photos = manifest.photos.clone();
    Ok((manifest, photos))
}

fn project_updated_at(directory: &Path, manifest: &ProjectManifest) -> String {
    let mut latest = fs::metadata(manifest_path(directory))
        .and_then(|metadata| metadata.modified())
        .ok()
        .unwrap_or(UNIX_EPOCH);
    for record in &manifest.photos {
        let original = directory.join(&record.file);
        for path in [original.clone(), photo_edits::sidecar_path(&original)] {
            if let Ok(modified) = fs::metadata(path).and_then(|metadata| metadata.modified()) {
                latest = latest.max(modified);
            }
        }
    }
    iso8601(latest)
}

fn catalog_project(directory: &Path, manifest: &ProjectManifest) -> Result<CatalogProject, String> {
    let name = directory
        .file_name()
        .and_then(|value| value.to_str())
        .ok_or("无效的项目目录")?
        .to_owned();
    let mut photos = Vec::with_capacity(manifest.photos.len());
    for record in &manifest.photos {
        photos.push(CatalogPhoto {
            id: record.id.clone(),
            name: record.file.clone(),
            asset_id: Some(record.id.clone()),
            adjustments: None,
            // Edits are read lazily from XMP when each photo opens. Loading every
            // sidecar during the folder scan would duplicate all disk reads.
            editor_state: None,
        });
    }
    Ok(CatalogProject {
        id: manifest.id.clone(),
        name,
        created_at: manifest.created_at.clone(),
        updated_at: project_updated_at(directory, manifest),
        photos,
    })
}

fn load_project(directory: &Path) -> Result<CatalogProject, String> {
    let (manifest, _) = sync_project(directory)?;
    catalog_project(directory, &manifest)
}

fn build_cache(directory: &Path, id: &str, record: &PhotoRecord) -> Result<AssetCache, String> {
    let source = directory.join(&record.file);
    let bytes = fs::read(&source).map_err(|error| error.to_string())?;
    let is_raw = is_raw_name(&record.file);
    let metadata = read_standard_metadata(&bytes);
    let preview_kind = if is_raw {
        let path = preview_cache_path(directory, id);
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).map_err(|error| error.to_string())?;
        }
        // The gallery only displays the camera JPEG, and the browser already
        // decodes lazily off the UI thread. Copying the embedded stream avoids
        // decoding a full-resolution preview just to shrink it during startup.
        let orientation = rawer_raw::orientation(&bytes).unwrap_or(1);
        let color_space = rawer_raw::embedded_preview_color_space(&bytes);
        let browser_color = matches!(color_space, None | Some(rawer_raw::PreviewColorSpace::Srgb));
        let copied = orientation == 1
            && browser_color
            && rawer_raw::embedded_preview(&bytes)
                .and_then(|preview| fs::write(&path, preview.jpeg).ok())
                .is_some();
        if copied {
            "embedded"
        } else {
            match catch_unwind(AssertUnwindSafe(|| rawer_engine::embedded_preview(&bytes))) {
                Ok(Ok(preview)) => {
                    let preview = preview.thumbnail(2400, 2400);
                    if preview
                        .save_with_format(&path, image::ImageFormat::Jpeg)
                        .is_ok()
                    {
                        "embedded"
                    } else {
                        "none"
                    }
                }
                _ => "none",
            }
        }
    } else {
        "original"
    };
    let metadata_status = if is_raw && preview_kind != "none"
        || serde_json::to_value(&metadata)
            .ok()
            .and_then(|value| {
                value
                    .as_object()
                    .map(|fields| fields.values().any(|value| !value.is_null()))
            })
            .unwrap_or(false)
    {
        "ready"
    } else {
        "unavailable"
    };
    let cache = AssetCache {
        cache_version: ASSET_CACHE_VERSION,
        source_file: record.file.clone(),
        source_size: fs::metadata(&source)
            .map(|metadata| metadata.len())
            .unwrap_or_default(),
        source_modified: modified_millis(&source),
        byte_length: bytes.len() as u64,
        preview_kind: preview_kind.into(),
        metadata,
        metadata_status: metadata_status.into(),
        is_raw,
        raw_details: None,
    };
    write_json(&metadata_cache_path(directory, id), &cache)?;
    Ok(cache)
}

fn asset_cache(directory: &Path, id: &str, record: &PhotoRecord) -> Result<AssetCache, String> {
    let source = directory.join(&record.file);
    let cache_path = metadata_cache_path(directory, id);
    if let Ok(bytes) = fs::read(&cache_path)
        && let Ok(cache) = serde_json::from_slice::<AssetCache>(&bytes)
        && cache.cache_version == ASSET_CACHE_VERSION
        && cache.source_file == record.file
        && cache.source_size
            == fs::metadata(&source)
                .map(|metadata| metadata.len())
                .unwrap_or_default()
        && cache.source_modified == modified_millis(&source)
    {
        if cache.preview_kind != "embedded" || preview_cache_path(directory, id).is_file() {
            return Ok(cache);
        }
    }
    build_cache(directory, id, record)
}

fn stored_photo(directory: &Path, id: &str, record: &PhotoRecord) -> Result<StoredPhoto, String> {
    let original = directory.join(&record.file);
    if !original.is_file() {
        return Err("原始图片文件不存在".into());
    }
    let cache = asset_cache(directory, id, record)?;
    let preview_path = match cache.preview_kind.as_str() {
        "original" => Some(original.to_string_lossy().into_owned()),
        "embedded" => {
            let path = preview_cache_path(directory, id);
            path.is_file().then(|| path.to_string_lossy().into_owned())
        }
        _ => None,
    };
    let edit_document = photo_edits::load(&original, id)?;
    Ok(StoredPhoto {
        id: id.to_owned(),
        name: record.file.clone(),
        byte_length: cache.byte_length,
        original_path: original.to_string_lossy().into_owned(),
        preview_path,
        preview_kind: cache.preview_kind,
        metadata: cache.metadata,
        metadata_status: cache.metadata_status,
        is_raw: cache.is_raw,
        edit_document,
    })
}

fn import_into_directory(
    root: &LibraryRoot,
    directory: &Path,
    name: &str,
    bytes: &[u8],
) -> Result<StoredPhoto, String> {
    if bytes.is_empty() {
        return Err("图片文件为空".into());
    }
    let name = file_name_from(name)?;
    if !is_supported_image(&name) {
        return Err("暂不支持此图片格式".into());
    }
    ensure_project_directory(directory)?;
    let mut manifest = read_manifest(directory)?;
    let file = unique_file_name(directory, &name);
    let target = directory.join(&file);
    fs::write(&target, bytes).map_err(|error| error.to_string())?;
    let id = Uuid::new_v4().simple().to_string();
    let record = PhotoRecord {
        id: id.clone(),
        file,
        added_at: now_iso(),
    };
    manifest.photos.push(record.clone());
    if let Err(error) = write_manifest(directory, &manifest) {
        let _ = fs::remove_file(&target);
        return Err(error);
    }
    cache_photo_entry(root, directory, &record);
    stored_photo(directory, &id, &record)
}

pub fn create_project(root: &LibraryRoot, name: &str) -> Result<CatalogProject, String> {
    let projects = root.projects_directory();
    ensure_project_directory(projects)?;
    let name = safe_project_name(name)?;
    let directory = projects.join(unique_directory_name(projects, &name));
    ensure_project_directory(&directory)?;
    let manifest = ProjectManifest {
        version: 1,
        id: Uuid::new_v4().simple().to_string(),
        created_at: now_iso(),
        photos: Vec::new(),
    };
    write_manifest(&directory, &manifest)?;
    cache_project_entry(root, &manifest.id, &directory);
    load_project(&directory)
}

pub fn rename_project(root: &LibraryRoot, id: &str, name: &str) -> Result<CatalogProject, String> {
    let directory = find_project_dir(root, id)?.ok_or("项目不存在")?;
    let name = safe_project_name(name)?;
    let parent = directory.parent().ok_or("无效的项目目录")?;
    let current = directory
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or_default();
    if current == name {
        return load_project(&directory);
    }
    let target = parent.join(&name);
    if target.exists() {
        return Err("已存在同名项目".into());
    }
    fs::rename(&directory, &target).map_err(|error| format!("无法重命名项目文件夹：{error}"))?;
    move_cached_project(root, id, &directory, &target);
    load_project(&target)
}

pub fn delete_project(root: &LibraryRoot, id: &str) -> Result<(), String> {
    let directory = find_project_dir(root, id)?.ok_or("项目不存在")?;
    fs::remove_dir_all(&directory).map_err(|error| format!("无法删除项目文件夹：{error}"))?;
    remove_cached_project(root, id, &directory);
    Ok(())
}

pub fn delete_photo(root: &LibraryRoot, id: &str) -> Result<(), String> {
    let Some((directory, mut manifest, record)) = find_photo_entry(root, id)? else {
        return Err("照片不存在".into());
    };
    let original = directory.join(&record.file);
    for path in [
        original.clone(),
        photo_edits::sidecar_path(&original),
        metadata_cache_path(&directory, id),
        preview_cache_path(&directory, id),
    ] {
        match fs::remove_file(&path) {
            Ok(()) => {}
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
            Err(error) => return Err(format!("无法删除 {}：{error}", path.display())),
        }
    }
    manifest.photos.retain(|item| item.id != id);
    write_manifest(&directory, &manifest)?;
    remove_cached_photo(root, id);
    Ok(())
}

pub fn import_photo(root: &LibraryRoot, name: &str, bytes: &[u8]) -> Result<StoredPhoto, String> {
    let directory = local_project_root(root);
    import_into_directory(root, &directory, name, bytes)
}

pub fn import_project_photo(
    root: &LibraryRoot,
    project_id: &str,
    name: &str,
    bytes: &[u8],
) -> Result<StoredPhoto, String> {
    let directory = find_project_dir(root, project_id)?.ok_or("项目不存在")?;
    import_into_directory(root, &directory, name, bytes)
}

pub fn load_photo(root: &LibraryRoot, id: &str) -> Result<StoredPhoto, String> {
    let Some(cached) = photo_location(root, id)? else {
        return Err("照片不存在".into());
    };
    stored_photo(&cached.directory, id, &cached.record)
}

/// Local reopening reuses the original and its sidecar, not a fresh asset with empty edits.
pub fn reopen_photo(root: &LibraryRoot, name: &str, bytes: &[u8]) -> Result<StoredPhoto, String> {
    let mut candidates = Vec::new();
    for cached in cached_photos(root)? {
        if cached.record.file != name {
            continue;
        }
        let original = cached.directory.join(&cached.record.file);
        if fs::metadata(&original).map(|metadata| metadata.len()).ok() != Some(bytes.len() as u64) {
            continue;
        }
        let modified = photo_edits::modified_at(&original).unwrap_or(UNIX_EPOCH);
        candidates.push((modified, cached.record.id, original));
    }
    candidates.sort_by(|a, b| b.0.cmp(&a.0));
    for (_, id, original) in candidates {
        if fs::read(original).ok().as_deref() == Some(bytes) {
            return load_photo(root, &id);
        }
    }
    import_photo(root, name, bytes)
}

pub fn save_photo_edits(
    root: &LibraryRoot,
    id: &str,
    document: &PhotoEditDocument,
) -> Result<(), String> {
    let photo = load_photo(root, id)?;
    photo_edits::save(Path::new(&photo.original_path), id, document)
}

pub fn load_workspace(root: &LibraryRoot) -> Result<Option<Vec<CatalogProject>>, String> {
    if root.discover_folders {
        migrate_legacy_library(root)?;
    }
    invalidate_workspace_index(root);
    let mut directories = project_dirs(root)?;
    if directories.is_empty() {
        create_project(root, DEFAULT_PROJECT_NAME)?;
        directories = project_dirs(root)?;
    }
    let mut projects = Vec::new();
    for (directory, _) in directories {
        projects.push(load_project(&directory)?);
    }
    // Warm the lookup index once so opening/rendering individual photos never
    // needs to walk every project folder again.
    ensure_project_index(root)?;
    ensure_photo_index(root)?;
    projects.sort_by(|a, b| b.updated_at.cmp(&a.updated_at));
    Ok(Some(projects))
}

/// Keep the old IPC shape, but structure is owned by the project folder commands.
pub fn save_workspace(root: &LibraryRoot, projects: Vec<CatalogProject>) -> Result<(), String> {
    for project in projects {
        for photo in &project.photos {
            let Some(id) = &photo.asset_id else {
                continue;
            };
            let Some(state) = &photo.editor_state else {
                continue;
            };
            if let Ok(Some(cached)) = photo_location(root, id) {
                let original = cached.directory.join(&cached.record.file);
                photo_edits::save(
                    &original,
                    id,
                    &PhotoEditDocument {
                        version: 1,
                        editor_state: state.clone(),
                    },
                )?;
            }
        }
    }
    Ok(())
}

fn migrate_legacy_library(root: &LibraryRoot) -> Result<(), String> {
    let projects = root.projects_directory();
    let has_projects = projects.is_dir()
        && fs::read_dir(projects).ok().is_some_and(|entries| {
            entries.flatten().any(|entry| {
                entry.file_type().is_ok_and(|kind| kind.is_dir())
                    && !entry.file_name().to_string_lossy().starts_with('.')
            })
        });
    if has_projects {
        return Ok(());
    }
    let catalog_path = root.data.join("workspace.json");
    if !catalog_path.is_file() {
        return Ok(());
    }
    let catalog: LegacyCatalog =
        serde_json::from_slice(&fs::read(&catalog_path).map_err(|error| error.to_string())?)
            .map_err(|error| format!("旧照片库索引损坏：{error}"))?;
    ensure_project_directory(projects)?;
    for project in catalog.projects {
        if project.id.starts_with("demo-")
            && !project.photos.iter().any(|photo| photo.asset_id.is_some())
        {
            continue;
        }
        let project_directory = projects.join(unique_directory_name(
            projects,
            &safe_project_name(&project.name).unwrap_or_else(|_| "未命名项目".into()),
        ));
        ensure_project_directory(&project_directory)?;
        let mut manifest = ProjectManifest {
            version: 1,
            id: project.id,
            created_at: project.created_at,
            photos: Vec::new(),
        };
        for photo in project.photos {
            let Some(asset_id) = photo.asset_id else {
                continue;
            };
            let asset_directory = root.data.join("assets").join(&asset_id);
            let record: LegacyAssetRecord = match fs::read(asset_directory.join("metadata.json"))
                .ok()
                .and_then(|bytes| serde_json::from_slice(&bytes).ok())
            {
                Some(record) => record,
                None => continue,
            };
            let source = asset_directory.join(&record.original_file);
            if !source.is_file() {
                continue;
            }
            let file = unique_file_name(&project_directory, &photo.name);
            let target = project_directory.join(&file);
            fs::copy(&source, &target).map_err(|error| error.to_string())?;
            let sidecar = photo_edits::sidecar_path(&source);
            if sidecar.is_file() {
                fs::copy(sidecar, photo_edits::sidecar_path(&target))
                    .map_err(|error| error.to_string())?;
            }
            manifest.photos.push(PhotoRecord {
                id: asset_id,
                file,
                added_at: now_iso(),
            });
        }
        write_manifest(&project_directory, &manifest)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    struct TestLibrary(LibraryRoot);
    impl TestLibrary {
        fn new() -> Self {
            Self(LibraryRoot::new(std::env::temp_dir().join(format!(
                "rawer-library-test-{}",
                Uuid::new_v4().simple()
            ))))
        }
    }
    impl Drop for TestLibrary {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0.data);
        }
    }

    fn dng_fixture() -> Vec<u8> {
        dng_fixture_size(8, 8)
    }

    #[test]
    fn fresh_library_starts_with_one_empty_default_project() {
        let library = TestLibrary::new();
        let loaded = load_workspace(&library.0).unwrap().unwrap();
        assert_eq!(loaded.len(), 1);
        assert_eq!(loaded[0].name, DEFAULT_PROJECT_NAME);
        assert!(loaded[0].photos.is_empty());
        let folder = library.0.projects_directory().join(DEFAULT_PROJECT_NAME);
        assert!(folder.join(".rawer").join(MANIFEST_FILE).is_file());
        assert_eq!(load_workspace(&library.0).unwrap().unwrap().len(), 1);
    }

    #[test]
    fn project_folders_are_the_catalog_and_imports_copy_files_into_them() {
        let library = TestLibrary::new();
        assert_eq!(
            load_workspace(&library.0).unwrap().unwrap()[0].name,
            DEFAULT_PROJECT_NAME
        );
        let project = create_project(&library.0, "山野之间").unwrap();
        let folder = library.0.projects_directory().join(&project.name);
        assert!(folder.is_dir());
        let photo =
            import_project_photo(&library.0, &project.id, "照片.DNG", &dng_fixture()).unwrap();
        assert_eq!(
            photo.original_path,
            folder.join("照片.DNG").to_string_lossy()
        );
        assert!(folder.join("照片.DNG").is_file());
        assert!(folder.join(".rawer").join("project.json").is_file());
        let loaded = load_workspace(&library.0).unwrap().unwrap();
        assert_eq!(loaded.len(), 2);
        let loaded = loaded.iter().find(|item| item.id == project.id).unwrap();
        assert_eq!(
            loaded.photos[0].asset_id.as_deref(),
            Some(photo.id.as_str())
        );
        assert_eq!(loaded.photos[0].name, "照片.DNG");
    }

    #[test]
    fn external_images_are_discovered_and_non_images_are_ignored() {
        let library = TestLibrary::new();
        let project = create_project(&library.0, "Folder").unwrap();
        let folder = library.0.projects_directory().join(&project.name);
        fs::write(folder.join("notes.txt"), b"ignore").unwrap();
        fs::write(folder.join(".DS_Store"), b"ignore").unwrap();
        let image = image::DynamicImage::new_rgb8(2, 2);
        let mut bytes = Cursor::new(Vec::new());
        image
            .write_to(&mut bytes, image::ImageFormat::Jpeg)
            .unwrap();
        fs::write(folder.join("outside.jpg"), bytes.into_inner()).unwrap();
        let loaded = load_workspace(&library.0).unwrap().unwrap();
        let loaded = loaded.iter().find(|item| item.id == project.id).unwrap();
        assert_eq!(loaded.photos.len(), 1);
        assert_eq!(loaded.photos[0].name, "outside.jpg");
        let stored = load_photo(&library.0, loaded.photos[0].asset_id.as_ref().unwrap()).unwrap();
        assert_eq!(stored.preview_kind, "original");
        assert_eq!(
            stored.preview_path.as_deref(),
            Some(folder.join("outside.jpg").to_string_lossy().as_ref())
        );
    }

    #[test]
    fn renaming_a_project_renames_its_folder_and_preserves_photo_identity() {
        let library = TestLibrary::new();
        let project = create_project(&library.0, "Before").unwrap();
        let photo =
            import_project_photo(&library.0, &project.id, "photo.DNG", &dng_fixture()).unwrap();
        let renamed = rename_project(&library.0, &project.id, "After").unwrap();
        assert_eq!(renamed.name, "After");
        assert_eq!(renamed.id, project.id);
        assert!(!library.0.projects_directory().join("Before").exists());
        assert!(
            library
                .0
                .projects_directory()
                .join("After")
                .join("photo.DNG")
                .is_file()
        );
        assert_eq!(load_photo(&library.0, &photo.id).unwrap().id, photo.id);
    }

    #[test]
    fn deleting_project_and_photo_removes_files_and_records() {
        let library = TestLibrary::new();
        let project = create_project(&library.0, "Delete").unwrap();
        let photo =
            import_project_photo(&library.0, &project.id, "photo.DNG", &dng_fixture()).unwrap();
        delete_photo(&library.0, &photo.id).unwrap();
        assert!(!Path::new(&photo.original_path).exists());
        let loaded = load_workspace(&library.0).unwrap().unwrap();
        assert!(
            loaded
                .iter()
                .find(|item| item.id == project.id)
                .unwrap()
                .photos
                .is_empty()
        );
        delete_project(&library.0, &project.id).unwrap();
        let loaded = load_workspace(&library.0).unwrap().unwrap();
        assert_eq!(loaded.len(), 1);
        assert_eq!(loaded[0].name, DEFAULT_PROJECT_NAME);
        assert!(loaded[0].photos.is_empty());
    }

    #[test]
    fn saving_catalog_edits_does_not_resurrect_a_deleted_project_folder() {
        let library = TestLibrary::new();
        let project = create_project(&library.0, "Gone").unwrap();
        let photo =
            import_project_photo(&library.0, &project.id, "photo.DNG", &dng_fixture()).unwrap();
        let document = component_document(&photo.id, 0.4);
        delete_project(&library.0, &project.id).unwrap();
        save_workspace(
            &library.0,
            vec![CatalogProject {
                id: project.id.clone(),
                name: project.name,
                created_at: project.created_at,
                updated_at: project.updated_at,
                photos: vec![CatalogPhoto {
                    id: photo.id.clone(),
                    name: photo.name,
                    asset_id: Some(photo.id),
                    adjustments: None,
                    editor_state: Some(document.editor_state),
                }],
            }],
        )
        .unwrap();
        let loaded = load_workspace(&library.0).unwrap().unwrap();
        assert!(loaded.iter().all(|item| item.id != project.id));
        assert_eq!(loaded.len(), 1);
        assert_eq!(loaded[0].name, DEFAULT_PROJECT_NAME);
    }

    #[test]
    fn legacy_assets_are_copied_into_project_folders_on_first_scan() {
        let library = TestLibrary::new();
        let asset = library.0.data.join("assets").join("legacy-asset");
        fs::create_dir_all(&asset).unwrap();
        fs::write(asset.join("original.DNG"), dng_fixture()).unwrap();
        write_json(
            &asset.join("metadata.json"),
            &serde_json::json!({ "originalFile": "original.DNG" }),
        )
        .unwrap();
        write_json(
            &library.0.data.join("workspace.json"),
            &serde_json::json!({
                "version": 3,
                "projects": [{
                    "id": "legacy-project",
                    "name": "旧项目",
                    "createdAt": "2026-11-01T00:00:00Z",
                    "updatedAt": "2026-11-01T00:00:00Z",
                    "photos": [{
                        "id": "view",
                        "name": "旧照片.DNG",
                        "assetId": "legacy-asset"
                    }]
                }]
            }),
        )
        .unwrap();
        let projects = load_workspace(&library.0).unwrap().unwrap();
        assert_eq!(projects.len(), 1);
        assert_eq!(projects[0].name, "旧项目");
        assert_eq!(projects[0].photos[0].name, "旧照片.DNG");
        assert_eq!(
            projects[0].photos[0].asset_id.as_deref(),
            Some("legacy-asset")
        );
        assert!(
            library
                .0
                .projects_directory()
                .join("旧项目")
                .join("旧照片.DNG")
                .is_file()
        );
    }

    #[test]
    fn sidecars_roundtrip_with_a_stable_asset_id_across_project_rename() {
        let library = TestLibrary::new();
        let project = create_project(&library.0, "Edits").unwrap();
        let photo =
            import_project_photo(&library.0, &project.id, "photo.DNG", &dng_fixture()).unwrap();
        let document = component_document(&photo.id, 0.7);
        save_photo_edits(&library.0, &photo.id, &document).unwrap();
        rename_project(&library.0, &project.id, "Edits renamed").unwrap();
        let loaded = load_workspace(&library.0).unwrap().unwrap();
        let loaded = loaded.iter().find(|item| item.id == project.id).unwrap();
        assert!(loaded.photos[0].editor_state.is_none());
        assert_eq!(
            load_photo(&library.0, &photo.id).unwrap().edit_document,
            Some(document)
        );
    }

    fn dng_fixture_size(width: u32, height: u32) -> Vec<u8> {
        fn shorts(values: &[u16]) -> Vec<u8> {
            values
                .iter()
                .flat_map(|value| value.to_le_bytes())
                .collect()
        }
        fn longs(values: &[u32]) -> Vec<u8> {
            values
                .iter()
                .flat_map(|value| value.to_le_bytes())
                .collect()
        }
        fn rationals(values: &[(u32, u32)]) -> Vec<u8> {
            values
                .iter()
                .flat_map(|(numerator, denominator)| {
                    [numerator.to_le_bytes(), denominator.to_le_bytes()].concat()
                })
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
        assert_eq!(photo.metadata.white_balance_coefficients, None);
        assert!(photo.is_raw);
        assert_eq!(fs::read(&photo.original_path).unwrap(), bytes);
        let reopened = load_photo(&library.0, &photo.id).unwrap();
        assert_eq!(reopened.metadata.iso, Some(400.0));
        assert_eq!(reopened.original_path, photo.original_path);
        let cache: serde_json::Value = serde_json::from_slice(
            &fs::read(metadata_cache_path(
                &local_project_root(&library.0),
                &photo.id,
            ))
            .unwrap(),
        )
        .unwrap();
        assert_eq!(cache["cacheVersion"], ASSET_CACHE_VERSION);
        assert!(cache.get("rawDetails").is_none());
    }

    #[test]
    fn converted_dng_coordinates_preserve_as_shot_pixels_and_original_bytes() {
        use rawer_engine::{Adjustments, OutputDepth, decode_raw, render_png};
        let library = TestLibrary::new();
        let mut bytes = dng_fixture();
        let ifd = u32::from_le_bytes(bytes[4..8].try_into().unwrap()) as usize;
        let count = u16::from_le_bytes(bytes[ifd..ifd + 2].try_into().unwrap()) as usize;
        let entry = (0..count)
            .map(|index| ifd + 2 + index * 12)
            .find(|&position| {
                u16::from_le_bytes(bytes[position..position + 2].try_into().unwrap()) == 50728
            })
            .unwrap();
        let offset = u32::from_le_bytes(bytes[entry + 8..entry + 12].try_into().unwrap()) as usize;
        for (index, numerator) in [95047u32, 100000, 108883].into_iter().enumerate() {
            bytes[offset + index * 8..offset + index * 8 + 4]
                .copy_from_slice(&numerator.to_le_bytes());
            bytes[offset + index * 8 + 4..offset + index * 8 + 8]
                .copy_from_slice(&100000u32.to_le_bytes());
        }
        let photo = import_photo(&library.0, "coordinates.DNG", &bytes).unwrap();
        let decoded = decode_raw(Path::new(&photo.original_path)).unwrap();
        let white_balance = decoded.image.white_balance.as_ref().unwrap();
        let coordinates = white_balance.as_shot.unwrap();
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
        assert_eq!(fs::read(&photo.original_path).unwrap(), bytes);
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
    fn ordinary_exif_tags_are_read_from_the_exif_sub_ifd() {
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
        let mut bytes = [0; 104];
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
    fn reads_copyright_and_contact_information_from_xmp() {
        let xml = br#"<x:xmpmeta xmlns:x="adobe:ns:meta/">
          <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
            <rdf:Description rdf:about=""
              xmlns:dc="http://purl.org/dc/elements/1.1/"
              xmlns:photoshop="http://ns.adobe.com/photoshop/1.0/"
              xmlns:Iptc4xmpCore="http://iptc.org/std/Iptc4xmpCore/1.0/xmlns/">
              <dc:creator><rdf:Seq><rdf:li>Jane Doe</rdf:li></rdf:Seq></dc:creator>
              <dc:rights><rdf:Alt><rdf:li xml:lang="x-default">Copyright Jane</rdf:li></rdf:Alt></dc:rights>
              <dc:description><rdf:Alt><rdf:li xml:lang="x-default">A test photo</rdf:li></rdf:Alt></dc:description>
              <photoshop:Credit>Jane Studio</photoshop:Credit>
              <Iptc4xmpCore:CreatorContactInfo rdf:parseType="Resource">
                <Iptc4xmpCore:CiAdrCity>Shanghai</Iptc4xmpCore:CiAdrCity>
                <Iptc4xmpCore:CiAdrCtry>China</Iptc4xmpCore:CiAdrCtry>
                <Iptc4xmpCore:CiEmailWork>jane@example.com</Iptc4xmpCore:CiEmailWork>
                <Iptc4xmpCore:CiTelWork>123456</Iptc4xmpCore:CiTelWork>
                <Iptc4xmpCore:CiUrlWork>https://example.com</Iptc4xmpCore:CiUrlWork>
              </Iptc4xmpCore:CreatorContactInfo>
            </rdf:Description>
          </rdf:RDF>
        </x:xmpmeta>"#;
        let metadata = read_standard_metadata(xml);
        assert_eq!(metadata.artist.as_deref(), Some("Jane Doe"));
        assert_eq!(metadata.copyright.as_deref(), Some("Copyright Jane"));
        assert_eq!(metadata.description.as_deref(), Some("A test photo"));
        assert_eq!(metadata.credit.as_deref(), Some("Jane Studio"));
        let contact = metadata.creator_contact_info.unwrap();
        assert_eq!(contact.city.as_deref(), Some("Shanghai"));
        assert_eq!(contact.country.as_deref(), Some("China"));
        assert_eq!(contact.email.as_deref(), Some("jane@example.com"));
        assert_eq!(contact.phone.as_deref(), Some("123456"));
        assert_eq!(contact.website.as_deref(), Some("https://example.com"));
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

    #[test]
    fn invalid_sidecars_are_reported_without_overwriting_them_or_the_original() {
        let library = TestLibrary::new();
        let original = dng_fixture();
        let project = create_project(&library.0, "Bad").unwrap();
        let photo = import_project_photo(&library.0, &project.id, "bad.DNG", &original).unwrap();
        let document = component_document(&photo.id, 0.7);
        save_photo_edits(&library.0, &photo.id, &document).unwrap();
        let path = photo_edits::sidecar_path(Path::new(&photo.original_path));
        for bytes in [
            b"{broken".as_slice(),
            br#"<x:xmpmeta xmlns:x="adobe:ns:meta/"><broken></x:xmpmeta>"#.as_slice(),
        ] {
            fs::write(&path, bytes).unwrap();
            assert!(load_workspace(&library.0).is_ok());
            assert!(load_photo(&library.0, &photo.id).is_err());
            assert!(save_photo_edits(&library.0, &photo.id, &document).is_err());
            assert_eq!(fs::read(&path).unwrap(), bytes);
            assert_eq!(fs::read(&photo.original_path).unwrap(), original);
        }
    }
}
