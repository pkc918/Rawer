use crate::effects::luminance;
use serde::{Deserialize, Serialize};
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase", deny_unknown_fields)]
pub struct DetailSettings {
    pub enabled: bool,
    pub sharpening_enabled: bool,
    pub noise_enabled: bool,
    pub sharpening: f32,
    pub radius: f32,
    pub detail: f32,
    pub masking: f32,
    pub luminance_noise: f32,
    pub luminance_detail: f32,
    pub luminance_contrast: f32,
    pub color_noise: f32,
    pub color_detail: f32,
    pub smoothness: f32,
}
impl Default for DetailSettings {
    fn default() -> Self {
        Self {
            enabled: true,
            sharpening_enabled: true,
            noise_enabled: true,
            sharpening: 0.0,
            radius: 1.0,
            detail: 25.0,
            masking: 0.0,
            luminance_noise: 0.0,
            luminance_detail: 50.0,
            luminance_contrast: 0.0,
            color_noise: 0.0,
            color_detail: 50.0,
            smoothness: 50.0,
        }
    }
}
impl DetailSettings {
    pub fn validate(&self) -> crate::Result<()> {
        for (v, min, max) in [
            (self.sharpening, 0.0, 150.0),
            (self.radius, 0.5, 3.0),
            (self.detail, 0.0, 100.0),
            (self.masking, 0.0, 100.0),
            (self.luminance_noise, 0.0, 100.0),
            (self.luminance_detail, 0.0, 100.0),
            (self.luminance_contrast, 0.0, 100.0),
            (self.color_noise, 0.0, 100.0),
            (self.color_detail, 0.0, 100.0),
            (self.smoothness, 0.0, 100.0),
        ] {
            if !v.is_finite() || !(min..=max).contains(&v) {
                return Err("无效的细节参数".into());
            }
        }
        Ok(())
    }
    pub fn noise(&self) -> bool {
        self.enabled && self.noise_enabled && (self.luminance_noise > 0.0 || self.color_noise > 0.0)
    }
    pub fn sharpening(&self) -> bool {
        self.enabled && self.sharpening_enabled && self.sharpening > 0.0
    }
    pub fn active(&self) -> bool {
        self.noise() || self.sharpening()
    }
}
fn index(x: isize, y: isize, w: usize, h: usize) -> usize {
    y.clamp(0, h as isize - 1) as usize * w + x.clamp(0, w as isize - 1) as usize
}
fn sample(data: &[[f32; 3]], w: usize, h: usize, x: f32, y: f32) -> [f32; 3] {
    let (x0, y0) = (x.floor() as isize, y.floor() as isize);
    let (fx, fy) = (x - x.floor(), y - y.floor());
    let a = data[index(x0, y0, w, h)];
    let b = data[index(x0 + 1, y0, w, h)];
    let c = data[index(x0, y0 + 1, w, h)];
    let d = data[index(x0 + 1, y0 + 1, w, h)];
    std::array::from_fn(|k| {
        (a[k] * (1.0 - fx) + b[k] * fx) * (1.0 - fy) + (c[k] * (1.0 - fx) + d[k] * fx) * fy
    })
}
pub fn edge_mask(edge: f32, masking: f32) -> f32 {
    if masking == 0.0 {
        return 1.0;
    }
    let t = ((edge - masking * 0.0015) / 0.04).clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}
