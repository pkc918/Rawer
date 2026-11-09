//! Display-linear aperture gather. Manual/imported depth, not AI depth estimation.
use serde::{Deserialize, Serialize};
use std::f32::consts::PI;

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DepthPoint {
    pub x: f32,
    pub y: f32,
}
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DepthStroke {
    pub mode: String,
    pub size: f32,
    pub feather: f32,
    pub points: Vec<DepthPoint>,
}
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DepthMap {
    pub width: usize,
    pub height: usize,
    pub values: Vec<f32>,
}
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase", deny_unknown_fields)]
pub struct LensBlurSettings {
    pub enabled: bool,
    pub amount: f32,
    pub source: String,
    pub center_x: f32,
    pub center_y: f32,
    pub angle: f32,
    pub focus_near: f32,
    pub focus_far: f32,
    pub transition: f32,
    pub shape: String,
    pub rotation: f32,
    pub boost: f32,
    pub threshold: f32,
    pub cat_eye: f32,
    pub invert: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub depth_map: Option<DepthMap>,
    pub strokes: Vec<DepthStroke>,
}
impl Default for LensBlurSettings {
    fn default() -> Self {
        Self {
            enabled: false,
            amount: 35.0,
            source: "radial".into(),
            center_x: 50.0,
            center_y: 50.0,
            angle: 0.0,
            focus_near: 0.0,
            focus_far: 20.0,
            transition: 35.0,
            shape: "circle".into(),
            rotation: 0.0,
            boost: 0.0,
            threshold: 75.0,
            cat_eye: 0.0,
            invert: false,
            depth_map: None,
            strokes: vec![],
        }
    }
}
fn smooth(a: f32, b: f32, value: f32) -> f32 {
    let t = ((value - a) / (b - a).max(1e-6)).clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}
