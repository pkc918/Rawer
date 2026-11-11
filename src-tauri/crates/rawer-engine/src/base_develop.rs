//! Stage 2: apply PhotoCraft's source white balance, baseline exposure and camera look.
use crate::{LinearImage, Result, color};
use image::ImageDecoder;
use rawer_cms::{Builtin, Intent, Profile, Transform};
use rawer_raw::{DevelopOptions, Reference};

fn decode_preview(
    bytes: &[u8],
    raw_orientation: u16,
    preview_space: Option<rawer_raw::PreviewColorSpace>,
    opts: &DevelopOptions,
) -> Result<image::RgbImage> {
    let mut decoder = image::codecs::jpeg::JpegDecoder::new(std::io::Cursor::new(bytes))
        .map_err(|e| e.to_string())?;
    let (w, h) = decoder.dimensions();
    opts.limits
        .check(w as u64, h as u64, 4)
        .map_err(|e| e.to_string())?;
    let icc = decoder.icc_profile().map_err(|e| e.to_string())?;
    let orientation = decoder.orientation().map_err(|e| e.to_string())?;
    let orientation = if orientation == image::metadata::Orientation::NoTransforms {
        image::metadata::Orientation::from_exif(raw_orientation as u8).unwrap_or(orientation)
    } else {
        orientation
    };
    let mut decoded = image::DynamicImage::from_decoder(decoder).map_err(|e| e.to_string())?;
    decoded.apply_orientation(orientation);
    let mut rgb = decoded.to_rgb8();
    let profile = if let Some(bytes) = icc {
        Some(Profile::parse(&bytes).map_err(|e| e.to_string())?)
    } else {
        match preview_space {
            Some(rawer_raw::PreviewColorSpace::AdobeRgb) => {
                Some(Builtin::AdobeRgbCompat.profile().clone())
            }
            Some(rawer_raw::PreviewColorSpace::ProPhoto) => {
                Some(Builtin::ProPhotoCompat.profile().clone())
            }
            _ => None,
        }
    };
    if let Some(profile) = profile {
        let transform = Transform::new(
            &profile,
            Builtin::Srgb.profile(),
            Intent::RelativeColorimetric,
            false,
        )
        .map_err(|e| e.to_string())?;
        let mut out = vec![0; rgb.len()];
        transform.convert_u8(rgb.as_raw(), 3, &mut out, 3, false);
        rgb = image::RgbImage::from_raw(rgb.width(), rgb.height(), out).ok_or("预览尺寸错误")?;
    }
    Ok(rgb)
}

/// The library thumbnail and look fitting share orientation and profile handling.
pub fn embedded_preview(bytes: &[u8]) -> Result<image::DynamicImage> {
    let preview = rawer_raw::embedded_preview(bytes).ok_or("文件没有内嵌 JPEG 预览")?;
    let rgb = decode_preview(
        preview.jpeg,
        rawer_raw::orientation(bytes).unwrap_or(1),
        rawer_raw::embedded_preview_color_space(bytes),
        &DevelopOptions {
            limits: crate::decode::limits(),
            ..Default::default()
        },
    )?;
    Ok(image::DynamicImage::ImageRgb8(rgb))
}

fn preview_look(
    source: &crate::decode::DecodedSensor,
    opts: &DevelopOptions,
) -> Result<rawer_raw::CameraLook> {
    let rgb = decode_preview(
        source
            .preview_jpeg
            .as_deref()
            .ok_or("没有可用于色彩拟合的内嵌预览")?,
        source.sensor.orientation,
        source.preview_space,
        opts,
    )?;
    rawer_raw::fit_look(
        &source.sensor,
        opts,
        &Reference {
            width: rgb.width(),
            height: rgb.height(),
            rgb: rgb.as_raw(),
        },
    )
    .map_err(|e| e.to_string())
}

const PROPHOTO_TO_XYZ_D50: [[f64; 3]; 3] = [
    [0.797_674_9, 0.135_191_7, 0.031_353_4],
    [0.288_040_2, 0.711_874_1, 0.000_085_7],
    [0.0, 0.0, 0.825_21],
];
const D50_TO_D65: [[f64; 3]; 3] = [
    [0.955_576_6, -0.023_039_3, 0.063_163_6],
    [-0.028_289_5, 1.009_941_6, 0.021_007_7],
    [0.012_298_2, -0.020_483_0, 1.329_909_8],
];

fn mul(a: [[f64; 3]; 3], b: [[f64; 3]; 3]) -> [[f64; 3]; 3] {
    std::array::from_fn(|i| std::array::from_fn(|j| (0..3).map(|k| a[i][k] * b[k][j]).sum()))
}
fn apply(m: [[f64; 3]; 3], v: [f64; 3]) -> [f64; 3] {
    m.map(|r| r.iter().zip(v).map(|(a, b)| a * b).sum())
}
fn gamma18(v: f64) -> f64 {
    v.powf(1.8)
}

