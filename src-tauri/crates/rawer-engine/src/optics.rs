use crate::{LinearImage, Result};
use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct LensProfile {
    pub name: String,
    pub make: String,
    pub model: String,
    pub distortion: [f32; 3],
    pub vignette: [f32; 3],
    pub aberration: [f32; 2],
}
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase", deny_unknown_fields)]
pub struct OpticsSettings {
    pub enabled: bool,
    pub remove_aberration: bool,
    pub profile_enabled: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub profile: Option<LensProfile>,
    pub distortion_amount: f32,
    pub vignette_amount: f32,
    pub distortion: f32,
    pub vignette: f32,
    pub midpoint: f32,
    pub red: f32,
    pub blue: f32,
    pub constrain_crop: bool,
    pub purple_amount: f32,
    pub purple_hue: f32,
    pub purple_range: f32,
    pub green_amount: f32,
    pub green_hue: f32,
    pub green_range: f32,
}
impl Default for OpticsSettings {
    fn default() -> Self {
        Self {
            enabled: true,
            remove_aberration: false,
            profile_enabled: false,
            profile: None,
            distortion_amount: 100.0,
            vignette_amount: 100.0,
            distortion: 0.0,
            vignette: 0.0,
            midpoint: 50.0,
            red: 0.0,
            blue: 0.0,
            constrain_crop: true,
            purple_amount: 0.0,
            purple_hue: 275.0,
            purple_range: 30.0,
            green_amount: 0.0,
            green_hue: 120.0,
            green_range: 30.0,
        }
    }
}
impl OpticsSettings {
    pub fn validate(&self) -> Result<()> {
        for (value, min, max) in [
            (self.distortion_amount, 0.0, 200.0),
            (self.vignette_amount, 0.0, 200.0),
            (self.distortion, -100.0, 100.0),
            (self.vignette, -100.0, 100.0),
            (self.midpoint, 0.0, 100.0),
            (self.red, -100.0, 100.0),
            (self.blue, -100.0, 100.0),
            (self.purple_amount, 0.0, 100.0),
            (self.purple_hue, 180.0, 360.0),
            (self.purple_range, 10.0, 90.0),
            (self.green_amount, 0.0, 100.0),
            (self.green_hue, 30.0, 180.0),
            (self.green_range, 10.0, 90.0),
        ] {
            if !value.is_finite() || value < min || value > max {
                return Err("无效的光学校正参数".into());
            }
        }
        if self.profile_enabled && self.profile.is_none() {
            return Err("请先选择镜头配置".into());
        }
        if let Some(p) = &self.profile {
            if [&p.name, &p.make, &p.model]
                .iter()
                .any(|s| s.trim().is_empty() || s.chars().count() > 160)
                || p.distortion.iter().any(|v| !v.is_finite() || v.abs() > 0.5)
                || p.vignette.iter().any(|v| !v.is_finite() || v.abs() > 2.0)
                || p.aberration
                    .iter()
                    .any(|v| !v.is_finite() || v.abs() > 0.01)
            {
                return Err("无效的镜头配置".into());
            }
        }
        Ok(())
    }
    pub fn active(&self) -> bool {
        self.enabled
            && (self.remove_aberration
                || self.profile_enabled
                || self.distortion != 0.0
                || self.vignette != 0.0
                || self.red != 0.0
                || self.blue != 0.0
                || self.purple_amount != 0.0
                || self.green_amount != 0.0)
    }
    pub fn defringe(&self, c: [f32; 3], edge: f32) -> [f32; 3] {
        let hi = c.into_iter().fold(f32::NEG_INFINITY, f32::max);
        let lo = c.into_iter().fold(f32::INFINITY, f32::min);
        let d = hi - lo;
        if d < 1e-7 || edge == 0.0 || (self.purple_amount == 0.0 && self.green_amount == 0.0) {
            return c;
        }
        let hue = ((if hi == c[0] {
            (c[1] - c[2]) / d
        } else if hi == c[1] {
            (c[2] - c[0]) / d + 2.0
        } else {
            (c[0] - c[1]) / d + 4.0
        }) * 60.0
            + 360.0)
            % 360.0;
        let weight = |center: f32, range: f32| {
            let diff = (hue - center).abs();
            1.0 - smooth(range * 0.5, range, diff.min(360.0 - diff))
        };
        let strength = (weight(self.purple_hue, self.purple_range) * self.purple_amount)
            .max(weight(self.green_hue, self.green_range) * self.green_amount)
            / 100.0
            * edge;
        let luma = crate::effects::luminance(c);
        c.map(|v| v + (luma - v) * strength)
    }
}
fn smooth(a: f32, b: f32, v: f32) -> f32 {
    let t = ((v - a) / (b - a)).clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}
