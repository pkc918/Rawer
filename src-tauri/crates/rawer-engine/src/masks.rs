use base64::{Engine, engine::general_purpose::STANDARD};
use serde::{Deserialize, Serialize};
use std::collections::HashSet;

#[derive(Clone, Debug, PartialEq, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct MaskSettings {
    items: Vec<Mask>,
}

#[derive(Clone, Debug, PartialEq, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Mask {
    id: String,
    name: String,
    enabled: bool,
    inverted: bool,
    adjustments: Tone,
    components: Vec<Component>,
}

#[derive(Clone, Debug, PartialEq, Deserialize, Serialize)]
#[serde(tag = "kind", rename_all = "lowercase", deny_unknown_fields)]
enum Component {
    Brush {
        operation: Operation,
        points: Vec<Point>,
        radius: f32,
        feather: f32,
    },
    Linear {
        operation: Operation,
        start: Point,
        end: Point,
    },
    Radial {
        operation: Operation,
        start: Point,
        end: Point,
        feather: f32,
    },
    Range {
        operation: Operation,
        #[serde(rename = "source")]
        _source: RangeSource,
        field: Field,
        min: f32,
        max: f32,
        feather: f32,
    },
    Smart {
        operation: Operation,
        #[serde(rename = "source")]
        _source: SmartSource,
        field: Field,
        #[serde(skip_serializing_if = "Option::is_none")]
        label: Option<String>,
    },
}

#[derive(Clone, Copy, Debug, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
enum Operation {
    Add,
    Subtract,
    Intersect,
}

#[derive(Clone, Debug, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
enum RangeSource {
    Color,
    Luminance,
    Depth,
}

#[derive(Clone, Debug, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
enum SmartSource {
    Subject,
    Sky,
    Background,
    Landscape,
    Object,
    People,
}

#[derive(Clone, Debug, PartialEq, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Field {
    width: usize,
    height: usize,
    data: String,
}

impl Field {
    fn decode(&self) -> crate::Result<Vec<u8>> {
        let invalid = || "蒙版范围数据无效".to_string();
        if !(1..=768).contains(&self.width)
            || !(1..=768).contains(&self.height)
            || self.data.len() != (self.width * self.height).div_ceil(3) * 4
        {
            return Err(invalid());
        }
        let values = STANDARD.decode(&self.data).map_err(|_| invalid())?;
        if values.len() != self.width * self.height {
            return Err(invalid());
        }
        Ok(values)
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Point {
    x: f32,
    y: f32,
}

#[derive(Clone, Copy, Debug, PartialEq, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Tone {
    exposure: f32,
    shadows: f32,
    highlights: f32,
    saturation: f32,
}

fn unit(n: f32) -> bool {
    (0.0..=1.0).contains(&n)
}
fn valid_point(p: &Point) -> bool {
    unit(p.x) && unit(p.y)
}

impl MaskSettings {
    pub fn validate(&self) -> crate::Result<()> {
        let invalid = || "蒙版参数无效".to_string();
        let mut ids = HashSet::new();
        let mut point_count = 0;
        let mut field_bytes = 0;
        if self.items.len() > 16 {
            return Err(invalid());
        }
        for mask in &self.items {
            if mask.id.is_empty()
                || mask.id.encode_utf16().count() > 80
                || mask.name.is_empty()
                || mask.name.encode_utf16().count() > 80
                || !ids.insert(&mask.id)
                || mask.components.is_empty()
                || mask.components.len() > 64
                || !(-5.0..=5.0).contains(&mask.adjustments.exposure)
                || [
                    mask.adjustments.shadows,
                    mask.adjustments.highlights,
                    mask.adjustments.saturation,
                ]
                .iter()
                .any(|v| !(-100.0..=100.0).contains(v))
            {
                return Err(invalid());
            }
            for component in &mask.components {
                let valid = match component {
                    Component::Brush {
                        points,
                        radius,
                        feather,
                        ..
                    } => {
                        point_count += points.len();
                        !points.is_empty()
                            && points.len() <= 2048
                            && points.iter().all(valid_point)
                            && (0.001..=0.5).contains(radius)
                            && unit(*feather)
                    }
                    Component::Linear { start, end, .. } => valid_point(start) && valid_point(end),
                    Component::Radial {
                        start,
                        end,
                        feather,
                        ..
                    } => valid_point(start) && valid_point(end) && unit(*feather),
                    Component::Range {
                        field,
                        min,
                        max,
                        feather,
                        ..
                    } => {
                        field_bytes += field.decode()?.len();
                        unit(*min) && unit(*max) && min <= max && unit(*feather)
                    }
                    Component::Smart { field, label, .. } => {
                        field_bytes += field.decode()?.len();
                        label
                            .as_ref()
                            .is_none_or(|label| label.encode_utf16().count() <= 80)
                    }
                };
                if !valid || point_count > 16384 || field_bytes > 8 * 1024 * 1024 {
                    return Err(invalid());
                }
            }
        }
        Ok(())
    }
}

fn smooth(n: f32) -> f32 {
    let t = n.clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}

fn feathered(distance: f32, feather: f32) -> f32 {
    if feather > 0.0 {
        smooth((1.0 - distance) / feather)
    } else {
        f32::from(distance <= 1.0)
    }
}

#[derive(Clone, Copy)]
struct Bounds {
    left: usize,
    top: usize,
    right: usize,
    bottom: usize,
}

impl Bounds {
    fn new(left: f32, top: f32, right: f32, bottom: f32) -> Self {
        Self {
            left: left.floor() as usize,
            top: top.floor() as usize,
            right: right.ceil() as usize,
            bottom: bottom.ceil() as usize,
        }
    }

