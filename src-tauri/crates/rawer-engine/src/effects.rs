//! Display-referred effects. Equations and integer grain hash match preview.frag
//! and bitmap-effects.ts. Zero amounts preserve the previous v1 output exactly.
use crate::Adjustments;

pub(crate) fn luminance(c: [f32; 3]) -> f32 {
    0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
}

fn smooth(v: f32) -> f32 {
    let t = v.clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}
fn hash(x: u32, y: u32) -> f32 {
    let h = x.wrapping_mul(374761393) ^ y.wrapping_mul(668265263);
    let h = (h ^ (h >> 13)).wrapping_mul(1274126177);
    ((h ^ (h >> 16)) & 65535) as f32 / 65535.0 - 0.5
}
fn noise(x: f32, y: f32) -> f32 {
    let ix = x.floor() as u32;
    let iy = y.floor() as u32;
    let fx = smooth(x.fract());
    let fy = smooth(y.fract());
    let a = hash(ix, iy) * (1.0 - fx) + hash(ix + 1, iy) * fx;
    let b = hash(ix, iy + 1) * (1.0 - fx) + hash(ix + 1, iy + 1) * fx;
    a * (1.0 - fy) + b * fy
}

pub(crate) struct Effects<'a> {
    pub width: usize,
    pub height: usize,
    pub p: &'a Adjustments,
    /// Only spatial controls need this single-channel immutable buffer.
    pub luma: Option<Vec<f32>>,
}
impl Effects<'_> {
    fn average(&self, x: usize, y: usize, radius: isize) -> f32 {
        let mut sum = 0.0;
        let luma = self.luma.as_ref().unwrap();
        for dy in -1..=1 {
            for dx in -1..=1 {
                let sx = (x as isize + dx * radius).clamp(0, self.width as isize - 1) as usize;
                let sy = (y as isize + dy * radius).clamp(0, self.height as isize - 1) as usize;
                sum += luma[sy * self.width + sx];
            }
        }
        sum / 9.0
    }
    pub fn apply(&self, mut c: [f32; 3], x: usize, y: usize) -> [f32; 3] {
        let p = self.p;
        let short = self.width.min(self.height) as f32;
        if p.texture != 0.0 || p.clarity != 0.0 {
            let base_y = self.luma.as_ref().unwrap()[y * self.width + x];
            let mut detail = 0.0;
            if p.texture != 0.0 {
                detail += p.texture / 100.0
                    * (base_y - self.average(x, y, (short * 0.002).round().max(1.0) as isize));
            }
            if p.clarity != 0.0 {
                detail += p.clarity / 100.0
                    * (base_y - self.average(x, y, (short * 0.02).round().max(1.0) as isize))
                    * (4.0 * base_y * (1.0 - base_y));
            }
            c = c.map(|v| (v + detail.clamp(-0.25, 0.25)).clamp(0.0, 1.0));
        }
        if p.dehaze != 0.0 {
            let transmission = (-p.dehaze * 0.006).exp2();
            c = c.map(|v| ((v - 0.8 * (1.0 - transmission)) / transmission).clamp(0.0, 1.0));
        }
        if p.vignette != 0.0 {
            let nx = 2.0 * (x as f32 + 0.5) / self.width as f32 - 1.0;
            let ny = 2.0 * (y as f32 + 0.5) / self.height as f32 - 1.0;
            let amount = p.vignette / 100.0 * smooth((nx * nx + ny * ny - 0.15) / 1.25);
            c = c.map(|v| {
                if amount < 0.0 {
                    v * (amount * 1.5).exp2()
                } else {
                    v + (1.0 - v) * amount * 0.65
                }
            });
        }
        if p.grain != 0.0 {
            let cell = 0.65 + p.grain_size * 0.0335;
            let gx = (x as f32 + 0.5) * 1000.0 / short / cell;
            let gy = (y as f32 + 0.5) * 1000.0 / short / cell;
            let rough = p.grain_roughness / 100.0;
            let n = noise(gx, gy) * (1.0 - rough * 0.5)
                + noise(gx * 2.0 + 19.0, gy * 2.0 + 7.0) * rough * 0.5;
            let lum = luminance(c);
            let speckle = n * p.grain / 100.0
                * 0.12
                * (0.25 + 0.75 * (4.0 * lum * (1.0 - lum)).max(0.0).sqrt());
            c = c.map(|v| (v + speckle).clamp(0.0, 1.0));
        }
        c
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn neutral_and_dormant_grain_are_exact_and_grain_is_stable() {
        let p = Adjustments {
            grain_size: 90.0,
            grain_roughness: 80.0,
            ..Default::default()
        };
        let effects = Effects {
            width: 101,
            height: 101,
            p: &p,
            luma: None,
        };
        assert_eq!(effects.apply([0.2, 0.5, 0.8], 10, 20), [0.2, 0.5, 0.8]);
        let p = Adjustments {
            grain: 100.0,
            ..p.clone()
        };
        let effects = Effects { p: &p, ..effects };
        let first = effects.apply([0.5; 3], 10, 20);
        assert_eq!(first, effects.apply([0.5; 3], 10, 20));
        assert_ne!(first, [0.5; 3]);
        assert_eq!(first[0], first[1]);
    }

    #[test]
    fn spatial_detail_haze_and_vignette_have_opposite_directions() {
        for key in ["texture", "clarity", "dehaze", "vignette"] {
            let mut results = Vec::new();
            for amount in [-70.0, 70.0] {
                let mut p = Adjustments::default();
                match key {
                    "texture" => p.texture = amount,
                    "clarity" => p.clarity = amount,
                    "dehaze" => p.dehaze = amount,
                    _ => p.vignette = amount,
                }
                let mut luma = vec![0.3; 101 * 101];
                luma[0] = 0.5;
                let effects = Effects {
                    width: 101,
                    height: 101,
                    p: &p,
                    luma: Some(luma),
                };
                results.push(effects.apply([0.5; 3], 0, 0)[0]);
            }
            if key == "dehaze" {
                assert!(results[0] > 0.5 && results[1] < 0.5);
            } else {
                assert!(results[0] < 0.5 && results[1] > 0.5, "{key}: {results:?}");
            }
        }
    }
}
