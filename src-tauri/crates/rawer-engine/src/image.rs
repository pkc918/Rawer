use crate::Result;

pub const MAX_PIXELS: usize = 80_000_000;

/// Unbounded linear Rec.2020 RGB, D65, f32. Normally scene-referred; when
/// system_rendered is true it contains the native RAW view in linear light.
#[derive(Debug)]
pub struct LinearImage {
    pub width: u32,
    pub height: u32,
    pub pixels: Vec<[f32; 3]>,
    /// Source values copied from rawer-raw before development.
    pub raw_parameters: Option<crate::RawParameters>,
    pub white_balance: Option<crate::WhiteBalanceInput>,
    /// The source-level PhotoCraft rendering (white balance, baseline EV and camera look) is baked in.
    pub base_developed: bool,
    /// The system RAW view has already been applied. Primary adjustments must
    /// be re-rendered from the sensor-backed session, not applied a second time.
    pub system_rendered: bool,
}

impl LinearImage {
    /// Append original f32 samples without resampling, clipping or quantization.
    /// This loop lives in the optimized pixel engine, including in debug builds.
    pub fn append_rgb_f32_le(&self, bytes: &mut Vec<u8>) {
        bytes.reserve(self.pixels.len() * 12);
        for pixel in &self.pixels {
            for value in pixel {
                bytes.extend_from_slice(&value.to_le_bytes());
            }
        }
    }

    pub fn new(width: u32, height: u32, pixels: Vec<[f32; 3]>) -> Result<Self> {
        let count = (width as usize)
            .checked_mul(height as usize)
            .ok_or("图片尺寸溢出")?;
        if count == 0 || count > MAX_PIXELS || pixels.len() != count {
            return Err("无效或过大的图片尺寸（最多 8000 万像素）".into());
        }
        if pixels.iter().flatten().any(|v| !v.is_finite()) {
            return Err("显影产生了无效像素".into());
        }
        Ok(Self {
            width,
            height,
            pixels,
            white_balance: None,
            raw_parameters: None,
            system_rendered: false,
            base_developed: false,
        })
    }

    /// Box average in linear light. Used for the bounded overview preview.
    pub fn preview(&self, max_edge: u32) -> Result<Self> {
        if max_edge == 0 {
            return Err("预览尺寸不能为零".into());
        }
        let factor = (max_edge as f64 / self.width.max(self.height) as f64).min(1.0);
        let w = (self.width as f64 * factor).round().max(1.0) as u32;
        let h = (self.height as f64 * factor).round().max(1.0) as u32;
        let mut out = Vec::with_capacity((w * h) as usize);
        for y in 0..h {
            let y0 = y as u64 * self.height as u64 / h as u64;
            let y1 = ((y + 1) as u64 * self.height as u64 / h as u64).max(y0 + 1);
            for x in 0..w {
                let x0 = x as u64 * self.width as u64 / w as u64;
                let x1 = ((x + 1) as u64 * self.width as u64 / w as u64).max(x0 + 1);
                let mut sum = [0.0f64; 3];
                for sy in y0..y1 {
                    for sx in x0..x1 {
                        let p = self.pixels[(sy * self.width as u64 + sx) as usize];
                        for k in 0..3 {
                            sum[k] += p[k] as f64;
                        }
                    }
                }
                let n = ((x1 - x0) * (y1 - y0)) as f64;
                out.push(sum.map(|v| (v / n) as f32));
            }
        }
        let mut preview = Self::new(w, h, out)?;
        preview.white_balance = self.white_balance.clone();
        preview.raw_parameters = self.raw_parameters.clone();
        preview.system_rendered = self.system_rendered;
        preview.base_developed = self.base_developed;
        Ok(preview)
    }

