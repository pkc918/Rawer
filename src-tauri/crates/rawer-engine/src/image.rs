use crate::Result;

pub const MAX_PIXELS: usize = 80_000_000;

/// Unbounded, scene-linear Rec.2020 RGB, D65, f32. No display gamma or tone curve.
#[derive(Debug)]
pub struct LinearImage {
    pub width: u32,
    pub height: u32,
    pub pixels: Vec<[f32; 3]>,
    pub white_balance: Option<crate::WhiteBalanceCalibration>,
}

impl LinearImage {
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
        })
    }

    /// Box average in linear light. Native service only caches this bounded preview.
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
        Ok(preview)
    }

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
        Ok(oriented)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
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
