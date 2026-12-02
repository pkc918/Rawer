use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RetouchPoint {
    x: f64,
    y: f64,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
enum Mode {
    Remove,
    Heal,
    Clone,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RetouchStroke {
    mode: Mode,
    radius: f64,
    points: Vec<RetouchPoint>,
    offset: Option<RetouchPoint>,
    feather: f64,
    opacity: f64,
}

impl RetouchStroke {
    pub(crate) fn valid(&self) -> bool {
        (0.0005..=0.065).contains(&self.radius)
            && (0.0..=1.0).contains(&self.feather)
            && (0.0..=1.0).contains(&self.opacity)
            && !self.points.is_empty()
            && self.points.len() <= 256
            && self
                .points
                .iter()
                .all(|p| (0.0..=1.0).contains(&p.x) && (0.0..=1.0).contains(&p.y))
            && self.offset.as_ref().map_or(self.mode == Mode::Remove, |p| {
                (-1.0..=1.0).contains(&p.x) && (-1.0..=1.0).contains(&p.y)
            })
    }
}

pub(crate) fn apply(
    pixels: &mut [[f32; 3]],
    width: usize,
    height: usize,
    strokes: &[RetouchStroke],
) {
    for stroke in strokes.iter().filter(|stroke| stroke.opacity > 0.0) {
        apply_stroke(pixels, width, height, stroke);
    }
}

fn apply_stroke(pixels: &mut [[f32; 3]], width: usize, height: usize, stroke: &RetouchStroke) {
    let radius = (stroke.radius * width.min(height) as f64).max(1.0);
    let points: Vec<_> = stroke
        .points
        .iter()
        .map(|p| [p.x * (width - 1) as f64, p.y * (height - 1) as f64])
        .collect();
    let bounds = |axis: usize, limit: usize| {
        let min = points.iter().map(|p| p[axis]).fold(f64::INFINITY, f64::min);
        let max = points
            .iter()
            .map(|p| p[axis])
            .fold(f64::NEG_INFINITY, f64::max);
        (
            (min - radius - 1.0).floor() as usize,
            ((max + radius + 2.0).ceil() as usize).min(limit),
        )
    };
    let (left, right) = bounds(0, width);
    let (top, bottom) = bounds(1, height);
    let (w, h) = (right - left, bottom - top);
    let mut mask = vec![0u8; w * h];
    let radius_squared = radius * radius;
    let feather = (radius * stroke.feather).max(0.5);
    let core_squared = (radius - feather).powi(2);
    let mut stamp = |x: f64, y: f64| {
        for row in ((y - radius).ceil() as usize).max(top)..=((y + radius) as usize).min(bottom - 1)
        {
            let dy_squared = (row as f64 - y).powi(2);
            let span = (radius_squared - dy_squared).max(0.0).sqrt();
            for col in ((x - span).ceil() as usize).max(left)..=((x + span) as usize).min(right - 1)
            {
                let index = (row - top) * w + col - left;
                if mask[index] == u8::MAX {
                    continue;
                }
                let squared = (col as f64 - x).powi(2) + dy_squared;
                let strength = if squared <= core_squared {
                    u8::MAX
                } else {
                    ((radius - squared.sqrt()) / feather * 255.0).round() as u8
                };
                mask[index] = mask[index].max(strength);
            }
        }
    };
    stamp(points[0][0], points[0][1]);
    for pair in points.windows(2) {
        let [a, b] = [pair[0], pair[1]];
        let dx = b[0] - a[0];
        let dy = b[1] - a[1];
        let steps = (dx.hypot(dy) / (radius * 0.5)).ceil() as usize;
        for step in 1..=steps {
            let t = step as f64 / steps as f64;
            stamp(a[0] + dx * t, a[1] + dy * t);
        }
    }
    let source = stroke.offset.as_ref().map(|offset| {
        let dx = (offset.x * (width - 1) as f64 + 0.5).floor() as isize;
        let dy = (offset.y * (height - 1) as f64 + 0.5).floor() as isize;
        (0..w * h)
            .map(|index| {
                let x = (left + index % w) as isize + dx;
                let y = (top + index / w) as isize + dy;
                if (0..width as isize).contains(&x) && (0..height as isize).contains(&y) {
                    Some(pixels[y as usize * width + x as usize])
                } else {
                    None
                }
            })
            .collect::<Vec<_>>()
    });

    // Interpolate across the shorter axis of the stroke using the nearest unmasked pixels.
    let vertical = w >= h;
    let (lines, length, stride) = if vertical { (w, h, w) } else { (h, w, 1) };
    let pixel_index = |index: usize| (top + index / w) * width + left + index % w;
    for line in 0..lines {
        let start = if vertical { line } else { line * w };
        let index = |pos| start + pos * stride;
        let mut pos = 0;
        while pos < length {
            if mask[index(pos)] == 0 {
                pos += 1;
                continue;
            }
            let first = pos;
            while pos < length && mask[index(pos)] > 0 {
                pos += 1;
            }
            let before = if first > 0 { first - 1 } else { pos };
            let after = if pos < length { pos } else { before };
            if before >= length {
                continue;
            }
            let (a, b) = (index(before), index(after));
            let (color_a, color_b) = (pixels[pixel_index(a)], pixels[pixel_index(b)]);
            for k in first..pos {
                let p = index(k);
                let mix = mask[p] as f32 / 255.0 * stroke.opacity as f32;
                let t = if before == after {
                    0.0
                } else {
                    (k - before) as f32 / (after - before) as f32
                };
                let pixel = &mut pixels[pixel_index(p)];
                let sample = source.as_ref().and_then(|source| source[p]);
                if source.is_some() && sample.is_none() {
                    continue;
                }
                for channel in 0..3 {
                    let base = color_a[channel] * (1.0 - t) + color_b[channel] * t;
                    let mut replacement = sample.map_or(base, |color| color[channel]);
                    if stroke.mode == Mode::Heal
                        && let Some(source) = &source
                        && let (Some(a), Some(b)) = (source[a], source[b])
                    {
                        replacement += base - (a[channel] * (1.0 - t) + b[channel] * t);
                    }
                    pixel[channel] += (replacement - pixel[channel]) * mix;
                }
            }
        }
    }
}