    fn paint(self, target: Bounds, out: &mut [u8], sample: impl Fn(f32, f32) -> f32) {
        let left = self.left.max(target.left);
        let right = self.right.min(target.right);
        if left >= right {
            return;
        }
        let stride = target.right - target.left;
        for y in self.top.max(target.top)..self.bottom.min(target.bottom) {
            let offset = (y - target.top) * stride;
            for x in left..right {
                let i = offset + x - target.left;
                if out[i] == 255 {
                    continue;
                }
                let weight = (255.0 * sample(x as f32 + 0.5, y as f32 + 0.5)).round() as u8;
                out[i] = out[i].max(weight);
            }
        }
    }
}

struct Segment {
    a: Point,
    dx: f32,
    dy: f32,
    length2: f32,
    bounds: Bounds,
}

impl Segment {
    fn new(a: Point, b: Point, margin: f32) -> Self {
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        Self {
            a,
            dx,
            dy,
            length2: dx * dx + dy * dy,
            bounds: Bounds::new(
                a.x.min(b.x) - margin,
                a.y.min(b.y) - margin,
                a.x.max(b.x) + margin,
                a.y.max(b.y) + margin,
            ),
        }
    }

    fn projection(&self, x: f32, y: f32) -> f32 {
        if self.length2 == 0.0 {
            return 0.0;
        }
        ((x - self.a.x) * self.dx + (y - self.a.y) * self.dy) / self.length2
    }
}

struct PreparedField {
    width: usize,
    height: usize,
    scale_x: f32,
    scale_y: f32,
    data: Vec<u8>,
}

impl PreparedField {
    fn new(
        field: &Field,
        width: usize,
        height: usize,
        range: Option<[f32; 3]>,
    ) -> crate::Result<Self> {
        let mut data = field.decode()?;
        if let Some([min, max, feather]) = range {
            let table: [u8; 256] = std::array::from_fn(|index| {
                let value = index as f32 / 255.0;
                let coverage = if feather == 0.0 {
                    f32::from((min..=max).contains(&value))
                } else {
                    let lower = if min == 0.0 {
                        1.0
                    } else {
                        smooth((value - min + feather) / feather)
                    };
                    let upper = if max == 1.0 {
                        1.0
                    } else {
                        smooth((max + feather - value) / feather)
                    };
                    lower.min(upper)
                };
                (coverage * 255.0).round() as u8
            });
            for value in &mut data {
                *value = table[*value as usize];
            }
        }
        Ok(Self {
            width: field.width,
            height: field.height,
            data,
            scale_x: field.width as f32 / width as f32,
            scale_y: field.height as f32 / height as f32,
        })
    }

