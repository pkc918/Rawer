use serde::{Deserialize, Serialize};
const W: [f32; 3] = [0.2126, 0.7152, 0.0722];
fn luma(c: [f32; 3]) -> f32 {
    c.iter().zip(W).map(|(v, w)| v * w).sum()
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase", deny_unknown_fields)]
pub struct CalibrationSettings {
    pub enabled: bool,
    pub shadow_tint: f32,
    pub red_hue: f32,
    pub red_saturation: f32,
    pub green_hue: f32,
    pub green_saturation: f32,
    pub blue_hue: f32,
    pub blue_saturation: f32,
}
impl Default for CalibrationSettings {
    fn default() -> Self {
        Self {
            enabled: true,
            shadow_tint: 0.0,
            red_hue: 0.0,
            red_saturation: 0.0,
            green_hue: 0.0,
            green_saturation: 0.0,
            blue_hue: 0.0,
            blue_saturation: 0.0,
        }
    }
}
impl CalibrationSettings {
    fn values(&self) -> [f32; 7] {
        [
            self.shadow_tint,
            self.red_hue,
            self.red_saturation,
            self.green_hue,
            self.green_saturation,
            self.blue_hue,
            self.blue_saturation,
        ]
    }
    pub fn validate(&self) -> crate::Result<()> {
        if self
            .values()
            .iter()
            .any(|v| !v.is_finite() || v.abs() > 100.0)
        {
            return Err("校准参数必须在 -100 到 100 之间".into());
        }
        Ok(())
    }
    pub fn active(&self) -> bool {
        self.enabled && self.values().iter().any(|v| *v != 0.0)
    }
}
/// Creative linear-sRGB primary calibration; same neutral/luma constraints as TS/GLSL.
pub(crate) struct Calibrator {
    matrix: crate::color::Matrix,
    shadow_tint: f32,
}
impl Calibrator {
    pub fn new(p: &CalibrationSettings) -> Self {
        let hues = [p.red_hue, p.green_hue, p.blue_hue];
        let saturation = [p.red_saturation, p.green_saturation, p.blue_saturation];
        let delta: [[f32; 3]; 3] = std::array::from_fn(|col| {
            let hue = (col as f32 * 120.0 + hues[col] * 0.3 + 360.0) % 360.0;
            let rgb = [0.0, 8.0, 4.0].map(|offset| {
                let k = (offset + hue / 30.0) % 12.0;
                0.5 - 0.5 * (k - 3.0).min(9.0 - k).clamp(-1.0, 1.0)
            });
            let y = luma(rgb);
            std::array::from_fn(|row| {
                W[col] + (rgb[row] - y) * (1.0 + saturation[col] / 100.0)
                    - if row == col { 1.0 } else { 0.0 }
            })
        });
        let matrix = std::array::from_fn(|row| {
            std::array::from_fn(|col| {
                (if row == col { 1.0 } else { 0.0 }) + delta[col][row]
                    - delta.iter().map(|d| d[row]).sum::<f32>() * W[col]
            })
        });
        Self {
            matrix,
            shadow_tint: p.shadow_tint,
        }
    }
    pub fn apply(&self, input: [f32; 3]) -> [f32; 3] {
        let c = input.map(|v| {
            if v <= 0.04045 {
                v / 12.92
            } else {
                ((v + 0.055) / 1.055).powf(2.4)
            }
        });
        let y = luma(c);
        let t = (y / 0.25).clamp(0.0, 1.0);
        let tint = self.shadow_tint / 100.0 * 0.12 * y * (1.0 - t * t * (3.0 - 2.0 * t));
        let direction = [1.0, -(W[0] + W[2]) / W[1], 1.0];
        let mut colored = crate::color::apply(self.matrix, c);
        for i in 0..3 {
            colored[i] += tint * direction[i];
        }
        let mut gamut = 1.0_f32;
        for v in colored {
            let d = v - y;
            if d > 0.0 {
                gamut = gamut.min((1.0 - y) / d);
            }
            if d < 0.0 {
                gamut = gamut.min(-y / d);
            }
        }
        colored.map(|v| crate::color::encode_srgb((y + (v - y) * gamut).clamp(0.0, 1.0)))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn defaults_validation_and_shadow_direction() {
        let p: CalibrationSettings = serde_json::from_str("{}").unwrap();
        assert!(!p.active());
        assert!(serde_json::from_str::<CalibrationSettings>(r#"{"unexpected":1}"#).is_err());
        for tint in [-101.0, f32::NAN, f32::INFINITY] {
            assert!(
                CalibrationSettings {
                    shadow_tint: tint,
                    ..p.clone()
                }
                .validate()
                .is_err()
            );
        }
        for tint in [-100.0, 100.0] {
            let c = Calibrator::new(&CalibrationSettings {
                shadow_tint: tint,
                ..p.clone()
            });
            let dark = c.apply([0.2; 3]);
            assert_eq!(dark[0] > dark[1], tint > 0.0);
            assert!(c.apply([0.8; 3]).iter().all(|v| (*v - 0.8).abs() < 1e-6));
            assert_eq!(c.apply([0.0; 3]), [0.0; 3]);
        }
    }
    #[test]
    fn primaries_preserve_neutrals_and_stay_bounded() {
        for value in [-100.0, 100.0] {
            let p = CalibrationSettings {
                red_hue: value,
                green_hue: -value,
                blue_hue: value,
                red_saturation: value,
                green_saturation: -value,
                blue_saturation: value,
                ..Default::default()
            };
            let c = Calibrator::new(&p);
            for gray in [0.0, 0.1, 0.5, 1.0] {
                assert!(c.apply([gray; 3]).iter().all(|v| (*v - gray).abs() < 2e-6));
            }
            for r in 0..=10 {
                for g in 0..=10 {
                    for b in 0..=10 {
                        assert!(
                            c.apply([r as f32 / 10.0, g as f32 / 10.0, b as f32 / 10.0])
                                .iter()
                                .all(|v| v.is_finite() && (0.0..=1.0).contains(v))
                        );
                    }
                }
            }
        }
    }
}