    /// Native-resolution crop, after orientation. No resampling or extra full-image clone.
    pub fn region(
        &self,
        center_x: f64,
        center_y: f64,
        width: u32,
        height: u32,
    ) -> Result<(Self, u32, u32)> {
        if !center_x.is_finite()
            || !center_y.is_finite()
            || !(0.0..=1.0).contains(&center_x)
            || !(0.0..=1.0).contains(&center_y)
            || width == 0
            || height == 0
            || width > 1024
            || height > 1024
        {
            return Err("无效的原尺寸预览区域".into());
        }
        let w = width.min(self.width);
        let h = height.min(self.height);
        let x = (center_x * self.width as f64 - w as f64 / 2.0)
            .round()
            .clamp(0.0, (self.width - w) as f64) as u32;
        let y = (center_y * self.height as f64 - h as f64 / 2.0)
            .round()
            .clamp(0.0, (self.height - h) as f64) as u32;
        let mut pixels = Vec::with_capacity((w * h) as usize);
        for row in y..y + h {
            let start = (row * self.width + x) as usize;
            pixels.extend_from_slice(&self.pixels[start..start + w as usize]);
        }
        let mut image = Self::new(w, h, pixels)?;
        image.white_balance = self.white_balance.clone();
        image.raw_parameters = self.raw_parameters.clone();
        image.system_rendered = self.system_rendered;
        image.base_developed = self.base_developed;
        Ok((image, x, y))
    }

    #[cfg(any(test, all(target_os = "macos", feature = "apple-raw-reference")))]
    pub(crate) fn orient(self, orientation: u16) -> Result<Self> {
        if !(2..=8).contains(&orientation) {
            return Ok(self);
        }
        let (w, h) = (self.width, self.height);
        let swap = orientation >= 5;
        let (ow, oh) = if swap { (h, w) } else { (w, h) };
        let mut out = vec![[0.0; 3]; self.pixels.len()];
        for y in 0..h {
            for x in 0..w {
                let (dx, dy) = match orientation {
                    2 => (w - 1 - x, y),
                    3 => (w - 1 - x, h - 1 - y),
                    4 => (x, h - 1 - y),
                    5 => (y, x),
                    6 => (h - 1 - y, x),
                    7 => (h - 1 - y, w - 1 - x),
                    8 => (y, w - 1 - x),
                    _ => unreachable!(),
                };
                out[(dy * ow + dx) as usize] = self.pixels[(y * w + x) as usize];
            }
        }
        let mut oriented = Self::new(ow, oh, out)?;
        oriented.white_balance = self.white_balance;
        oriented.raw_parameters = self.raw_parameters;
        oriented.system_rendered = self.system_rendered;
        oriented.base_developed = self.base_developed;
        Ok(oriented)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn detail_regions_keep_original_pixels_and_validate_bounds() {
        let image = LinearImage::new(5, 4, (0..20).map(|i| [i as f32; 3]).collect()).unwrap();
        let (crop, x, y) = image.region(1.0, 1.0, 2, 2).unwrap();
        assert_eq!((x, y), (3, 2));
        assert_eq!(
            crop.pixels,
            vec![[13.0; 3], [14.0; 3], [18.0; 3], [19.0; 3]]
        );
        assert!(image.region(f64::NAN, 0.5, 2, 2).is_err());
        assert!(image.region(0.5, 0.5, 1025, 2).is_err());
    }
    #[test]
    fn previews_average_linear_data_and_orientation_is_lossless() {
        let p = vec![[0.0; 3], [2.0; 3], [4.0; 3], [6.0; 3]];
        let img = LinearImage::new(2, 2, p.clone()).unwrap();
        assert_eq!(img.preview(1).unwrap().pixels, vec![[3.0; 3]]);
        let turned = img.orient(6).unwrap().orient(8).unwrap();
        assert_eq!(turned.pixels, p);
        assert!(LinearImage::new(1, 1, vec![[f32::NAN; 3]]).is_err());
        assert!(LinearImage::new(u32::MAX, u32::MAX, vec![]).is_err());
    }
}