    fn coverage(&self, x: f32, y: f32) -> f32 {
        let sx = (x * self.scale_x - 0.5).clamp(0.0, (self.width - 1) as f32);
        let sy = (y * self.scale_y - 0.5).clamp(0.0, (self.height - 1) as f32);
        let left = sx as usize;
        let top = sy as usize;
        let right = (left + 1).min(self.width - 1);
        let bottom = (top + 1).min(self.height - 1);
        let u = sx - left as f32;
        let v = sy - top as f32;
        let row = |y| {
            f32::from(self.data[y * self.width + left]) * (1.0 - u)
                + f32::from(self.data[y * self.width + right]) * u
        };
        (row(top) * (1.0 - v) + row(bottom) * v) / 255.0
    }
}

enum Shape {
    Field(PreparedField),
    Brush {
        segments: Vec<Segment>,
        radius: f32,
        feather: f32,
    },
    Linear(Segment),
    Radial {
        center: Point,
        rx: f32,
        ry: f32,
        feather: f32,
        bounds: Bounds,
    },
}

impl Shape {
    fn paint(&self, target: Bounds, out: &mut [u8]) {
        match self {
            Self::Field(field) => target.paint(target, out, |x, y| field.coverage(x, y)),
            Self::Brush {
                segments,
                radius,
                feather,
            } => {
                for segment in segments {
                    segment.bounds.paint(target, out, |x, y| {
                        let t = segment.projection(x, y).clamp(0.0, 1.0);
                        let dx = x - segment.a.x - t * segment.dx;
                        let dy = y - segment.a.y - t * segment.dy;
                        let d2 = (dx * dx + dy * dy) / (radius * radius);
                        if d2 >= 1.0 {
                            0.0
                        } else {
                            feathered(d2.sqrt(), *feather)
                        }
                    });
                }
            }
            Self::Linear(segment) => {
                if segment.length2 > 0.0 {
                    target.paint(target, out, |x, y| 1.0 - smooth(segment.projection(x, y)));
                }
            }
            Self::Radial {
                center,
                rx,
                ry,
                feather,
                bounds,
            } => {
                bounds.paint(target, out, |x, y| {
                    let u = (x - center.x) / rx;
                    let v = (y - center.y) / ry;
                    feathered((u * u + v * v).sqrt(), *feather)
                });
            }
        }
    }
}

struct PreparedMask {
    inverted: bool,
    table: Vec<[f32; 2]>,
    shapes: Vec<(Operation, Shape)>,
    weights: Vec<u8>,
}

/// Compute coverage in stripes to keep export memory independent of image height.
pub(crate) struct MaskRenderer {
    masks: Vec<PreparedMask>,
    scratch: Vec<u8>,
}

impl MaskRenderer {
    pub(crate) fn new(
        settings: Option<&MaskSettings>,
        width: usize,
        height: usize,
    ) -> crate::Result<Self> {
        let scale = |p: Point| Point {
            x: p.x * width as f32,
            y: p.y * height as f32,
        };
        let short = width.min(height) as f32;
        let masks = settings
            .into_iter()
            .flat_map(|s| &s.items)
            .filter(|mask| {
                let tone = mask.adjustments;
                mask.enabled
                    && (tone.exposure != 0.0
                        || tone.highlights != 0.0
                        || tone.shadows != 0.0
                        || tone.saturation != 0.0)
            })
            .map(|mask| {
                let shapes = mask
                    .components
                    .iter()
                    .map(|c| {
                        Ok(match c {
                            Component::Brush {
                                operation,
                                points,
                                radius,
                                feather,
                            } => {
                                let radius = radius * short;
                                let segments = points
                                    .iter()
                                    .enumerate()
                                    .map(|(i, b)| {
                                        Segment::new(
                                            scale(points[i.saturating_sub(1)]),
                                            scale(*b),
                                            radius,
                                        )
                                    })
                                    .collect();
                                (
                                    *operation,
                                    Shape::Brush {
                                        segments,
                                        radius,
                                        feather: *feather,
                                    },
                                )
                            }
                            Component::Linear {
                                operation,
                                start,
                                end,
                            } => (
                                *operation,
                                Shape::Linear(Segment::new(scale(*start), scale(*end), 0.0)),
                            ),
                            Component::Radial {
                                operation,
                                start,
                                end,
                                feather,
                            } => {
                                let a = scale(*start);
                                let b = scale(*end);
                                let center = Point {
                                    x: (a.x + b.x) / 2.0,
                                    y: (a.y + b.y) / 2.0,
                                };
                                let rx = ((b.x - a.x).abs() / 2.0).max(0.002 * short);
                                let ry = ((b.y - a.y).abs() / 2.0).max(0.002 * short);
                                let bounds = Bounds::new(
                                    center.x - rx,
                                    center.y - ry,
                                    center.x + rx,
                                    center.y + ry,
                                );
                                (
                                    *operation,
                                    Shape::Radial {
                                        center,
                                        rx,
                                        ry,
                                        feather: *feather,
                                        bounds,
                                    },
                                )
                            }
                            Component::Range {
                                operation,
                                field,
                                min,
                                max,
                                feather,
                                ..
                            } => (
                                *operation,
                                Shape::Field(PreparedField::new(
                                    field,
                                    width,
                                    height,
                                    Some([*min, *max, *feather]),
                                )?),
                            ),
                            Component::Smart {
                                operation, field, ..
                            } => (
                                *operation,
                                Shape::Field(PreparedField::new(field, width, height, None)?),
                            ),
                        })
                    })
                    .collect::<crate::Result<_>>()?;
                Ok(PreparedMask {
                    inverted: mask.inverted,
                    table: tone_table(mask.adjustments),
                    shapes,
                    weights: Vec::new(),
                })
            })
            .collect::<crate::Result<_>>()?;
        Ok(Self {
            masks,
            scratch: Vec::new(),
        })
    }

