use crate::{
    LinearImage, Result,
    color::{self, Matrix},
    image::MAX_PIXELS,
};
use rawler::{
    RawImage,
    decoders::RawDecodeParams,
    imgop::{
        develop::{Intermediate, ProcessingStep, RawDevelop},
        xyz::Illuminant,
    },
    rawimage::{RawImageData, RawPhotometricInterpretation},
    rawsource::RawSource,
};
use serde::{Deserialize, Serialize};
use std::{
    panic::{AssertUnwindSafe, catch_unwind},
    path::Path,
};

/// Values returned by rawler, before normalization, cropping or display conversion.
/// They may originate in the file or rawler's camera database; no Kelvin/tint is inferred.
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RawParameters {
    pub decoder: String,
    pub raw_width: usize,
    pub raw_height: usize,
    pub bit_depth: usize,
    pub white_balance_coefficients: Vec<Option<f32>>,
    pub black_levels: rawler::rawimage::BlackLevel,
    pub white_levels: rawler::rawimage::WhiteLevel,
    pub color_matrices: Vec<RawColorMatrix>,
    pub active_area: Option<rawler::imgop::Rect>,
    pub crop_area: Option<rawler::imgop::Rect>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RawColorMatrix {
    pub illuminant: u16,
    pub matrix: Vec<f32>,
}
impl RawParameters {
    pub fn from_raw(raw: &RawImage) -> Self {
        let mut color_matrices: Vec<_> = raw
            .color_matrix
            .iter()
            .map(|(illuminant, matrix)| RawColorMatrix {
                illuminant: u16::from(*illuminant),
                matrix: matrix.clone(),
            })
            .collect();
        color_matrices.sort_by_key(|m| m.illuminant);
        Self {
            decoder: "rawler".into(),
            raw_width: raw.width,
            raw_height: raw.height,
            bit_depth: raw.bps,
            white_balance_coefficients: raw
                .wb_coeffs
                .iter()
                .map(|v| v.is_finite().then_some(*v))
                .collect(),
            black_levels: raw.blacklevel.clone(),
            white_levels: raw.whitelevel.clone(),
            color_matrices,
            active_area: raw.active_area,
            crop_area: raw.crop_area,
        }
    }
}

pub struct DecodedRaw {
    pub image: LinearImage,
    pub camera: String,
    pub warnings: Vec<String>,
}

/// The decoder is isolated behind a panic boundary. Never substitute an embedded
/// JPEG, identity camera matrix, or guessed WB when sensor development fails.
pub fn decode_raw(path: &Path) -> Result<DecodedRaw> {
    catch_unwind(AssertUnwindSafe(|| decode(path)))
        .map_err(|_| "此 RAW 文件的解码或显影暂不支持".to_string())?
}

fn dimensions(raw: &RawImage) -> Result<()> {
    let count = raw.width.checked_mul(raw.height).ok_or("RAW 尺寸溢出")?;
    if count == 0 || count > MAX_PIXELS || ![1, 3].contains(&raw.cpp) {
        return Err("RAW 尺寸或传感器通道暂不支持（最多 8000 万像素）".into());
    }
    Ok(())
}

fn decode(path: &Path) -> Result<DecodedRaw> {
    if std::fs::metadata(path).map_err(|e| e.to_string())?.len() > 256 * 1024 * 1024 {
        return Err("RAW 文件超过 256 MiB 的处理上限".into());
    }
    let source = RawSource::new(path).map_err(|e| e.to_string())?;
    let decoder = rawler::get_decoder(&source).map_err(|e| format!("RAW 解码失败：{e}"))?;
    let params = RawDecodeParams::default();
    dimensions(
        &decoder
            .raw_image(&source, &params, true)
            .map_err(|e| e.to_string())?,
    )?;
    let mut raw = decoder
        .raw_image(&source, &params, false)
        .map_err(|e| format!("RAW 解码失败：{e}"))?;
    dimensions(&raw)?;
    if matches!(raw.data, RawImageData::Float(_)) {
        return Err("此版本暂不支持浮点传感器 RAW 文件".into());
    }
    let orientation = decoder
        .raw_metadata(&source, &params)
        .ok()
        .and_then(|m| m.exif.orientation)
        .filter(|v| (1..=8).contains(v))
        .unwrap_or(raw.orientation.to_u16());
    let camera = format!("{} {}", raw.clean_make, raw.clean_model);
    let mono = matches!(raw.photometric, RawPhotometricInterpretation::BlackIsZero);
    let mut warnings = Vec::new();
    let matrix = if mono {
        None
    } else {
        Some(camera_matrix(&raw, &mut warnings)?)
    };
    let wb = if mono {
        [1.0; 3]
    } else {
        let wb = [raw.wb_coeffs[0], raw.wb_coeffs[1], raw.wb_coeffs[2]];
        if wb.iter().any(|v| !v.is_finite() || *v <= 0.0) {
            return Err("RAW 缺少有效的拍摄白平衡，暂不能可靠显影".into());
        }
        wb.map(|v| v / wb[1])
    };
    let raw_parameters = RawParameters::from_raw(&raw);
    normalize_sensor(&mut raw)?;
    let mut steps = vec![
        ProcessingStep::Demosaic,
        ProcessingStep::FujiRotate,
        ProcessingStep::CropDefault,
    ];
    // Super CCD rotation and active-area cropping are incompatible in rawler.
    if raw.fuji_rotation_width.is_none() {
        steps.push(ProcessingStep::CropActiveArea);
    }
    let intermediate = RawDevelop::new_with(&steps)
        .develop_intermediate(&raw)
        .map_err(|e| e.to_string())?;
    let (w, h, pixels) = match intermediate {
        Intermediate::ThreeColor(p) => {
            let (m, _) = matrix.ok_or("不支持的单色 RAW 输出")?;
            let pixels = p
                .data
                .into_iter()
                .map(|c| color::apply(m, std::array::from_fn(|k| c[k] * wb[k])))
                .collect();
            (p.width, p.height, pixels)
        }
        Intermediate::Monochrome(p) if mono => (
            p.width,
            p.height,
            p.data.into_iter().map(|v| [v; 3]).collect(),
        ),
        _ => return Err("此 RAW 的 CFA 或颜色通道暂不支持".into()),
    };
    let mut image = LinearImage::new(w as u32, h as u32, pixels)?;
    image.raw_parameters = Some(raw_parameters);
    // These matrices are the same transforms used for sensor rendering, not
    // inferred source temperature/tint or sampled initialization defaults.
    image.white_balance =
        matrix.map(
            |(camera_to_working, xyz_to_camera)| crate::WhiteBalanceInput {
                camera_to_working,
                xyz_to_camera,
                as_shot_gains: wb,
            },
        );
    let image = image.orient(orientation)?;
    Ok(DecodedRaw {
        image,
        camera,
        warnings,
    })
}

fn camera_matrix(raw: &RawImage, warnings: &mut Vec<String>) -> Result<(Matrix, Matrix)> {
    use rawler::imgop::chromatic_adaption::bradford_adaption_matrix;
    let (illuminant, flat) = raw
        .color_matrix_find_first([
            Illuminant::D65,
            Illuminant::D50,
            Illuminant::D55,
            Illuminant::D75,
            Illuminant::A,
            Illuminant::B,
            Illuminant::C,
            Illuminant::Daylight,
            Illuminant::Flash,
        ])
        .ok_or("此相机缺少颜色校准矩阵，暂不能可靠显影")?;
    if flat.len() != 9 || flat.iter().any(|v| !v.is_finite()) {
        return Err("此相机的颜色矩阵格式暂不支持".into());
    }
    let mut xyz_to_camera: Matrix =
        std::array::from_fn(|i| std::array::from_fn(|j| flat[i * 3 + j]));
    let calibration_matrix = xyz_to_camera;
    if illuminant != Illuminant::D65 {
        // The matrix consumes source-illuminant XYZ: first adapt D65 XYZ BACK
        // to that illuminant, then apply XYZ->camera (not the opposite CAT).
        xyz_to_camera = color::multiply(
            xyz_to_camera,
            bradford_adaption_matrix(&Illuminant::D65, &illuminant),
        );
    }
    if illuminant != Illuminant::D65 || raw.color_matrix.len() > 1 {
        warnings.push("此照片使用基础相机色彩配置，颜色可能与相机直出不同".into());
    }
    // dcraw-style camera calibration: normalize each camera row to D65 neutral,
    // then invert. The baseline WB is applied to camera samples, not encoded RGB.
    let mut rgb_to_camera = color::multiply(xyz_to_camera, color::REC2020_TO_XYZ);
    for row in &mut rgb_to_camera {
        let sum: f32 = row.iter().sum();
        if !sum.is_finite() || sum.abs() < 1e-6 {
            return Err("无效的相机颜色校准矩阵".into());
        }
        for v in row {
            *v /= sum;
        }
    }
    Ok((color::inverse(rgb_to_camera)?, calibration_matrix))
}

/// Normalize the actual repeat pattern, including X-Trans. rawler's generic
/// rescaler assumes a 2x2 black repeat, so v1 owns this adapter explicitly.
fn normalize_sensor(raw: &mut RawImage) -> Result<()> {
    let black = raw.blacklevel.as_vec();
    let white = raw.whitelevel.as_vec();
    let (bw, bh, bc) = (
        raw.blacklevel.width,
        raw.blacklevel.height,
        raw.blacklevel.cpp,
    );
    if bw == 0
        || bh == 0
        || ![1, raw.cpp].contains(&bc)
        || bw.checked_mul(bh).and_then(|n| n.checked_mul(bc)) != Some(black.len())
        || ![1, raw.cpp].contains(&white.len())
    {
        return Err("RAW 黑白电平布局暂不支持".into());
    }
    let mut data = match &raw.data {
        RawImageData::Integer(p) => p.iter().map(|v| *v as f32).collect::<Vec<_>>(),
        RawImageData::Float(p) => p.clone(),
    };
    if data.len() != raw.width * raw.height * raw.cpp {
        return Err("RAW 像素长度不正确".into());
    }
    for (i, v) in data.iter_mut().enumerate() {
        let pixel = i / raw.cpp;
        let channel = i % raw.cpp;
        let b = black[((pixel / raw.width) % bh * bw + pixel % raw.width % bw) * bc + channel % bc];
        let w = white[channel % white.len()];
        if !b.is_finite() || !w.is_finite() || w <= b || !v.is_finite() {
            return Err("RAW 包含无效的像素或黑白电平".into());
        }
        *v = (*v - b).max(0.0) / (w - b);
    }
    raw.data = RawImageData::Float(data);
    Ok(())
}
