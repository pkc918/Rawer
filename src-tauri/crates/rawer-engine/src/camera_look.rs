//! Camera-preview tone matching. Only a monotonic view curve is inferred from
//! the JPEG: sensor samples, dimensions, white balance and RAW headroom stay intact.
use crate::{LinearImage, color};
use serde::{Deserialize, Serialize};

const SIZE: usize = 4096;
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CameraLook {
    pub source: String,
    pub tone: Vec<f32>,
}
fn luma(c: [f32; 3]) -> f32 {
    c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722
}
fn quantile(sorted: &[f32], fraction: f32) -> f32 {
    let x = fraction * (sorted.len() - 1) as f32;
    let i = x.floor() as usize;
    sorted[i] + (sorted[(i + 1).min(sorted.len() - 1)] - sorted[i]) * x.fract()
}
impl CameraLook {
    pub fn from_preview(image: &LinearImage, reference: &image::DynamicImage) -> Option<Self> {
        let aspect = image.width as f32 / image.height as f32;
        let reference_aspect = reference.width() as f32 / reference.height() as f32;
        if reference.width().max(reference.height()) < 256
            || ((aspect / reference_aspect).ln().abs() > 0.03
                && (aspect * reference_aspect).ln().abs() > 0.03)
        {
            return None;
        }
        let analysis = image.preview(512).ok()?;
        let matrix = color::multiply(color::XYZ_TO_SRGB, color::REC2020_TO_XYZ);
        let source = analysis
            .pixels
            .iter()
            .map(|c| luma(crate::pipeline::display_with(*c, matrix)))
            .collect();
        let target = reference
            .thumbnail(512, 512)
            .to_rgb8()
            .pixels()
            .map(|c| luma(c.0.map(|v| v as f32 / 255.0)))
            .collect();
        Self::fit(source, target)
    }

    fn fit(mut source: Vec<f32>, mut target: Vec<f32>) -> Option<Self> {
        if source.len() < 256 || target.len() < 256 {
            return None;
        }
        source.sort_by(f32::total_cmp);
        target.sort_by(f32::total_cmp);
        if quantile(&source, 0.99) - quantile(&source, 0.01) < 0.01
            || quantile(&target, 0.99) - quantile(&target, 0.01) < 0.01
        {
            return None;
        }
        // Quantiles are insensitive to small preview crops and orientation.
        // Endpoints anchor true black/white. Duplicate source knots are merged.
        let mut points = vec![[0.0, 0.0]];
        for i in 1..256 {
            let q = i as f32 / 256.0;
            let x = quantile(&source, q);
            let y = quantile(&target, q);
            if x > points.last()?[0] + 1e-5 && x < 1.0 {
                points.push([x, y]);
            }
        }
        if points.len() < 16 {
            return None;
        }
        points.push([1.0, 1.0]);
        let mut j = 0;
        let tone = (0..SIZE)
            .map(|i| {
                let x = i as f32 / (SIZE - 1) as f32;
                while j + 2 < points.len() && x > points[j + 1][0] {
                    j += 1;
                }
                let a = points[j];
                let b = points[j + 1];
                (a[1] + (b[1] - a[1]) * ((x - a[0]) / (b[0] - a[0])).clamp(0.0, 1.0))
                    .clamp(0.0, 1.0)
            })
            .collect();
        Some(Self {
            source: "embedded-preview".into(),
            tone,
        })
    }

    pub fn apply(&self, c: [f32; 3]) -> [f32; 3] {
        let y = luma(c);
        if y <= 1e-10 {
            return c;
        }
        let x = y.clamp(0.0, 1.0) * (SIZE - 1) as f32;
        let i = x.floor() as usize;
        let target = self.tone[i] + (self.tone[(i + 1).min(SIZE - 1)] - self.tone[i]) * x.fract();
        c.map(|v| (v * target / y).clamp(0.0, 1.0))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn inferred_view_matches_reference_without_modifying_source() {
        let source: Vec<f32> = (0..4096).map(|i| i as f32 / 4095.0).collect();
        let target: Vec<f32> = source.iter().map(|v| v.sqrt()).collect();
        let look = CameraLook::fit(source.clone(), target).unwrap();
        assert_eq!(look.tone.len(), SIZE);
        assert!(look.tone.windows(2).all(|w| w[1] >= w[0]));
        assert_eq!(look.tone[0], 0.0);
        assert_eq!(look.tone[SIZE - 1], 1.0);
        for value in [0.01, 0.18, 0.5, 0.9] {
            assert!((look.apply([value; 3])[0] - value.sqrt()).abs() < 0.002);
        }
        assert_eq!(source[2048], 2048.0 / 4095.0);
        assert!(CameraLook::fit(vec![0.1; 500], vec![0.2; 500]).is_none());
    }
}