    pub(crate) fn prepare(&mut self, left: usize, right: usize, top: usize, bottom: usize) {
        let region = Bounds {
            left,
            right,
            top,
            bottom,
        };
        let size = (right - left) * (bottom - top);
        for mask in &mut self.masks {
            mask.weights.resize(size, 0);
            mask.weights.fill(0);
            for (operation, shape) in &mask.shapes {
                match operation {
                    Operation::Add => shape.paint(region, &mut mask.weights),
                    Operation::Subtract | Operation::Intersect => {
                        self.scratch.resize(size, 0);
                        self.scratch.fill(0);
                        shape.paint(region, &mut self.scratch);
                        for (value, other) in mask.weights.iter_mut().zip(&self.scratch) {
                            *value = if matches!(operation, Operation::Intersect) {
                                (*value).min(*other)
                            } else {
                                ((*value as u32 * (255 - *other as u32) + 127) / 255) as u8
                            };
                        }
                    }
                }
            }
        }
    }

    pub(crate) fn apply(&self, index: usize, mut rgb: [f32; 3]) -> [f32; 3] {
        for mask in &self.masks {
            let raw = mask.weights[index];
            let weight = f32::from(if mask.inverted { 255 - raw } else { raw }) / 255.0;
            if weight == 0.0 {
                continue;
            }
            let y = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
            let [scale, offset] = mask.table[(y.clamp(0.0, 1.0) * 1023.0).round() as usize];
            rgb = rgb.map(|v| v + ((v * scale + offset).clamp(0.0, 1.0) - v) * weight);
        }
        rgb
    }
}

fn tone_table(tone: Tone) -> Vec<[f32; 2]> {
    let gain = (tone.exposure / 2.2).exp2();
    let saturation = 1.0 + tone.saturation / 100.0;
    (0..1024)
        .map(|i| {
            let luma = i as f32 / 1023.0;
            let y = (luma * gain).clamp(0.0, 1.0);
            let target = (y + 1.4
                * y
                * (1.0 - y)
                * ((tone.shadows / 100.0) * (1.0 - smooth((y - 0.15) / 0.5))
                    + (tone.highlights / 100.0) * smooth((y - 0.35) / 0.5)))
            .clamp(0.0, 1.0);
            let scale = if target < y {
                target / y
            } else if y < 1.0 {
                (1.0 - target) / (1.0 - y)
            } else {
                1.0
            };
            let chroma_scale = gain * scale * saturation;
            [chroma_scale, target - luma * chroma_scale]
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn raster_fields_intersect_in_original_image_coordinates() {
        let settings: MaskSettings = serde_json::from_value(serde_json::json!({"items":[{
            "id":"ranges","name":"蒙版","enabled":true,"inverted":false,
            "adjustments":{"exposure":1,"highlights":0,"shadows":0,"saturation":0},
            "components":[
                {"kind":"smart","source":"sky","operation":"add","field":{"width":3,"height":1,"data":"//8A"}},
                {"kind":"range","source":"depth","operation":"intersect","field":{"width":3,"height":1,"data":"AP8A"},
                 "min":0.0,"max":0.25,"feather":0}
            ]
        }]})).unwrap();
        settings.validate().unwrap();
        let mut renderer = MaskRenderer::new(Some(&settings), 3, 1).unwrap();
        renderer.prepare(0, 3, 0, 1);
        assert_eq!(renderer.masks[0].weights, [255, 0, 0]);
        renderer.prepare(1, 3, 0, 1);
        assert_eq!(renderer.masks[0].weights, [0, 0]);
        let pixel = [0.35; 3];
        assert_eq!(renderer.apply(0, pixel), pixel);
    }
}