fn sample(image: &LinearImage, x: f32, y: f32, c: usize) -> f32 {
    let x = x.clamp(0.0, image.width as f32 - 1.0);
    let y = y.clamp(0.0, image.height as f32 - 1.0);
    let ix = x.floor() as usize;
    let iy = y.floor() as usize;
    let fx = x - ix as f32;
    let fy = y - iy as f32;
    let w = image.width as usize;
    let h = image.height as usize;
    let a = image.pixels[iy * w + ix][c];
    let b = image.pixels[iy * w + (ix + 1).min(w - 1)][c];
    let cc = image.pixels[(iy + 1).min(h - 1) * w + ix][c];
    let d = image.pixels[(iy + 1).min(h - 1) * w + (ix + 1).min(w - 1)][c];
    (a * (1.0 - fx) + b * fx) * (1.0 - fy) + (cc * (1.0 - fx) + d * fx) * fy
}
/// Same conservative normalized-edge search as the browser preview.
pub fn estimate_aberration(image: &LinearImage) -> [f32; 2] {
    let w = image.width as f32;
    let h = image.height as f32;
    let step = (w.max(h) / 96.0).max(1.0);
    let delta = (w.max(h) / 512.0).max(1.0);
    let feature = |x: f32, y: f32, dx: f32, dy: f32, c: usize| {
        let a = sample(image, x - dx, y - dy, c);
        let b = sample(image, x + dx, y + dy, c);
        (sample(image, x, y, c) - (a + b) * 0.5) / (b - a).abs().max(0.01)
    };
    let mut points = Vec::new();
    let mut y = delta * 2.0;
    while y < h - delta * 2.0 {
        let mut x = delta * 2.0;
        while x < w - delta * 2.0 {
            if (2.0 * x / w - 1.0).hypot(2.0 * y / h - 1.0) >= 0.35 {
                let gx = (sample(image, x + delta, y, 1) - sample(image, x - delta, y, 1)).abs();
                let gy = (sample(image, x, y + delta, 1) - sample(image, x, y - delta, 1)).abs();
                if gx.max(gy) >= 0.06 {
                    let (dx, dy) = if gx >= gy { (delta, 0.0) } else { (0.0, delta) };
                    points.push((x, y, dx, dy, feature(x, y, dx, dy, 1)));
                }
            }
            x += step;
        }
        y += step;
    }
    if points.len() < 24 {
        return [0.0; 2];
    }
    [0, 2].map(|c| {
        let cost = |scale: f32| {
            points
                .iter()
                .map(|&(x, y, dx, dy, target)| {
                    let x = (x + 0.5 - w * 0.5) * (1.0 + scale) + w * 0.5 - 0.5;
                    let y = (y + 0.5 - h * 0.5) * (1.0 + scale) + h * 0.5 - 0.5;
                    (feature(x, y, dx * (1.0 + scale), dy * (1.0 + scale), c) - target)
                        .powi(2)
                        .min(0.5)
                })
                .sum::<f32>()
        };
        let baseline = cost(0.0);
        let mut best = baseline;
        let mut result = 0.0;
        for i in -10..=10 {
            let v = i as f32 * 0.0005;
            let score = cost(v);
            if score < best {
                best = score;
                result = v;
            }
        }
        if best < baseline * 0.95 { result } else { 0.0 }
    })
}
pub struct Optics<'a> {
    pub p: &'a OpticsSettings,
    image: &'a LinearImage,
    k: [f32; 3],
    v: [f32; 3],
    ca: [f32; 2],
    zoom: f32,
}
impl<'a> Optics<'a> {
    pub fn new(p: &'a OpticsSettings, image: &'a LinearImage) -> Self {
        let profile = p.profile.as_ref().filter(|_| p.profile_enabled);
        let k = std::array::from_fn(|i| {
            profile.map_or(0.0, |p| p.distortion[i]) * p.distortion_amount / 100.0
                - if i == 0 { p.distortion * 0.003 } else { 0.0 }
        });
        let v = std::array::from_fn(|i| {
            profile.map_or(0.0, |p| p.vignette[i]) * p.vignette_amount / 100.0
        });
        let auto = if p.remove_aberration {
            estimate_aberration(image)
        } else {
            [0.0; 2]
        };
        let ca = [p.red, p.blue].map(|n| n * 0.00005);
        let ca = std::array::from_fn(|i| {
            ca[i]
                + if auto[i] != 0.0 {
                    auto[i]
                } else {
                    profile.map_or(0.0, |p| p.aberration[i])
                }
        });
        let zoom = if p.constrain_crop {
            (1.0 + k.iter().map(|v| v.max(0.0)).sum::<f32>()) * (1.0 + ca[0].max(ca[1]).max(0.0))
        } else {
            1.0
        };
        Self {
            p,
            image,
            k,
            v,
            ca,
            zoom,
        }
    }
    pub fn pixel(&self, index: usize) -> ([f32; 3], f32) {
        let w = self.image.width as f32;
        let h = self.image.height as f32;
        let x = (index % self.image.width as usize) as f32;
        let y = (index / self.image.width as usize) as f32;
        let nx = (2.0 * (x + 0.5) / w - 1.0) / self.zoom;
        let ny = (2.0 * (y + 0.5) / h - 1.0) / self.zoom;
        let r2 = (nx * nx + ny * ny) * 0.5;
        let scale = (1.0 + r2 * (self.k[0] + r2 * (self.k[1] + r2 * self.k[2]))).clamp(0.1, 4.0);
        let sx = (nx * scale + 1.0) * w * 0.5 - 0.5;
        let sy = (ny * scale + 1.0) * h * 0.5 - 0.5;
        if sx < -0.5 || sy < -0.5 || sx > w - 0.5 || sy > h - 0.5 {
            return ([0.0; 3], 0.0);
        }
        let ev = r2 * (self.v[0] + r2 * (self.v[1] + r2 * self.v[2]))
            + self.p.vignette * 0.02 * smooth(self.p.midpoint * 0.009, 1.0, r2);
        let gain = ev.clamp(-4.0, 4.0).exp2();
        let c = std::array::from_fn(|channel| {
            let factor = 1.0
                + if channel == 0 {
                    self.ca[0]
                } else if channel == 2 {
                    self.ca[1]
                } else {
                    0.0
                };
            sample(
                self.image,
                (nx * scale * factor + 1.0) * w * 0.5 - 0.5,
                (ny * scale * factor + 1.0) * h * 0.5 - 0.5,
                channel,
            ) * gain
        });
        let edge = if self.p.purple_amount != 0.0 || self.p.green_amount != 0.0 {
            ((sample(self.image, sx + 1.0, sy, 1) - sample(self.image, sx - 1.0, sy, 1)).abs()
                + (sample(self.image, sx, sy + 1.0, 1) - sample(self.image, sx, sy - 1.0, 1)).abs())
            .mul_add(2.0, 0.0)
            .clamp(0.0, 1.0)
        } else {
            0.0
        };
        (c, edge)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn defaults_disabled_and_invalid_settings() {
        let p = OpticsSettings::default();
        assert!(!p.active());
        assert!(p.validate().is_ok());
        let disabled = OpticsSettings {
            enabled: false,
            distortion: 100.0,
            remove_aberration: true,
            ..p.clone()
        };
        assert!(!disabled.active());
        let image = LinearImage::new(3, 3, vec![[0.18; 3]; 9]).unwrap();
        for i in 0..9 {
            for value in Optics::new(&p, &image).pixel(i).0 {
                assert!((value - 0.18).abs() < 1e-6);
            }
        }
        for bad in [
            OpticsSettings {
                distortion: 101.0,
                ..p.clone()
            },
            OpticsSettings {
                red: f32::NAN,
                ..p.clone()
            },
            OpticsSettings {
                profile_enabled: true,
                ..p
            },
        ] {
            assert!(bad.validate().is_err());
        }
    }
    #[test]
    fn linear_vignette_compensation_and_crop_constraints() {
        let image = LinearImage::new(31, 21, vec![[0.18; 3]; 31 * 21]).unwrap();
        let p = OpticsSettings {
            vignette: 100.0,
            ..Default::default()
        };
        let optics = Optics::new(&p, &image);
        assert!(optics.pixel(0).0[0] > 0.4);
        assert!((optics.pixel(10 * 31 + 15).0[0] - 0.18).abs() < 1e-6);
        let p = OpticsSettings {
            distortion: -100.0,
            red: 100.0,
            ..Default::default()
        };
        let optics = Optics::new(&p, &image);
        for i in 0..31 * 21 {
            for value in optics.pixel(i).0 {
                assert!((value - 0.18).abs() < 1e-6);
            }
        }
        let p = OpticsSettings {
            constrain_crop: false,
            ..p
        };
        assert_eq!(Optics::new(&p, &image).pixel(0).0, [0.0; 3]);
    }
    #[test]
    fn automatic_ca_finds_radial_offsets_and_requires_evidence() {
        let w = 320;
        let h = 240;
        let signal = |x: f32, y: f32| 0.5 + 0.35 * (x * 0.4).sin() * (y * 0.11).cos();
        let pixels = (0..w * h)
            .map(|i| {
                std::array::from_fn(|c| {
                    let scale = if c == 0 {
                        1.003
                    } else if c == 2 {
                        0.997
                    } else {
                        1.0
                    };
                    signal(
                        ((i % w) as f32 + 0.5 - w as f32 / 2.0) / scale + w as f32 / 2.0 - 0.5,
                        ((i / w) as f32 + 0.5 - h as f32 / 2.0) / scale + h as f32 / 2.0 - 0.5,
                    )
                })
            })
            .collect();
        let image = LinearImage::new(w as u32, h as u32, pixels).unwrap();
        let ca = estimate_aberration(&image);
        assert!((ca[0] - 0.003).abs() < 0.0006, "{ca:?}");
        assert!((ca[1] + 0.003).abs() < 0.0006, "{ca:?}");
        let settings = OpticsSettings {
            remove_aberration: true,
            profile_enabled: true,
            profile: Some(LensProfile {
                name: "Calibration".into(),
                make: "Example".into(),
                model: "24mm".into(),
                distortion: [0.0; 3],
                vignette: [0.0; 3],
                aberration: [0.001, -0.001],
            }),
            ..Default::default()
        };
        assert_eq!(
            Optics::new(&settings, &image).ca,
            ca,
            "image and profile CA must not be added twice"
        );
        assert_eq!(
            estimate_aberration(&LinearImage::new(40, 30, vec![[0.5; 3]; 1200]).unwrap()),
            [0.0; 2]
        );
    }
    #[test]
    fn defringe_protects_non_edges_and_neutral_pixels() {
        let p = OpticsSettings {
            purple_amount: 100.0,
            purple_hue: 300.0,
            ..Default::default()
        };
        assert_eq!(p.defringe([0.8, 0.1, 0.8], 0.0), [0.8, 0.1, 0.8]);
        let c = p.defringe([0.8, 0.1, 0.8], 1.0);
        assert!((c[0] - c[1]).abs() < 1e-6);
        assert_eq!(p.defringe([1.0, 0.0, 0.0], 1.0), [1.0, 0.0, 0.0]);
    }
}
