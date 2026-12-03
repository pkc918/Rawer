use serde::{Deserialize, Serialize};

pub const ENGINE_VERSION: u32 = 1;

/// Existing controls retain v1 semantics. Optional absolute Kelvin overrides the
/// legacy relative temperature without reinterpreting saved relative edits.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase", deny_unknown_fields)]
pub struct Adjustments {
    pub engine_version: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub crop: Option<crate::CropSettings>,
    /// Inverse projective transform from normalized geometry output to source.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub geometry: Option<[f64; 9]>,
    pub transpose: bool,
    pub exposure: f32,
    pub contrast: f32,
    pub highlights: f32,
    pub shadows: f32,
    pub whites: f32,
    pub blacks: f32,
    pub temperature: f32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub temperature_kelvin: Option<f32>,
    pub tint: f32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tint_absolute: Option<f32>,
    pub saturation: f32,
    pub vibrance: f32,
    pub texture: f32,
    pub clarity: f32,
    pub dehaze: f32,
    pub vignette: f32,
    pub grain: f32,
    pub grain_size: f32,
    pub grain_roughness: f32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub curves: Option<crate::CurveSettings>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub mixer: Option<crate::MixerSettings>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub grading: Option<crate::GradingSettings>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub calibration: Option<crate::CalibrationSettings>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub details: Option<crate::DetailSettings>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub optics: Option<crate::OpticsSettings>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub lens_blur: Option<crate::LensBlurSettings>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub retouch: Vec<crate::RetouchStroke>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub masks: Option<crate::MaskSettings>,
}

impl Default for Adjustments {
    fn default() -> Self {
        Self {
            engine_version: ENGINE_VERSION,
            crop: None,
            geometry: None,
            transpose: false,
            exposure: 0.0,
            contrast: 0.0,
            highlights: 0.0,
            shadows: 0.0,
            whites: 0.0,
            blacks: 0.0,
            temperature: 0.0,
            temperature_kelvin: None,
            tint: 0.0,
            tint_absolute: None,
            saturation: 0.0,
            vibrance: 0.0,
            texture: 0.0,
            clarity: 0.0,
            dehaze: 0.0,
            vignette: 0.0,
            grain: 0.0,
            grain_size: 25.0,
            grain_roughness: 50.0,
            curves: None,
            mixer: None,
            grading: None,
            calibration: None,
            details: None,
            optics: None,
            lens_blur: None,
            retouch: Vec::new(),
            masks: None,
        }
    }
}

impl Adjustments {
    pub fn validate(&self) -> crate::Result<()> {
        if self.transpose && self.geometry.is_none() {
            return Err("图像旋转缺少几何变换".into());
        }
        if let Some(m) = self.geometry {
            let determinant = m[0] * (m[4] * m[8] - m[5] * m[7])
                - m[1] * (m[3] * m[8] - m[5] * m[6])
                + m[2] * (m[3] * m[7] - m[4] * m[6]);
            if !m.iter().all(|n| n.is_finite() && n.abs() <= 1e6)
                || !determinant.is_finite()
                || determinant.abs() < 1e-8
            {
                return Err("几何变换参数无效".into());
            }
        }
        if let Some(crop) = &self.crop {
            crop.validate()?;
        }
        if let Some(masks) = &self.masks {
            masks.validate()?;
        }
        if let Some(blur) = &self.lens_blur {
            blur.validate()?;
        }
        if self.retouch.len() > 256 || self.retouch.iter().any(|stroke| !stroke.valid()) {
            return Err("照片的移去参数无效".into());
        }
        if let Some(optics) = &self.optics {
            optics.validate()?;
        }
        if let Some(details) = &self.details {
            details.validate()?;
        }
        if let Some(calibration) = &self.calibration {
            calibration.validate()?;
        }
        if let Some(grading) = &self.grading {
            grading.validate()?;
        }
        if let Some(mixer) = &self.mixer {
            mixer.validate()?;
        }
        if let Some(curves) = &self.curves {
            curves.validate()?;
        }
        if self.engine_version != ENGINE_VERSION {
            return Err(format!("不支持的调色引擎版本：{}", self.engine_version));
        }
        if let Some(kelvin) = self.temperature_kelvin
            && (!kelvin.is_finite() || !(2000.0..=50000.0).contains(&kelvin))
        {
            return Err("色温必须在 2000 到 50000 K 之间".into());
        }
        if self
            .tint_absolute
            .is_some_and(|tint| !tint.is_finite() || tint.abs() > 150.0)
        {
            return Err("色调必须在 -150 到 150 之间".into());
        }
        for (name, value, max) in [
            ("exposure", self.exposure, 5.0),
            ("contrast", self.contrast, 100.0),
            ("highlights", self.highlights, 100.0),
            ("shadows", self.shadows, 100.0),
            ("whites", self.whites, 100.0),
            ("blacks", self.blacks, 100.0),
            ("temperature", self.temperature, 100.0),
            ("tint", self.tint, 100.0),
            ("saturation", self.saturation, 100.0),
            ("vibrance", self.vibrance, 100.0),
            ("texture", self.texture, 100.0),
            ("clarity", self.clarity, 100.0),
            ("dehaze", self.dehaze, 100.0),
            ("vignette", self.vignette, 100.0),
        ] {
            if !value.is_finite() || value.abs() > max {
                return Err(format!("无效的调色参数 {name}，允许范围 -{max} 到 {max}"));
            }
        }
        for (name, value) in [
            ("grain", self.grain),
            ("grainSize", self.grain_size),
            ("grainRoughness", self.grain_roughness),
        ] {
            if !value.is_finite() || !(0.0..=100.0).contains(&value) {
                return Err(format!("无效的调色参数 {name}，允许范围 0 到 100"));
            }
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn legacy_parameters_migrate_but_future_versions_and_invalid_values_fail() {
        let old: Adjustments =
            serde_json::from_str(r#"{"exposure":1,"contrast":0,"saturation":0}"#).unwrap();
        assert_eq!(old.engine_version, 1);
        assert_eq!(old.temperature, 0.0);
        assert_eq!(old.temperature_kelvin, None);
        assert_eq!(old.grain_size, 25.0);
        assert_eq!(old.grain_roughness, 50.0);
        for invalid in [
            Adjustments {
                grain: -1.0,
                ..old.clone()
            },
            Adjustments {
                grain_size: 101.0,
                ..old.clone()
            },
            Adjustments {
                grain_roughness: f32::NAN,
                ..old.clone()
            },
            Adjustments {
                texture: f32::INFINITY,
                ..old.clone()
            },
            Adjustments {
                clarity: -101.0,
                ..old.clone()
            },
        ] {
            assert!(invalid.validate().is_err());
        }
        for kelvin in [2000.0, 5000.0, 50000.0] {
            assert!(
                Adjustments {
                    temperature_kelvin: Some(kelvin),
                    ..old.clone()
                }
                .validate()
                .is_ok()
            );
        }
        for kelvin in [1999.0, 50001.0, f32::NAN, f32::INFINITY] {
            assert!(
                Adjustments {
                    temperature_kelvin: Some(kelvin),
                    ..old.clone()
                }
                .validate()
                .is_err()
            );
        }
        for invalid in [
            Adjustments {
                engine_version: 2,
                ..old.clone()
            },
            Adjustments {
                exposure: f32::NAN,
                ..old.clone()
            },
            Adjustments {
                shadows: 101.0,
                ..old
            },
        ] {
            assert!(invalid.validate().is_err());
        }
        assert!(serde_json::from_str::<Adjustments>(r#"{"unexpected":1}"#).is_err());
    }
}
