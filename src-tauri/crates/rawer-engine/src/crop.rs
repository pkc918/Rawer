use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CropSettings {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    pub angle: f64,
    pub aspect: Option<f64>,
    pub locked: bool,
}
impl CropSettings {
    pub fn validate(&self) -> crate::Result<()> {
        if ![self.x, self.y, self.width, self.height, self.angle]
            .iter()
            .all(|v| v.is_finite())
            || self.x < 0.0
            || self.y < 0.0
            || self.width <= 0.0
            || self.height <= 0.0
            || self.x + self.width > 1.0 + 1e-7
            || self.y + self.height > 1.0 + 1e-7
            || self.angle.abs() > 180.0
            || self.aspect.is_some_and(|v| !v.is_finite() || v <= 0.0)
        {
            return Err("裁剪参数无效".into());
        }
        Ok(())
    }
}

impl CropSettings {
    /// Inverse rotation maps normalized output locations into the developed source.
    pub fn source_point(&self, x: f64, y: f64, width: u32, height: u32) -> (f64, f64) {
        let (s, c) = self.angle.to_radians().sin_cos();
        let dx = (x - 0.5) * width as f64;
        let dy = (y - 0.5) * height as f64;
        (
            0.5 + (c * dx + s * dy) / width as f64,
            0.5 + (-s * dx + c * dy) / height as f64,
        )
    }
    pub fn validate_bounds(&self, width: u32, height: u32) -> crate::Result<()> {
        self.validate()?;
        for x in [self.x, self.x + self.width] {
            for y in [self.y, self.y + self.height] {
                let (sx, sy) = self.source_point(x, y, width, height);
                if !(-1e-7..=1.0 + 1e-7).contains(&sx) || !(-1e-7..=1.0 + 1e-7).contains(&sy) {
                    return Err("旋转后的裁剪区域超出图片边界".into());
                }
            }
        }
        Ok(())
    }
    /// Bilinear interpolation in display space, keeping 16-bit precision until PNG encoding.
    pub fn sample(
        &self,
        pixels: &[[u16; 3]],
        width: u32,
        height: u32,
        x: u32,
        y: u32,
        output_width: u32,
        output_height: u32,
    ) -> [f32; 3] {
        let (sx, sy) = self.source_point(
            self.x + (x as f64 + 0.5) * self.width / output_width as f64,
            self.y + (y as f64 + 0.5) * self.height / output_height as f64,
            width,
            height,
        );
        let sx = (sx * width as f64 - 0.5).clamp(0.0, width.saturating_sub(1) as f64);
        let sy = (sy * height as f64 - 0.5).clamp(0.0, height.saturating_sub(1) as f64);
        let x0 = sx.floor() as u32;
        let x1 = (x0 + 1).min(width - 1);
        let y0 = sy.floor() as u32;
        let y1 = (y0 + 1).min(height - 1);
        let tx = (sx - x0 as f64) as f32;
        let ty = (sy - y0 as f64) as f32;
        std::array::from_fn(|ch| {
            let p = |x: u32, y: u32| pixels[(y * width + x) as usize][ch] as f32 / 65535.0;
            (p(x0, y0) * (1.0 - tx) + p(x1, y0) * tx) * (1.0 - ty)
                + (p(x0, y1) * (1.0 - tx) + p(x1, y1) * tx) * ty
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn validates_rotated_bounds_and_preserves_coordinate_direction() {
        let mut crop = CropSettings {
            x: 0.25,
            y: 0.25,
            width: 0.5,
            height: 0.5,
            angle: 30.0,
            aspect: Some(1.0),
            locked: true,
        };
        crop.validate_bounds(9, 9).unwrap();
        let pixels: Vec<[u16; 3]> = (0..81)
            .map(|i| {
                [
                    (((i % 9) as f64 + 0.5) / 9.0 * 65535.0).round() as u16,
                    (((i / 9) as f64 + 0.5) / 9.0 * 65535.0).round() as u16,
                    32768,
                ]
            })
            .collect();
        let pixel = crop.sample(&pixels, 9, 9, 0, 2, 5, 5);
        assert!((pixel[0] - 0.32679492).abs() < 0.00002);
        assert!((pixel[1] - 0.6).abs() < 0.00002);
        assert!((pixel[2] - 0.5).abs() < 0.00002);
        crop.x = 0.0;
        crop.y = 0.0;
        crop.width = 1.0;
        crop.height = 1.0;
        assert!(crop.validate_bounds(9, 9).is_err());
        crop.angle = f64::NAN;
        assert!(crop.validate().is_err());
    }
}
