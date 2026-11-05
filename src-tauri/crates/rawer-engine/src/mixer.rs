use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase", deny_unknown_fields)]
pub struct ColorMix {
    pub hue: f32,
    pub saturation: f32,
    pub luminance: f32,
}
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase", deny_unknown_fields)]
pub struct MixerSettings {
    pub enabled: bool,
    pub red: ColorMix,
    pub orange: ColorMix,
    pub yellow: ColorMix,
    pub green: ColorMix,
    pub aqua: ColorMix,
    pub blue: ColorMix,
    pub purple: ColorMix,
    pub magenta: ColorMix,
}
impl Default for MixerSettings {
    fn default() -> Self {
        Self {
            enabled: true,
            red: ColorMix::default(),
            orange: ColorMix::default(),
            yellow: ColorMix::default(),
            green: ColorMix::default(),
            aqua: ColorMix::default(),
            blue: ColorMix::default(),
            purple: ColorMix::default(),
            magenta: ColorMix::default(),
        }
    }
}
impl MixerSettings {
    pub fn bands(&self) -> [ColorMix; 8] {
        [
            self.red,
            self.orange,
            self.yellow,
            self.green,
            self.aqua,
            self.blue,
            self.purple,
            self.magenta,
        ]
    }
    pub fn validate(&self) -> crate::Result<()> {
        for mix in self.bands() {
            for value in [mix.hue, mix.saturation, mix.luminance] {
                if !value.is_finite() || !(-100.0..=100.0).contains(&value) {
                    return Err("混色器参数必须在 -100 到 100 之间".into());
                }
            }
        }
        Ok(())
    }
    pub fn active(&self) -> bool {
        self.enabled
            && self
                .bands()
                .iter()
                .any(|m| m.hue != 0.0 || m.saturation != 0.0 || m.luminance != 0.0)
    }
    /// Display-referred sRGB HSL with smooth adjacent bands; no repeated re-keying.
    pub fn apply(&self, c: [f32; 3]) -> [f32; 3] {
        let hi = c.into_iter().fold(f32::NEG_INFINITY, f32::max);
        let lo = c.into_iter().fold(f32::INFINITY, f32::min);
        let d = hi - lo;
        let l = (hi + lo) / 2.0;
        if d < 1e-7 {
            return c;
        }
        let mut h = if hi == c[0] {
            (c[1] - c[2]) / d
        } else if hi == c[1] {
            (c[2] - c[0]) / d + 2.0
        } else {
            (c[0] - c[1]) / d + 4.0
        };
        h = (h * 60.0).rem_euclid(360.0);
        let s = d / (1.0 - (2.0 * l - 1.0).abs());
        let centers = [0.0, 30.0, 60.0, 120.0, 180.0, 240.0, 270.0, 300.0, 360.0];
        let index = (0..8).rev().find(|&i| centers[i] <= h).unwrap();
        let t = (h - centers[index]) / (centers[index + 1] - centers[index]);
        let t = t * t * (3.0 - 2.0 * t);
        let bands = self.bands();
        let a = bands[index];
        let b = bands[(index + 1) % 8];
        let dh = a.hue * (1.0 - t) + b.hue * t;
        let ds = a.saturation * (1.0 - t) + b.saturation * t;
        let dl = a.luminance * (1.0 - t) + b.luminance * t;
        h = (h + dh * 0.3).rem_euclid(360.0);
        let saturation = (s * (1.0 + ds / 100.0)).clamp(0.0, 1.0);
        let lightness =
            (l + dl / 100.0 * 0.5 * (4.0 * l * (1.0 - l)) * (s * 4.0).min(1.0)).clamp(0.0, 1.0);
        let chroma = (1.0 - (2.0 * lightness - 1.0).abs()) * saturation;
        [0.0, 8.0, 4.0].map(|offset| {
            let k = (offset + h / 30.0) % 12.0;
            (lightness - chroma / 2.0 * (k - 3.0).min(9.0 - k).clamp(-1.0, 1.0)).clamp(0.0, 1.0)
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn selective_edits_preserve_neutrals_and_unselected_colors() {
        let mixer = MixerSettings {
            red: ColorMix {
                saturation: -100.0,
                ..Default::default()
            },
            ..Default::default()
        };
        assert_eq!(mixer.apply([0.8, 0.2, 0.2]), [0.5; 3]);
        for c in [[0.0; 3], [0.37; 3], [1.0; 3], [0.2, 0.8, 0.2]] {
            for (a, b) in mixer.apply(c).into_iter().zip(c) {
                assert!((a - b).abs() < 1e-6);
            }
        }
    }
    #[test]
    fn validation_defaults_and_red_wrap() {
        let mut mixer: MixerSettings = serde_json::from_str(r#"{"red":{"hue":100}}"#).unwrap();
        assert!(mixer.active());
        let c = mixer.apply([0.8, 0.2, 0.2]);
        assert!((c[0] - 0.8).abs() < 1e-6 && (c[1] - 0.5).abs() < 1e-6);
        mixer.red.hue = f32::NAN;
        assert!(mixer.validate().is_err());
        assert!(serde_json::from_str::<MixerSettings>(r#"{"cyan":{}}"#).is_err());
    }
}
