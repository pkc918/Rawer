use serde::{Deserialize, Serialize};

pub const ENGINE_VERSION: u32 = 1;

/// All controls are relative to the camera's as-shot baseline. Exposure is EV;
/// other controls are Rawer v1 units, NOT Adobe-compatible units or Kelvin.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase", deny_unknown_fields)]
pub struct Adjustments {
    pub engine_version: u32,
    pub exposure: f32,
    pub contrast: f32,
    pub highlights: f32,
    pub shadows: f32,
    pub whites: f32,
    pub blacks: f32,
    pub temperature: f32,
    pub tint: f32,
    pub saturation: f32,
    pub vibrance: f32,
}

impl Default for Adjustments {
    fn default() -> Self {
        Self {
            engine_version: ENGINE_VERSION,
            exposure: 0.0,
            contrast: 0.0,
            highlights: 0.0,
            shadows: 0.0,
            whites: 0.0,
            blacks: 0.0,
            temperature: 0.0,
            tint: 0.0,
            saturation: 0.0,
            vibrance: 0.0,
        }
    }
}

impl Adjustments {
    pub fn validate(&self) -> crate::Result<()> {
        if self.engine_version != ENGINE_VERSION {
            return Err(format!("不支持的调色引擎版本：{}", self.engine_version));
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
        ] {
            if !value.is_finite() || value.abs() > max {
                return Err(format!("无效的调色参数 {name}，允许范围 -{max} 到 {max}"));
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