/// Bounded stripe workspace; full-resolution export never allocates full RGB detail buffers.
pub(crate) fn rows(
    w: usize,
    h: usize,
    y0: usize,
    y1: usize,
    p: &DetailSettings,
    source: &impl Fn(usize) -> [f32; 3],
) -> Vec<[f32; 3]> {
    let top = y0.saturating_sub(8);
    let bottom = (y1 + 8).min(h);
    let height = bottom - top;
    let base: Vec<_> = (top * w..bottom * w).map(source).collect();
    let mut denoised = base.clone();
    if p.noise() {
        let sy = 0.008 + p.luminance_noise * 0.0012 * (1.0 - p.luminance_detail * 0.0085);
        let sc = 0.01 + p.color_noise * 0.0015 * (1.0 - p.color_detail * 0.008);
        let spatial = 0.65 + p.smoothness * 0.02;
        for y in 0..height {
            for x in 0..w {
                let i = y * w + x;
                let c = base[i];
                let cy = luminance(c);
                let (mut sum_y, mut wy_sum, mut wc_sum) = (0.0, 0.0, 0.0);
                let mut sum_c = [0.0; 3];
                for dy in -2..=2 {
                    for dx in -2..=2 {
                        let n = base[index(x as isize + dx, y as isize + dy, w, height)];
                        let ny = luminance(n);
                        let delta = ny - cy;
                        let dist: f32 = (0..3).map(|k| (n[k] - ny - (c[k] - cy)).powi(2)).sum();
                        let space = (dx * dx + dy * dy) as f32;
                        let wy = (-space / 2.0 - delta * delta / (2.0 * sy * sy)).exp();
                        let wc = (-space / (2.0 * spatial * spatial)
                            - delta * delta / 0.0288
                            - dist / (2.0 * sc * sc))
                            .exp();
                        sum_y += ny * wy;
                        wy_sum += wy;
                        wc_sum += wc;
                        for k in 0..3 {
                            sum_c[k] += (n[k] - ny) * wc;
                        }
                    }
                }
                let average = sum_y / wy_sum;
                let target = cy
                    + (average - cy) * p.luminance_noise / 100.0
                        * (1.0
                            - p.luminance_contrast / 100.0
                                * ((average - cy).abs() * 20.0).clamp(0.0, 1.0));
                denoised[i] = std::array::from_fn(|k| {
                    let chroma = c[k] - cy;
                    (target + chroma + (sum_c[k] / wc_sum - chroma) * p.color_noise / 100.0)
                        .clamp(0.0, 1.0)
                });
            }
        }
    }
    let mut out = Vec::with_capacity((y1 - y0) * w);
    for y in y0 - top..y1 - top {
        for x in 0..w {
            let c = denoised[y * w + x];
            if !p.sharpening() {
                out.push(c);
                continue;
            }
            let cy = luminance(c);
            let neighbor =
                |dx, dy| luminance(sample(&denoised, w, height, x as f32 + dx, y as f32 + dy));
            let (left, right, up, down) = (
                neighbor(-1.0, 0.0),
                neighbor(1.0, 0.0),
                neighbor(0.0, -1.0),
                neighbor(0.0, 1.0),
            );
            let mask = edge_mask((right - left).hypot(down - up) * 0.5, p.masking);
            let (mut sum, mut weights) = (0.0, 0.0);
            for dy in -2..=2 {
                for dx in -2..=2 {
                    let weight = (-(dx * dx + dy * dy) as f32 / 2.0).exp();
                    sum += neighbor(dx as f32 * p.radius, dy as f32 * p.radius) * weight;
                    weights += weight;
                }
            }
            let high = cy - sum / weights;
            let fine = (cy - (left + right + up + down) / 4.0) * 1.5;
            let delta = ((high * (1.0 - p.detail / 100.0) + fine * p.detail / 100.0)
                * p.sharpening
                / 100.0
                * 1.5
                * mask)
                .clamp(-0.15, 0.15);
            out.push(c.map(|v| (v + delta).clamp(0.0, 1.0)));
        }
    }
    out
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn flat_regions_and_legacy_defaults_are_stable() {
        let p = DetailSettings::default();
        assert!(!p.active());
        assert!(p.validate().is_ok());
        let p = DetailSettings {
            sharpening: 150.0,
            luminance_noise: 100.0,
            color_noise: 100.0,
            ..p
        };
        let result = rows(9, 9, 0, 9, &p, &|_| [0.3, 0.5, 0.7]);
        for c in result {
            for (v, reference) in c.into_iter().zip([0.3, 0.5, 0.7]) {
                assert!((v - reference).abs() < 1e-6);
            }
        }
    }
    #[test]
    fn crop_halo_matches_full_resolution_processing() {
        let p = DetailSettings {
            sharpening: 130.0,
            radius: 3.0,
            masking: 35.0,
            luminance_noise: 60.0,
            color_noise: 85.0,
            ..Default::default()
        };
        let source = |i: usize| {
            let x = i % 80;
            let y = i / 80;
            [
                (x % 17) as f32 / 16.0,
                (y % 11) as f32 / 10.0,
                ((x + y) % 13) as f32 / 12.0,
            ]
        };
        let whole = rows(80, 80, 0, 80, &p, &source);
        let crop = rows(40, 40, 0, 40, &p, &|i| {
            source((i / 40 + 20) * 80 + i % 40 + 20)
        });
        for y in 8..32 {
            for x in 8..32 {
                for k in 0..3 {
                    assert!((crop[y * 40 + x][k] - whole[(y + 20) * 80 + x + 20][k]).abs() < 1e-6);
                }
            }
        }
    }
    #[test]
    fn stripes_match_whole_image_and_noise_falls() {
        let p = DetailSettings {
            luminance_noise: 100.0,
            ..Default::default()
        };
        let source = |i: usize| [0.5 + if i.is_multiple_of(2) { 0.02 } else { -0.02 }; 3];
        let whole = rows(17, 100, 0, 100, &p, &source);
        let mut stripes = rows(17, 100, 0, 50, &p, &source);
        stripes.extend(rows(17, 100, 50, 100, &p, &source));
        assert_eq!(whole, stripes);
        assert!((whole[400][0] - 0.5).abs() < 0.02);
        assert_eq!(edge_mask(0.001, 100.0), 0.0);
        assert_eq!(edge_mask(0.3, 100.0), 1.0);
        assert!(
            DetailSettings {
                radius: f32::NAN,
                ..p
            }
            .validate()
            .is_err()
        );
    }
}
