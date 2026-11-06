use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase", deny_unknown_fields)]
pub struct ColorGrade {
    pub hue: f32,
    pub saturation: f32,
    pub luminance: f32,
}
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase", deny_unknown_fields)]
pub struct GradingSettings {
    pub enabled: bool,
    pub amount: f32,
    pub blending: f32,
    pub balance: f32,
    pub shadows: ColorGrade,
    pub midtones: ColorGrade,
    pub highlights: ColorGrade,
    pub global: ColorGrade,
}
impl Default for GradingSettings {
    fn default() -> Self {
        Self {
            enabled: true,
            amount: 100.0,
            blending: 50.0,
            balance: 0.0,
            shadows: ColorGrade::default(),
            midtones: ColorGrade::default(),
            highlights: ColorGrade::default(),
            global: ColorGrade::default(),
        }
    }
}
impl GradingSettings {
    pub fn bands(&self) -> [ColorGrade; 4] {
        [self.shadows, self.midtones, self.highlights, self.global]
    }
    pub fn validate(&self) -> crate::Result<()> {
        let check = |v: f32, min, max| -> crate::Result<()> {
            if !v.is_finite() || !(min..=max).contains(&v) {
                Err("无效的颜色分级参数".into())
            } else {
                Ok(())
            }
        };
        check(self.amount, 0.0, 100.0)?;
        check(self.blending, 0.0, 100.0)?;
        check(self.balance, -100.0, 100.0)?;
        for grade in self.bands() {
            check(grade.hue, 0.0, 359.0)?;
            check(grade.saturation, 0.0, 100.0)?;
            check(grade.luminance, -100.0, 100.0)?;
        }
        Ok(())
    }
    pub fn active(&self) -> bool {
        self.enabled
            && self.amount > 0.0
            && self
                .bands()
                .iter()
                .any(|g| g.saturation != 0.0 || g.luminance != 0.0)
    }
}
fn luma(c: [f32; 3]) -> f32 {
    c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722
}

/// Prepared once per render, after curves and before display-space effects.
pub(crate) struct Grader<'a> {
    settings: &'a GradingSettings,
    tints: [[f32; 3]; 4],
}
impl<'a> Grader<'a> {
    pub fn new(settings: &'a GradingSettings) -> Self {
        let tints = settings.bands().map(|g| {
            let rgb = [0.0, 8.0, 4.0].map(|offset| {
                let k = (offset + g.hue / 30.0) % 12.0;
                0.5 - 0.5 * (k - 3.0).min(9.0 - k).clamp(-1.0, 1.0)
            });
            let y = luma(rgb);
            rgb.map(|c| (c - y) * g.saturation / 100.0)
        });
        Self { settings, tints }
    }
    pub fn apply(&self, c: [f32; 3]) -> [f32; 3] {
        let p = self.settings;
        let y = luma(c);
        let position = (y + p.balance * 0.0025).clamp(0.0, 1.0);
        let width = 0.18 + p.blending * 0.0027;
        let weights =
            [0.0, 0.5, 1.0].map(|center| (-0.5 * ((position - center) / width).powi(2)).exp());
        let sum: f32 = weights.iter().sum();
        let w = [weights[0] / sum, weights[1] / sum, weights[2] / sum, 1.0];
        let lum = p
            .bands()
            .iter()
            .zip(w)
            .map(|(g, w)| w * g.luminance / 100.0)
            .sum::<f32>()
            .clamp(-1.0, 1.0);
        let target = y + lum * 0.5 * if lum >= 0.0 { 1.0 - y } else { y };
        let tint_scale = 2.0 * target * (1.0 - target);
        let colored: [f32; 3] = std::array::from_fn(|channel| {
            let base = if y > 1e-7 {
                c[channel] * target / y
            } else {
                target
            };
            base + tint_scale
                * self
                    .tints
                    .iter()
                    .zip(w)
                    .map(|(t, w)| t[channel] * w)
                    .sum::<f32>()
        });
        let mut gamut = 1.0_f32;
        for v in colored {
            let d = v - target;
            if d > 0.0 {
                gamut = gamut.min((1.0 - target) / d);
            }
            if d < 0.0 {
                gamut = gamut.min(-target / d);
            }
        }
        std::array::from_fn(|i| {
            (c[i] + (target + (colored[i] - target) * gamut - c[i]) * p.amount / 100.0)
                .clamp(0.0, 1.0)
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn neutral_defaults_and_disabled_grades_are_inactive() {
        let mut p: GradingSettings = serde_json::from_str("{}").unwrap();
        assert!(!p.active());
        p.shadows.saturation = 60.0;
        assert!(p.active());
        p.enabled = false;
        assert!(!p.active());
        p.enabled = true;
        p.amount = 0.0;
        assert!(!p.active());
        p.global.hue = f32::NAN;
        assert!(p.validate().is_err());
        assert!(serde_json::from_str::<GradingSettings>(r#"{"unknown":1}"#).is_err());
    }
    #[test]
    fn tint_preserves_luminance_and_endpoints_and_stays_bounded() {
        let p = GradingSettings {
            shadows: ColorGrade {
                hue: 230.0,
                saturation: 100.0,
                luminance: 0.0,
            },
            highlights: ColorGrade {
                hue: 35.0,
                saturation: 100.0,
                luminance: 0.0,
            },
            ..Default::default()
        };
        let grader = Grader::new(&p);
        assert_eq!(grader.apply([0.0; 3]), [0.0; 3]);
        assert_eq!(grader.apply([1.0; 3]), [1.0; 3]);
        let shadow = grader.apply([0.15; 3]);
        let highlight = grader.apply([0.85; 3]);
        assert!(shadow[2] > shadow[0]);
        assert!(highlight[0] > highlight[2]);
        for r in 0..=10 {
            for g in 0..=10 {
                for b in 0..=10 {
                    let c = [r as f32 / 10.0, g as f32 / 10.0, b as f32 / 10.0];
                    let result = grader.apply(c);
                    assert!((luma(result) - luma(c)).abs() < 1e-6);
                    assert!(
                        result
                            .iter()
                            .all(|v| v.is_finite() && (0.0..=1.0).contains(v))
                    );
                }
            }
        }
    }
}