fn decode(v: f32) -> f32 {
    if v <= 0.04045 {
        v / 12.92
    } else {
        ((v + 0.055) / 1.055).powf(2.4)
    }
}
fn encode(v: f32) -> f32 {
    if v <= 0.0031308 {
        v * 12.92
    } else {
        1.055 * v.max(0.0).powf(1.0 / 2.4) - 0.055
    }
}
fn refine_depth(depth: f32, coverage: f32, mode: &str, near: f32, far: f32) -> f32 {
    let near = near / 100.0;
    let far = far / 100.0;
    if mode == "focus" {
        return depth + ((near + far) / 2.0 - depth) * coverage;
    }
    if near == 0.0 && far == 1.0 {
        return depth;
    }
    let target = if near == 0.0 {
        1.0
    } else if far == 1.0 || depth < (near + far) / 2.0 {
        0.0
    } else {
        1.0
    };
    depth + (target - depth) * coverage
}
impl LensBlurSettings {
    pub fn active(&self) -> bool {
        self.enabled && self.amount > 0.0
    }
    pub fn validate(&self) -> crate::Result<()> {
        for v in [
            self.amount,
            self.center_x,
            self.center_y,
            self.focus_near,
            self.focus_far,
            self.transition,
            self.boost,
            self.threshold,
            self.cat_eye,
        ] {
            if !v.is_finite() || !(0.0..=100.0).contains(&v) {
                return Err("镜头模糊参数必须在 0 到 100 之间".into());
            }
        }
        for v in [self.angle, self.rotation] {
            if !v.is_finite() || !(-180.0..=180.0).contains(&v) {
                return Err("镜头模糊角度无效".into());
            }
        }
        if self.focus_near >= self.focus_far
            || !["radial", "linear", "map"].contains(&self.source.as_str())
            || !["circle", "bubble", "pentagon", "ring", "anamorphic"]
                .contains(&self.shape.as_str())
        {
            return Err("镜头模糊深度范围或形状无效".into());
        }
        if self.source == "map" && self.depth_map.is_none() {
            return Err("请先导入深度图".into());
        }
        if let Some(map) = &self.depth_map {
            if !(1..=256).contains(&map.width)
                || !(1..=256).contains(&map.height)
                || map.values.len() != map.width * map.height
                || map
                    .values
                    .iter()
                    .any(|v| !v.is_finite() || !(0.0..=1.0).contains(v))
            {
                return Err("无效的镜头模糊深度图".into());
            }
        }
        if self.strokes.len() > 64 {
            return Err("最多保留 64 笔深度修正".into());
        }
        for s in &self.strokes {
            if !["focus", "blur"].contains(&s.mode.as_str())
                || !s.size.is_finite()
                || !(1.0..=100.0).contains(&s.size)
                || !s.feather.is_finite()
                || !(0.0..=100.0).contains(&s.feather)
                || s.points.is_empty()
                || s.points.len() > 256
                || s.points.iter().any(|p| {
                    !p.x.is_finite()
                        || !p.y.is_finite()
                        || !(0.0..=1.0).contains(&p.x)
                        || !(0.0..=1.0).contains(&p.y)
                })
            {
                return Err("无效的深度修正笔画".into());
            }
        }
        Ok(())
    }
    fn depth(&self, x: f32, y: f32, aspect: f32) -> f32 {
        let depth = if self.source == "map" {
            let m = self.depth_map.as_ref().unwrap();
            sample(&m.values, m.width, m.height, x, y)
        } else {
            let dx = (x - self.center_x / 100.0) * aspect.max(1.0);
            let dy = (y - self.center_y / 100.0) * (1.0 / aspect).max(1.0);
            let a = self.angle * PI / 180.0;
            if self.source == "linear" {
                (0.5 + dx * a.sin() - dy * a.cos()).clamp(0.0, 1.0)
            } else {
                (dx.hypot(dy) * 2.0).clamp(0.0, 1.0)
            }
        };
        if self.invert { 1.0 - depth } else { depth }
    }
    fn defocus(&self, d: f32) -> f32 {
        smooth(
            0.0,
            (self.transition / 100.0).max(0.01),
            (self.focus_near / 100.0 - d)
                .max(d - self.focus_far / 100.0)
                .max(0.0),
        )
    }
}
fn sample(values: &[f32], width: usize, height: usize, x: f32, y: f32) -> f32 {
    let px = (x * width as f32 - 0.5).clamp(0.0, (width - 1) as f32);
    let py = (y * height as f32 - 0.5).clamp(0.0, (height - 1) as f32);
    let ix = px.floor() as usize;
    let iy = py.floor() as usize;
    let fx = px - ix as f32;
    let fy = py - iy as f32;
    let nx = (ix + 1).min(width - 1);
    let ny = (iy + 1).min(height - 1);
    (values[iy * width + ix] * (1.0 - fx) + values[iy * width + nx] * fx) * (1.0 - fy)
        + (values[ny * width + ix] * (1.0 - fx) + values[ny * width + nx] * fx) * fy
}
fn depth_grid(p: &LensBlurSettings, aspect: f32) -> (usize, usize, Vec<f32>) {
    let w = (256.0 * aspect.min(1.0)).round().max(1.0) as usize;
    let h = (256.0 * (1.0 / aspect).min(1.0)).round().max(1.0) as usize;
    let mut values: Vec<_> = (0..w * h)
        .map(|i| {
            p.depth(
                (i % w) as f32 / w as f32 + 0.5 / w as f32,
                (i / w) as f32 / h as f32 + 0.5 / h as f32,
                aspect,
            )
        })
        .collect();
    let sx = aspect.max(1.0);
    let sy = (1.0 / aspect).max(1.0);
    for stroke in &p.strokes {
        let mut mask = vec![0.0f32; w * h];
        let r = stroke.size / 200.0;
        for (index, point) in stroke.points.iter().enumerate() {
            let previous = &stroke.points[index.saturating_sub(1)];
            let dx = (point.x - previous.x) * sx;
            let dy = (point.y - previous.y) * sy;
            let length_squared = dx * dx + dy * dy;
            let x0 = ((point.x.min(previous.x) - r / sx) * w as f32)
                .floor()
                .max(0.0) as usize;
            let x1 = (((point.x.max(previous.x) + r / sx) * w as f32).ceil() as usize).min(w - 1);
            let y0 = ((point.y.min(previous.y) - r / sy) * h as f32)
                .floor()
                .max(0.0) as usize;
            let y1 = (((point.y.max(previous.y) + r / sy) * h as f32).ceil() as usize).min(h - 1);
            for y in y0..=y1 {
                for x in x0..=x1 {
                    let vx = ((x as f32 + 0.5) / w as f32 - previous.x) * sx;
                    let vy = ((y as f32 + 0.5) / h as f32 - previous.y) * sy;
                    let t = if length_squared > 0.0 {
                        ((vx * dx + vy * dy) / length_squared).clamp(0.0, 1.0)
                    } else {
                        0.0
                    };
                    let distance = (vx - dx * t).hypot(vy - dy * t) / r;
                    mask[y * w + x] = mask[y * w + x]
                        .max(1.0 - smooth(1.0 - stroke.feather / 100.0, 1.0, distance));
                }
            }
        }
        for (v, m) in values.iter_mut().zip(mask) {
            if m > 0.0 {
                *v = refine_depth(*v, m, &stroke.mode, p.focus_near, p.focus_far);
            }
        }
    }
    (w, h, values)
}
/// Immutable source + depth buffers; output is streamed a row at a time by PNG.
/// Memory is 16 bytes/pixel beyond the existing image, independent of blur radius.
pub(crate) struct LensBlur<'a> {
    p: &'a LensBlurSettings,
    source: Vec<[f32; 3]>,
    depths: Vec<f32>,
    width: usize,
    height: usize,
    kernel: Vec<(f32, f32, f32)>,
    max_radius: f32,
}
impl<'a> LensBlur<'a> {
    pub fn new(
        mut source: Vec<[f32; 3]>,
        width: usize,
        height: usize,
        p: &'a LensBlurSettings,
    ) -> Self {
        let (gw, gh, grid) = depth_grid(p, width as f32 / height as f32);
        let depths = (0..width * height)
            .map(|i| {
                sample(
                    &grid,
                    gw,
                    gh,
                    ((i % width) as f32 + 0.5) / width as f32,
                    ((i / width) as f32 + 0.5) / height as f32,
                )
            })
            .collect();
        for c in &mut source {
            *c = c.map(decode);
            if p.boost > 0.0 {
                let luma = c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
                let gain =
                    1.0 + p.boost / 100.0 * 2.0 * smooth(p.threshold / 100.0, 1.0, encode(luma));
                *c = c.map(|v| v * gain);
            }
        }
        let kernel = (0..48)
            .map(|i| {
                let u = (i as f32 + 0.5) / 48.0;
                let a = i as f32 * 2.399_963_1;
                let mut r = (if p.shape == "ring" {
                    0.72 + u * 0.28
                } else if p.shape == "bubble" {
                    0.45 + u * 0.55
                } else {
                    u
                })
                .sqrt();
                if p.shape == "pentagon" {
                    let sector = a.rem_euclid(PI * 2.0 / 5.0) - PI / 5.0;
                    r *= (PI / 5.0).cos() / sector.cos();
                }
                {
                    let x = a.cos() * r * if p.shape == "anamorphic" { 1.4 } else { 1.0 };
                    let y = a.sin()
                        * r
                        * if p.shape == "anamorphic" {
                            0.714_285_73
                        } else {
                            1.0
                        };
                    let rotation = p.rotation * PI / 180.0;
                    (
                        x * rotation.cos() - y * rotation.sin(),
                        x * rotation.sin() + y * rotation.cos(),
                        if p.shape == "bubble" {
                            0.35 + u * u * 1.65
                        } else {
                            1.0
                        },
                    )
                }
            })
            .collect();
        Self {
            p,
            source,
            depths,
            width,
            height,
            kernel,
            max_radius: width.min(height) as f32 * 0.025 * p.amount / 100.0,
        }
    }
    pub fn pixel(&self, x: usize, y: usize, original: [f32; 3]) -> [f32; 3] {
        let index = y * self.width + x;
        let depth = self.depths[index];
        let radius = self.max_radius * self.p.defocus(depth);
        if radius < 0.35 {
            return original;
        }
        let nx = (x as f32 + 0.5) / self.width as f32 - 0.5;
        let ny = (y as f32 + 0.5) / self.height as f32 - 0.5;
        let phi = ny.atan2(nx);
        let cos = phi.cos();
        let sin = phi.sin();
        let squeeze = 1.0
            - self.p.cat_eye / 100.0 * (nx.hypot(ny) * std::f32::consts::SQRT_2).min(1.0) * 0.65;
        let mut rgb = [0.0; 3];
        let mut total = 0.0;
        for &(kx, ky, kw) in &self.kernel {
            let radial = (kx * cos + ky * sin) * squeeze;
            let tangent = -kx * sin + ky * cos;
            let px = (x as f32 + (radial * cos - tangent * sin) * radius)
                .clamp(0.0, (self.width - 1) as f32);
            let py = (y as f32 + (radial * sin + tangent * cos) * radius)
                .clamp(0.0, (self.height - 1) as f32);
            let ix = px.floor() as usize;
            let iy = py.floor() as usize;
            let fx = px - ix as f32;
            let fy = py - iy as f32;
            for j in 0..4 {
                let xx = (ix + j % 2).min(self.width - 1);
                let yy = (iy + j / 2).min(self.height - 1);
                let at = yy * self.width + xx;
                let weight = (if j % 2 == 1 { fx } else { 1.0 - fx })
                    * (if j >= 2 { fy } else { 1.0 - fy })
                    * kw
                    * (1.0 - smooth(0.02, 0.12, depth - self.depths[at]));
                for (out, c) in rgb.iter_mut().zip(self.source[at]) {
                    *out += c * weight;
                }
                total += weight;
            }
        }
        if total > 1e-6 {
            rgb.map(|v| encode(v / total).clamp(0.0, 1.0))
        } else {
            original
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn validates_depth_maps_strokes_and_legacy_defaults() {
        let p = LensBlurSettings::default();
        assert!(p.validate().is_ok());
        assert!(!p.active());
        for json in [
            r#"{"source":"map"}"#,
            r#"{"amount":101}"#,
            r#"{"focusNear":80,"focusFar":20}"#,
            r#"{"depthMap":{"width":1,"height":1,"values":[2]}}"#,
            r#"{"strokes":[{"mode":"focus","size":20,"feather":20,"points":[]}]}"#,
        ] {
            let p: LensBlurSettings = serde_json::from_str(json).unwrap();
            assert!(p.validate().is_err(), "{json}");
        }
        assert!(serde_json::from_str::<LensBlurSettings>(r#"{"unknown":1}"#).is_err());
        assert!(serde_json::from_str::<LensBlurSettings>(r#"{"enabled":1}"#).is_err());
    }
    #[test]
    fn blur_brush_never_reduces_defocus_through_its_feather() {
        for (near, far) in [
            (0.0, 20.0),
            (40.0, 60.0),
            (10.0, 80.0),
            (70.0, 90.0),
            (80.0, 100.0),
            (0.0, 100.0),
        ] {
            let p = LensBlurSettings {
                focus_near: near,
                focus_far: far,
                ..Default::default()
            };
            for d in 0..=100 {
                let depth = d as f32 / 100.0;
                let mut previous = p.defocus(depth);
                for m in 0..=100 {
                    let result = refine_depth(depth, m as f32 / 100.0, "blur", near, far);
                    let blur = p.defocus(result);
                    assert!(
                        blur + 1e-6 >= previous,
                        "depth={depth} mask={m} focus={near}..{far}"
                    );
                    previous = blur;
                }
            }
        }
    }
    #[test]
    fn blurred_foreground_cannot_gain_a_sharp_feather_ring() {
        let p = LensBlurSettings {
            enabled: true,
            focus_near: 40.0,
            focus_far: 60.0,
            source: "map".into(),
            depth_map: Some(DepthMap {
                width: 1,
                height: 1,
                values: vec![0.0],
            }),
            strokes: vec![DepthStroke {
                mode: "blur".into(),
                size: 60.0,
                feather: 100.0,
                points: vec![DepthPoint { x: 0.5, y: 0.5 }],
            }],
            ..Default::default()
        };
        let (_, _, grid) = depth_grid(&p, 1.0);
        assert!(grid.iter().all(|d| *d == 0.0));
        assert_eq!(p.defocus(sample(&grid, 256, 256, 0.65, 0.5)), 1.0);
    }
    #[test]
    fn matches_shared_javascript_aperture_reference() {
        let reference: serde_json::Value =
            serde_json::from_str(include_str!("../tests/fixtures/lens-blur-reference.json"))
                .unwrap();
        let w = reference["width"].as_u64().unwrap() as usize;
        let h = reference["height"].as_u64().unwrap() as usize;
        let original: Vec<[f32; 3]> = (0..w * h)
            .map(|i| {
                std::array::from_fn(|c| ((i % w * 17 + i / w * 31 + c * 67) % 256) as f32 / 255.0)
            })
            .collect();
        for entry in reference["cases"].as_array().unwrap() {
            let p: LensBlurSettings = serde_json::from_value(entry["settings"].clone()).unwrap();
            p.validate().unwrap();
            let blur = LensBlur::new(original.clone(), w, h, &p);
            for sample in entry["samples"].as_array().unwrap() {
                let index = sample["index"].as_u64().unwrap() as usize;
                let actual = blur.pixel(index % w, index / w, original[index]);
                for (channel, value) in actual.iter().enumerate() {
                    let expected = sample["rgb"][channel].as_i64().unwrap();
                    assert!(
                        ((value * 255.0).round() as i64 - expected).abs() <= 1,
                        "{} pixel {index}: {actual:?} expected {:?}",
                        p.shape,
                        sample["rgb"]
                    );
                }
            }
        }
    }
    #[test]
    fn retains_focused_detail_and_constant_color_energy() {
        let p = LensBlurSettings {
            enabled: true,
            amount: 100.0,
            ..Default::default()
        };
        let original = vec![[0.35, 0.5, 0.65]; 81 * 61];
        let blur = LensBlur::new(original.clone(), 81, 61, &p);
        assert_eq!(
            blur.pixel(40, 30, original[30 * 81 + 40]),
            original[30 * 81 + 40]
        );
        for point in [(0, 0), (80, 60), (20, 40)] {
            for (a, b) in blur
                .pixel(point.0, point.1, [0.35, 0.5, 0.65])
                .iter()
                .zip([0.35, 0.5, 0.65])
            {
                assert!((a - b).abs() < 1e-5);
            }
        }
    }
}
