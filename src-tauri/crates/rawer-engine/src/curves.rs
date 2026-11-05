//! Display-space tone curves. Shared 4096-sample LUT contract with curves.ts/GLSL.
use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CurvePoint {
    pub x: f32,
    pub y: f32,
}
fn linear() -> Vec<CurvePoint> {
    vec![
        CurvePoint { x: 0.0, y: 0.0 },
        CurvePoint { x: 255.0, y: 255.0 },
    ]
}
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase", deny_unknown_fields)]
pub struct ParametricCurve {
    pub shadows: f32,
    pub darks: f32,
    pub lights: f32,
    pub highlights: f32,
    pub splits: [f32; 3],
}
impl Default for ParametricCurve {
    fn default() -> Self {
        Self {
            shadows: 0.0,
            darks: 0.0,
            lights: 0.0,
            highlights: 0.0,
            splits: [64.0, 128.0, 192.0],
        }
    }
}
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase", deny_unknown_fields)]
pub struct CurveSettings {
    pub rgb: Vec<CurvePoint>,
    pub red: Vec<CurvePoint>,
    pub green: Vec<CurvePoint>,
    pub blue: Vec<CurvePoint>,
    pub parametric: ParametricCurve,
    pub refine_saturation: f32,
}
impl Default for CurveSettings {
    fn default() -> Self {
        Self {
            rgb: linear(),
            red: linear(),
            green: linear(),
            blue: linear(),
            parametric: ParametricCurve::default(),
            refine_saturation: 100.0,
        }
    }
}
impl CurveSettings {
    fn channels(&self) -> [&[CurvePoint]; 4] {
        [&self.rgb, &self.red, &self.green, &self.blue]
    }
    pub fn validate(&self) -> crate::Result<()> {
        for points in self.channels() {
            if !(2..=32).contains(&points.len()) {
                return Err("曲线需要 2 到 32 个控制点".into());
            }
            for (i, p) in points.iter().enumerate() {
                if [p.x, p.y]
                    .iter()
                    .any(|v| !v.is_finite() || v.fract() != 0.0 || !(0.0..=255.0).contains(v))
                    || (i > 0 && p.x <= points[i - 1].x)
                {
                    return Err("曲线控制点无效，输入必须严格递增".into());
                }
            }
        }
        if [
            self.parametric.shadows,
            self.parametric.darks,
            self.parametric.lights,
            self.parametric.highlights,
        ]
        .iter()
        .any(|v| !v.is_finite() || v.abs() > 100.0)
        {
            return Err("参数曲线必须在 -100 到 100 之间".into());
        }
        for (i, v) in self.parametric.splits.iter().enumerate() {
            if !v.is_finite()
                || v.fract() != 0.0
                || !(1.0..=254.0).contains(v)
                || (i > 0 && *v <= self.parametric.splits[i - 1])
            {
                return Err("曲线区域分界无效".into());
            }
        }
        if !self.refine_saturation.is_finite() || !(0.0..=100.0).contains(&self.refine_saturation) {
            return Err("精细饱和度必须在 0 到 100 之间".into());
        }
        Ok(())
    }
    pub fn active(&self) -> bool {
        self.channels()
            .iter()
            .any(|p| p[0].x != 0.0 || p[p.len() - 1].x != 255.0 || p.iter().any(|v| v.x != v.y))
            || [
                self.parametric.shadows,
                self.parametric.darks,
                self.parametric.lights,
                self.parametric.highlights,
            ]
            .iter()
            .any(|v| *v != 0.0)
    }
}
fn evaluate(points: &[CurvePoint], x: f32) -> f32 {
    if x <= points[0].x {
        return points[0].y;
    }
    if x >= points[points.len() - 1].x {
        return points[points.len() - 1].y;
    }
    let slope = |i: usize| (points[i + 1].y - points[i].y) / (points[i + 1].x - points[i].x);
    let tangent = |i: usize| {
        if i == 0 {
            return slope(0);
        }
        if i == points.len() - 1 {
            return slope(i - 1);
        }
        let a = slope(i - 1);
        let b = slope(i);
        if a * b <= 0.0 {
            0.0
        } else {
            2.0 * a * b / (a + b)
        }
    };
    let i = points.iter().position(|p| p.x > x).unwrap() - 1;
    let a = &points[i];
    let b = &points[i + 1];
    let width = b.x - a.x;
    let t = (x - a.x) / width;
    let d = slope(i);
    let mut m0 = tangent(i);
    let mut m1 = tangent(i + 1);
    if d == 0.0 {
        m0 = 0.0;
        m1 = 0.0;
    } else {
        let length = (m0 / d).powi(2) + (m1 / d).powi(2);
        if length > 9.0 {
            let limit = 3.0 / length.sqrt();
            m0 *= limit;
            m1 *= limit;
        }
    }
    (2.0 * t.powi(3) - 3.0 * t * t + 1.0) * a.y
        + (t.powi(3) - 2.0 * t * t + t) * width * m0
        + (-2.0 * t.powi(3) + 3.0 * t * t) * b.y
        + (t.powi(3) - t * t) * width * m1
}
fn parametric(p: &ParametricCurve, x: f32) -> f32 {
    let bounds = [0.0, p.splits[0], p.splits[1], p.splits[2], 255.0];
    let i = (0..4).find(|i| x <= bounds[i + 1]).unwrap_or(3);
    let width = bounds[i + 1] - bounds[i];
    let amount = [p.shadows, p.darks, p.lights, p.highlights][i];
    x + amount / 100.0
        * 0.25
        * width
        * (std::f32::consts::PI * (x - bounds[i]) / width)
            .sin()
            .powi(2)
}
pub(crate) struct CurveLut {
    table: Vec<[f32; 4]>,
    refine: f32,
}
impl CurveLut {
    pub fn new(p: &CurveSettings) -> Self {
        let channels = p.channels();
        let table = (0..4096)
            .map(|i| {
                let x = i as f32 * 255.0 / 4095.0;
                std::array::from_fn(|c| {
                    evaluate(
                        channels[c],
                        if c == 0 {
                            parametric(&p.parametric, x)
                        } else {
                            x
                        },
                    ) / 255.0
                })
            })
            .collect();
        Self {
            table,
            refine: p.refine_saturation / 100.0,
        }
    }
    fn sample(&self, value: f32, channel: usize) -> f32 {
        let x = value.clamp(0.0, 1.0) * 4095.0;
        let i = x.floor() as usize;
        let t = x - i as f32;
        self.table[i][channel] * (1.0 - t) + self.table[(i + 1).min(4095)][channel] * t
    }
    pub fn apply(&self, c: [f32; 3]) -> [f32; 3] {
        let y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
        let target = self.sample(y, 0);
        let scaled = c.map(|v| if y > 1e-10 { v * target / y } else { target });
        let mut gamut = 1.0f32;
        for v in scaled {
            let d = v - target;
            if d > 0.0 {
                gamut = gamut.min((1.0 - target) / d);
            }
            if d < 0.0 {
                gamut = gamut.min(-target / d);
            }
        }
        std::array::from_fn(|i| {
            let preserved = target + (scaled[i] - target) * gamut;
            self.sample(
                preserved * (1.0 - self.refine) + self.sample(c[i], 0) * self.refine,
                i + 1,
            )
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn validates_points_splits_and_legacy_defaults() {
        let neutral = CurveSettings::default();
        assert!(!neutral.active());
        neutral.validate().unwrap();
        let parsed: CurveSettings =
            serde_json::from_str(r#"{"red":[{"x":0,"y":15},{"x":255,"y":245}]}"#).unwrap();
        parsed.validate().unwrap();
        assert!(parsed.active());
        for data in [
            r#"{"rgb":[]}"#,
            r#"{"red":[{"x":0,"y":0},{"x":0,"y":255}]}"#,
            r#"{"parametric":{"splits":[64,64,192]}}"#,
            r#"{"refineSaturation":101}"#,
        ] {
            assert!(
                serde_json::from_str::<CurveSettings>(data)
                    .unwrap()
                    .validate()
                    .is_err()
            );
        }
        assert!(serde_json::from_str::<CurveSettings>(r#"{"unknown":1}"#).is_err());
    }
    #[test]
    fn preserves_neutrals_and_supports_both_region_directions() {
        let neutral = CurveSettings::default();
        let lut = CurveLut::new(&neutral);
        for c in [[0.0; 3], [0.1, 0.4, 0.8], [1.0; 3]] {
            for (a, b) in lut.apply(c).into_iter().zip(c) {
                assert!((a - b).abs() < 1e-6);
            }
        }
        for amount in [-100.0, 100.0] {
            let p = ParametricCurve {
                darks: amount,
                ..Default::default()
            };
            assert!((parametric(&p, 96.0) - 96.0) * amount > 0.0);
            let mut before = 0.0;
            for i in 0..=1020 {
                let x = i as f32 / 4.0;
                let y = parametric(&p, x);
                assert!(y >= before);
                before = y;
            }
        }
    }
}