pub(crate) fn develop(source: crate::decode::DecodedSensor) -> Result<DecodedRaw> {
    let mut warnings = Vec::new();
    let opts = DevelopOptions {
        limits: crate::decode::limits(),
        ..Default::default()
    };
    let camera_look =
        if source.sensor.color.calibrations.is_empty() && !source.sensor.is_monochrome() {
            match preview_look(&source, &opts) {
                Ok(look) => Some(look),
                Err(error) => {
                    warnings.push(error);
                    None
                }
            }
        } else {
            None
        };
    let opts = DevelopOptions {
        camera_look,
        ..opts
    };
    let developed = rawer_raw::develop_sensor(&source.sensor, &opts)
        .map_err(|e| format!("RAW 基础显影失败：{e}"))?;
    warnings.extend(developed.warnings);

    // PhotoCraft returns 16-bit ProPhoto RGB, D50, gamma 1.8. Convert it back
    // to the scene-linear Rec.2020 working image consumed by user adjustments.
    let xyz_to_rec2020: [[f64; 3]; 3] = [
        [1.716_651_2, -0.355_670_8, -0.253_366_3],
        [-0.666_684_4, 1.616_481_2, 0.015_768_5],
        [0.017_639_9, -0.042_770_6, 0.942_103_1],
    ];
    let matrix = mul(xyz_to_rec2020, mul(D50_TO_D65, PROPHOTO_TO_XYZ_D50));
    let pixels = developed
        .rgb
        .chunks_exact(3)
        .map(|rgb| {
            let linear = std::array::from_fn(|k| gamma18(f64::from(rgb[k]) / 65535.0));
            apply(matrix, linear).map(|v| v as f32)
        })
        .collect();
    let mut image = LinearImage::new(developed.width, developed.height, pixels)?;
    let neutral = developed.info.wb_multipliers.map(|v| 1.0 / v);
    let to_xyz = opts
        .camera_look
        .as_ref()
        .map(|look| look.to_xyz)
        .or_else(|| source.sensor.color.balanced_to_xyz_d50(neutral))
        .unwrap_or([
            [0.4360747, 0.3850649, 0.1430804],
            [0.2225045, 0.7168786, 0.0606169],
            [0.0139322, 0.0971045, 0.7141733],
        ]);
    let camera_to_working =
        mul(xyz_to_rec2020, mul(D50_TO_D65, to_xyz)).map(|r| r.map(|v| v as f32));
    let xyz_to_camera = source
        .sensor
        .color
        .calibrations
        .first()
        .map(|c| c.color_matrix.map(|r| r.map(|v| v as f32)))
        .unwrap_or_else(|| {
            let balanced = mul(D50_TO_D65, to_xyz).map(|r| r.map(|v| v as f32));
            let inverse = color::inverse(balanced).unwrap_or(crate::white_balance::IDENTITY);
            std::array::from_fn(|i| inverse[i].map(|v| v / developed.info.wb_multipliers[i] as f32))
        });
    let analog = source.sensor.color.analog_balance.unwrap_or([1.0; 3]);
    let mut calibrations = source
        .sensor
        .color
        .calibrations
        .iter()
        .map(|c| crate::WhiteBalanceCalibration {
            temperature: c.temperature,
            xyz_to_camera: c.color_matrix.map(|row| row.map(|v| v as f32)),
            camera_calibration: c.camera_calibration.map(|row| row.map(|v| v as f32)),
            analog_balance: analog.map(|v| v as f32),
        })
        .collect::<Vec<_>>();
    // Apply fallback calibration only after base pixels and the camera look
    // have been developed. This data must never change the initial appearance.
    if calibrations.is_empty() && !source.sensor.is_monochrome() {
        calibrations = crate::camera_white_balance::lookup(
            source.sensor.make.as_deref(),
            source.sensor.model.as_deref(),
        );
    }
    let as_shot = if source.sensor.is_monochrome() {
        None
    } else {
        crate::temperature::coordinates_for_neutral(&calibrations, neutral.map(|v| v as f32))
            .or_else(|| {
                source
                    .sensor
                    .color
                    .as_shot_white_xy
                    .and_then(crate::WhiteBalanceCoordinates::from_xy)
            })
            .filter(|p| (2000.0..=50000.0).contains(&p.temperature) && p.tint.abs() <= 150.0)
    };
    if as_shot.is_none() && !source.sensor.is_monochrome() {
        warnings.push("缺少有效的拍摄白点或相机标定，无法转换原照色温与色调".into());
    }
    image.white_balance = Some(crate::WhiteBalanceInput {
        camera_to_working,
        xyz_to_camera,
        as_shot_gains: developed.info.wb_multipliers.map(|v| v as f32),
        as_shot,
        calibrations,
    });
    image.raw_parameters = Some(source.raw_parameters);
    image.base_developed = true;
    Ok(DecodedRaw {
        image,
        camera: source.camera,
        warnings,
    })
}

pub struct DecodedRaw {
    pub image: LinearImage,
    pub camera: String,
    pub warnings: Vec<String>,
}

pub fn decode_raw(path: &std::path::Path) -> Result<DecodedRaw> {
    std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        develop(crate::decode::decode_sensor(path)?)
    }))
    .map_err(|_| "此 RAW 文件的解码或显影暂不支持".to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn prophoto_white_adapts_to_d65_and_gamma_decodes_once() {
        let xyz = apply(D50_TO_D65, apply(PROPHOTO_TO_XYZ_D50, [1.0; 3]));
        for (actual, expected) in xyz.into_iter().zip([0.95047, 1.0, 1.08883]) {
            assert!((actual - expected).abs() < 0.00001);
        }
        assert!((gamma18(0.5) - 0.2871745887).abs() < 1e-9);
    }
}
