use crate::{Adjustments, LinearImage, Result, color};
use std::io::Write;

#[derive(Clone, Copy)]
pub enum OutputDepth {
    Eight,
    Sixteen,
}

/// v1 global, luminance-weighted tone controls. No early SDR clipping and no
/// claimed equivalence to ACR, CDL or ACES. See the explicit equations in docs.
fn gains(p: &Adjustments) -> [f32; 3] {
    let temperature = if p.temperature_kelvin.is_some() {
        0.0
    } else {
        p.temperature
    };
    let wb = [
        2.0f32.powf(temperature / 200.0),
        2.0f32.powf(
            -if p.tint_absolute.is_some() {
                0.0
            } else {
                p.tint
            } / 200.0,
        ),
        2.0f32.powf(-temperature / 200.0),
    ];
    let norm = color::luminance(wb);
    wb.map(|v| v / norm * p.exposure.exp2())
}

fn process_with(
    mut c: [f32; 3],
    p: &Adjustments,
    gains: [f32; 3],
    contrast: f32,
    white_balance: color::Matrix,
) -> [f32; 3] {
    if p.exposure == 0.0
        && p.temperature == 0.0
        && p.tint == 0.0
        && p.contrast == 0.0
        && p.highlights == 0.0
        && p.shadows == 0.0
        && p.whites == 0.0
        && p.blacks == 0.0
        && p.saturation == 0.0
        && p.vibrance == 0.0
        && white_balance == crate::white_balance::IDENTITY
    {
        return c;
    }
    c = color::apply(white_balance, c);
    c = std::array::from_fn(|i| c[i] * gains[i]);
    let y = color::luminance(c);
    if y <= 1e-10 {
        return [0.0; 3];
    }
    let z = (y / 0.18).log2();
    let shadow = 1.0 / (1.0 + (z + 1.0).exp2());
    let highlight = 1.0 / (1.0 + (1.0 - z).exp2());
    let black = shadow * shadow;
    let white = highlight * highlight;
    let ev = 2.0 * (p.shadows * shadow + p.highlights * highlight) / 100.0
        + (p.blacks * black + p.whites * white) / 100.0;
    let tone_y = 0.18 * ((z + ev) * contrast).exp2();
    c = c.map(|v| v * tone_y / y);
    let max = c.into_iter().fold(f32::NEG_INFINITY, f32::max).max(1e-8);
    let min = c.into_iter().fold(f32::INFINITY, f32::min);
    let chroma = ((max - min) / max).clamp(0.0, 1.0);
    let sat = (1.0 + p.saturation / 100.0) * (1.0 + p.vibrance / 100.0 * (1.0 - chroma));
    c = c.map(|v| tone_y + (v - tone_y) * sat);
    c
}

/// Required display conversion only. No automatic look is applied.
pub(crate) fn display_with(c: [f32; 3], matrix: color::Matrix) -> [f32; 3] {
    color::apply(matrix, c).map(|v| color::encode_srgb(v.clamp(0.0, 1.0)))
}

pub fn render_png(image: &LinearImage, p: &Adjustments, depth: OutputDepth) -> Result<Vec<u8>> {
    let mut bytes = Vec::new();
    write_png(image, p, depth, &mut bytes)?;
    Ok(bytes)
}

/// Diagnostic source view: no editor parameters or adjustment stages are read.
/// Sensor WB and camera conversion are already included in LinearImage.
pub fn write_source_png(image: &LinearImage, depth: OutputDepth, out: impl Write) -> Result<()> {
    let matrix = color::multiply(color::XYZ_TO_SRGB, color::REC2020_TO_XYZ);
    let mut encoder = png::Encoder::new(out, image.width, image.height);
    encoder.set_color(png::ColorType::Rgb);
    encoder.set_depth(match depth {
        OutputDepth::Eight => png::BitDepth::Eight,
        OutputDepth::Sixteen => png::BitDepth::Sixteen,
    });
    encoder.set_source_srgb(png::SrgbRenderingIntent::RelativeColorimetric);
    encoder.set_compression(png::Compression::Fast);
    let mut writer = encoder.write_header().map_err(|e| e.to_string())?;
    {
        let mut stream = writer.stream_writer().map_err(|e| e.to_string())?;
        let mut row = Vec::with_capacity(image.width as usize * 6);
        for pixels in image.pixels.chunks_exact(image.width as usize) {
            row.clear();
            for pixel in pixels {
                for channel in display_with(*pixel, matrix) {
                    match depth {
                        OutputDepth::Eight => row.push((channel * 255.0).round() as u8),
                        OutputDepth::Sixteen => row
                            .extend_from_slice(&((channel * 65535.0).round() as u16).to_be_bytes()),
                    }
                }
            }
            stream.write_all(&row).map_err(|e| e.to_string())?;
        }
        stream.finish().map_err(|e| e.to_string())?;
    }
    writer.finish().map_err(|e| e.to_string())
}

/// Preview and full-resolution export share this exact pixel pipeline. PNG
/// includes an sRGB chunk; 16-bit samples are written in network byte order.
pub fn write_png(
    image: &LinearImage,
    p: &Adjustments,
    depth: OutputDepth,
    out: impl Write,
) -> Result<()> {
    write_image_png(image, p, depth, out, false, None)
}

/// Crop is an output transform; preview/detail buffers remain in full-image coordinates.
pub fn write_export_png(
    image: &LinearImage,
    p: &Adjustments,
    depth: OutputDepth,
    out: impl Write,
) -> Result<()> {
    write_image_png(image, p, depth, out, true, None)
}

/// Export with an explicit output size. Resizing happens after the full adjustment
/// pipeline so crops, geometry and detail processing keep source coordinates.
pub fn write_export_png_sized(
    image: &LinearImage,
    p: &Adjustments,
    depth: OutputDepth,
    size: (u32, u32),
    out: impl Write,
) -> Result<()> {
    write_image_png(image, p, depth, out, true, Some(size))
}

fn write_image_png(
    image: &LinearImage,
    p: &Adjustments,
    depth: OutputDepth,
    out: impl Write,
    crop_output: bool,
    output_size: Option<(u32, u32)>,
) -> Result<()> {
    p.validate()?;
    let white_balance = if !image.system_rendered
        && (p.temperature_kelvin.is_some() || p.tint_absolute.is_some())
    {
        image
            .white_balance
            .as_ref()
            .ok_or("此 RAW 缺少白平衡渲染参数")?
            .matrix(p.temperature_kelvin, p.tint_absolute)?
    } else {
        crate::white_balance::IDENTITY
    };
    let gain = gains(p);
    let contrast = (p.contrast / 100.0).exp2();
    let output_matrix = color::multiply(color::XYZ_TO_SRGB, color::REC2020_TO_XYZ);
    let curves = p
        .curves
        .as_ref()
        .filter(|p| p.active())
        .map(crate::curves::CurveLut::new);
    let calibration = p
        .calibration
        .as_ref()
        .filter(|p| p.active())
        .map(crate::calibration::Calibrator::new);
    let grading = p
        .grading
        .as_ref()
        .filter(|g| g.active())
        .map(crate::grading::Grader::new);
    let optics = p
        .optics
        .as_ref()
        .filter(|o| o.active())
        .map(|o| crate::optics::Optics::new(o, image));
    let display_pixel = |index: usize| {
        let (pixel, edge) = optics
            .as_ref()
            .map_or((image.pixels[index], 0.0), |o| o.pixel(index));
        let c = if image.system_rendered {
            // Keep the system's default look; no second exposure, WB or shoulder.
            color::apply(output_matrix, pixel).map(|v| color::encode_srgb(v.clamp(0.0, 1.0)))
        } else {
            display_with(
                process_with(pixel, p, gain, contrast, white_balance),
                output_matrix,
            )
        };
        let c = optics.as_ref().map_or(c, |o| o.p.defringe(c, edge));
        let c = calibration.as_ref().map_or(c, |p| p.apply(c));
        let c = p
            .mixer
            .as_ref()
            .filter(|m| m.active())
            .map_or(c, |m| m.apply(c));
        let c = curves.as_ref().map_or(c, |lut| lut.apply(c));
        grading.as_ref().map_or(c, |g| g.apply(c))
    };
    let details = p.details.as_ref().filter(|d| d.active());
    let detail_rows = |start, end| {
        crate::details::rows(
            image.width as usize,
            image.height as usize,
            start,
            end,
            details.unwrap(),
            &display_pixel,
        )
    };
    let effects = crate::effects::Effects {
        width: image.width as usize,
        height: image.height as usize,
        p,
        luma: if p.texture != 0.0 || p.clarity != 0.0 {
            Some(if details.is_some() {
                (0..image.height as usize)
                    .step_by(64)
                    .flat_map(|y| detail_rows(y, (y + 64).min(image.height as usize)))
                    .map(crate::effects::luminance)
                    .collect()
            } else {
                image
                    .pixels
                    .iter()
                    .enumerate()
                    .map(|(index, _)| crate::effects::luminance(display_pixel(index)))
                    .collect()
            })
        } else {
            None
        },
    };
    let blur_settings = p.lens_blur.as_ref().filter(|b| b.active());
    let render_developed = || {
        let width = image.width as usize;
        let mut source = Vec::with_capacity(width * image.height as usize);
        for y in (0..image.height as usize).step_by(64) {
            let end = (y + 64).min(image.height as usize);
            let stripe = if details.is_some() {
                detail_rows(y, end)
            } else {
                (y * width..end * width).map(&display_pixel).collect()
            };
            for (i, c) in stripe.into_iter().enumerate() {
                source.push(effects.apply(c, i % width, y + i / width));
            }
        }
        source
    };
    let blur = blur_settings.map(|settings| {
        crate::lens_blur::LensBlur::new(
            render_developed(),
            image.width as usize,
            image.height as usize,
            settings,
        )
    });
    let retouched = (!p.retouch.is_empty()).then(|| {
        let width = image.width as usize;
        let height = image.height as usize;
        let mut pixels = render_developed();
        if let Some(blur) = &blur {
            for (i, color) in pixels.iter_mut().enumerate() {
                *color = blur.pixel(i % width, i / width, *color);
            }
        }
        crate::retouch::apply(&mut pixels, width, height, &p.retouch);
        pixels
    });
    let crop = p.crop.as_ref().filter(|_| crop_output);
    let geometry = p.geometry.filter(|_| crop_output);
    let (frame_width, frame_height) = if crop_output && p.transpose {
        (image.height, image.width)
    } else {
        (image.width, image.height)
    };
    if let Some(crop) = crop {
        crop.validate_bounds(frame_width, frame_height)?;
    }
    let (left, top, width, height) = if let Some(crop) = crop {
        (
            (crop.x * frame_width as f64).round() as u32,
            (crop.y * frame_height as f64).round() as u32,
            (crop.width * frame_width as f64).round().max(1.0) as u32,
            (crop.height * frame_height as f64).round().max(1.0) as u32,
        )
    } else {
        (0, 0, frame_width, frame_height)
    };
    let (output_width, output_height) = output_size.unwrap_or((width, height));
    if output_width == 0
        || output_height == 0
        || output_width > 32_768
        || output_height > 32_768
        || output_width as u64 * output_height as u64 > crate::image::MAX_PIXELS as u64
    {
        return Err("无效或过大的导出尺寸（最多 8000 万像素）".into());
    }
    let resized = output_width != width || output_height != height;
    let resample = geometry.is_some()
        || resized
        || crop.is_some_and(|p| {
            p.angle != 0.0
                || [
                    p.x * frame_width as f64,
                    p.y * frame_height as f64,
                    p.width * frame_width as f64,
                    p.height * frame_height as f64,
                ]
                .iter()
                .any(|v| (v - v.round()).abs() > 1e-7)
        });
    // Only transformed exports allocate a display buffer; ordinary crop streams stripes.
    let mut developed = if resample {
        vec![[0u16; 3]; image.pixels.len()]
    } else {
        Vec::new()
    };
    let mut masks = crate::masks::MaskRenderer::new(
        p.masks.as_ref(),
        image.width as usize,
        image.height as usize,
    )?;
    let (mask_left, mask_right) = if resample {
        (0, image.width as usize)
    } else {
        (left as usize, (left + width) as usize)
    };
    let mut mask_top = 0;
    let mut mask_end = 0;
    let mut encoder = png::Encoder::new(out, output_width, output_height);
    encoder.set_color(if geometry.is_some() {
        png::ColorType::Rgba
    } else {
        png::ColorType::Rgb
    });
    encoder.set_depth(match depth {
        OutputDepth::Eight => png::BitDepth::Eight,
        OutputDepth::Sixteen => png::BitDepth::Sixteen,
    });
    encoder.set_source_srgb(png::SrgbRenderingIntent::RelativeColorimetric);
    encoder.set_compression(png::Compression::Fast);
    let mut writer = encoder.write_header().map_err(|e| e.to_string())?;
    {
        let mut stream = writer.stream_writer().map_err(|e| e.to_string())?;
        let mut row = Vec::with_capacity(image.width as usize * 6);
        let mut stripe = Vec::new();
        let y_range = if resample {
            0..image.height as usize
        } else {
            top as usize..(top + height) as usize
        };
        let source_bottom = y_range.end;
        for y in y_range {
            if y >= mask_end {
                mask_top = y;
                mask_end = (y + 64).min(source_bottom);
                masks.prepare(mask_left, mask_right, mask_top, mask_end);
            }
            if retouched.is_none() && details.is_some() && (stripe.is_empty() || y % 64 == 0) {
                let start = y / 64 * 64;
                stripe = detail_rows(start, (start + 64).min(image.height as usize));
            }
            row.clear();
            let x_range = if resample {
                0..image.width as usize
            } else {
                left as usize..(left + width) as usize
            };
            for x in x_range {
                let index = y * image.width as usize + x;
                let result = if let Some(pixels) = &retouched {
                    pixels[index]
                } else {
                    let c = if details.is_some() {
                        stripe[(y % 64) * image.width as usize + x]
                    } else {
                        display_pixel(index)
                    };
                    let result = effects.apply(c, x, y);
                    blur.as_ref().map_or(result, |b| b.pixel(x, y, result))
                };
                let result = masks.apply(
                    (y - mask_top) * (mask_right - mask_left) + x - mask_left,
                    result,
                );
                if result.iter().any(|v| !v.is_finite()) {
                    return Err("调色结果超出可计算范围".into());
                }
                if resample {
                    developed[y * image.width as usize + x] =
                        result.map(|v| (v.clamp(0.0, 1.0) * 65535.0).round() as u16);
                    continue;
                }
                for channel in result {
                    match depth {
                        OutputDepth::Eight => row.push((channel * 255.0).round() as u8),
                        OutputDepth::Sixteen => row
                            .extend_from_slice(&((channel * 65535.0).round() as u16).to_be_bytes()),
                    }
                }
            }
            if !resample {
                stream.write_all(&row).map_err(|e| e.to_string())?;
            }
        }
        if resample {
            for y in 0..output_height {
                row.clear();
                for x in 0..output_width {
                    let u = (x as f64 + 0.5) / output_width as f64;
                    let v = (y as f64 + 0.5) / output_height as f64;
                    let mut point = crop.map_or((u, v), |crop| {
                        crop.source_point(
                            crop.x + u * crop.width,
                            crop.y + v * crop.height,
                            frame_width,
                            frame_height,
                        )
                    });
                    if let Some(m) = geometry {
                        let (x, y) = point;
                        let w = m[6] * x + m[7] * y + m[8];
                        point = if w > 1e-8 {
                            (
                                (m[0] * x + m[1] * y + m[2]) / w,
                                (m[3] * x + m[4] * y + m[5]) / w,
                            )
                        } else {
                            (f64::NAN, f64::NAN)
                        };
                    }
                    let visible = geometry.is_none()
                        || ((0.0..=1.0).contains(&point.0) && (0.0..=1.0).contains(&point.1));
                    let pixel = if visible {
                        crate::crop::sample_display(&developed, image.width, image.height, point)
                    } else {
                        [0.0; 3]
                    };
                    let alpha = [if visible { 1.0 } else { 0.0 }];
                    let alpha = if geometry.is_some() { &alpha[..] } else { &[] };
                    for channel in pixel.into_iter().chain(alpha.iter().copied()) {
                        match depth {
                            OutputDepth::Eight => row.push((channel * 255.0).round() as u8),
                            OutputDepth::Sixteen => row.extend_from_slice(
                                &((channel * 65535.0).round() as u16).to_be_bytes(),
                            ),
                        }
                    }
                }
                stream.write_all(&row).map_err(|e| e.to_string())?;
            }
        }
        stream.finish().map_err(|e| e.to_string())?;
    }
    writer.finish().map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn export_resizes_to_the_requested_output_dimensions() {
        let image = LinearImage::new(8, 4, vec![[0.18; 3]; 32]).unwrap();
        let decode = |bytes| {
            let mut reader = png::Decoder::new(std::io::Cursor::new(bytes))
                .read_info()
                .unwrap();
            let mut out = vec![0; reader.output_buffer_size().unwrap()];
            let info = reader.next_frame(&mut out).unwrap();
            (info, out)
        };
        let mut bytes = Vec::new();
        write_export_png_sized(
            &image,
            &Adjustments::default(),
            OutputDepth::Eight,
            (3, 2),
            &mut bytes,
        )
        .unwrap();
        let (info, pixels) = decode(bytes);
        assert_eq!((info.width, info.height), (3, 2));
        assert_eq!(pixels.len(), 3 * 2 * 3);
        assert!(write_export_png_sized(
            &image,
            &Adjustments::default(),
            OutputDepth::Eight,
            (0, 2),
            &mut Vec::new(),
        )
        .is_err());
    }

    #[test]
    fn rotated_export_is_opaque_full_precision_and_keeps_the_center_pixel() {
        let image =
            LinearImage::new(9, 9, (0..81).map(|i| [0.1 + i as f32 / 200.0; 3]).collect()).unwrap();
        let mut p = Adjustments::default();
        let decode = |bytes| {
            let mut reader = png::Decoder::new(std::io::Cursor::new(bytes))
                .read_info()
                .unwrap();
            let mut out = vec![0; reader.output_buffer_size().unwrap()];
            let info = reader.next_frame(&mut out).unwrap();
            (info, out)
        };
        let (_, full) = decode(render_png(&image, &p, OutputDepth::Sixteen).unwrap());
        p.crop = Some(crate::CropSettings {
            x: 2.0 / 9.0,
            y: 2.0 / 9.0,
            width: 5.0 / 9.0,
            height: 5.0 / 9.0,
            angle: 30.0,
            aspect: Some(1.0),
            locked: true,
        });
        let mut bytes = Vec::new();
        write_export_png(&image, &p, OutputDepth::Sixteen, &mut bytes).unwrap();
        let (info, rotated) = decode(bytes);
        assert_eq!(
            (info.width, info.height, info.bit_depth),
            (5, 5, png::BitDepth::Sixteen)
        );
        assert_eq!(
            &full[(4 * 9 + 4) * 6..(4 * 9 + 5) * 6],
            &rotated[(2 * 5 + 2) * 6..(2 * 5 + 3) * 6]
        );
        assert!(
            rotated
                .chunks_exact(2)
                .all(|p| u16::from_be_bytes([p[0], p[1]]) > 0)
        );
        p.crop.as_mut().unwrap().width = 1.0;
        assert!(write_export_png(&image, &p, OutputDepth::Sixteen, &mut Vec::new()).is_err());
    }
    #[test]
    fn local_adjustments_follow_source_coordinates_through_a_cropped_export() {
        let image = LinearImage::new(10, 140, vec![[0.18; 3]; 1400]).unwrap();
        let mut p: Adjustments = serde_json::from_value(serde_json::json!({"masks":{"items":[{
            "id": "mask1", "name": "蒙版 1", "enabled": true, "inverted": false,
            "adjustments": {"exposure":2,"shadows":0,"highlights":0,"saturation":0},
            "components": [
                {"kind":"linear","operation":"add","start":{"x":0.4,"y":0},"end":{"x":0.6,"y":0}},
                {"kind":"brush","operation":"subtract","radius":0.1,"feather":0,
                    "points":[{"x":0.15,"y":0.5035714}]}
            ]
        }]}}))
        .unwrap();
        let decode = |bytes| {
            let mut reader = png::Decoder::new(std::io::Cursor::new(bytes))
                .read_info()
                .unwrap();
            let mut out = vec![0; reader.output_buffer_size().unwrap()];
            reader.next_frame(&mut out).unwrap();
            out
        };
        let full = decode(render_png(&image, &p, OutputDepth::Sixteen).unwrap());
        let pixel = |x: usize, y: usize| &full[(y * 10 + x) * 6..(y * 10 + x + 1) * 6];
        assert!(pixel(2, 70) > pixel(6, 70));
        assert_eq!(pixel(1, 70), pixel(6, 70));
        p.crop = Some(crate::CropSettings {
            x: 0.1,
            y: 10.0 / 140.0,
            width: 0.8,
            height: 100.0 / 140.0,
            angle: 0.0,
            aspect: None,
            locked: false,
        });
        let mut bytes = Vec::new();
        write_export_png(&image, &p, OutputDepth::Sixteen, &mut bytes).unwrap();
        let cropped = decode(bytes);
        for y in 0..100 {
            assert_eq!(
                &cropped[y * 48..(y + 1) * 48],
                &full[((y + 10) * 10 + 1) * 6..((y + 10) * 10 + 9) * 6]
            );
        }
    }

    #[test]
    fn crop_export_preserves_depth_and_matches_full_image_adjustments() {
        let image = LinearImage::new(
            9,
            7,
            (0..63).map(|i| [0.02 + i as f32 / 200.0; 3]).collect(),
        )
        .unwrap();
        let mut p = Adjustments {
            exposure: 0.4,
            vignette: -20.0,
            details: Some(crate::DetailSettings {
                sharpening: 35.0,
                ..Default::default()
            }),
            ..Default::default()
        };
        let read = |bytes| {
            let mut reader = png::Decoder::new(std::io::Cursor::new(bytes))
                .read_info()
                .unwrap();
            assert!(reader.info().srgb.is_some());
            let mut data = vec![0; reader.output_buffer_size().unwrap()];
            let info = reader.next_frame(&mut data).unwrap();
            (info, data)
        };
        for (depth, bytes_per_pixel) in [(OutputDepth::Eight, 3), (OutputDepth::Sixteen, 6)] {
            let (_, full) = read(render_png(&image, &p, depth).unwrap());
            p.crop = Some(crate::CropSettings {
                x: 2.0 / 9.0,
                y: 1.0 / 7.0,
                width: 5.0 / 9.0,
                height: 4.0 / 7.0,
                angle: 0.0,
                aspect: None,
                locked: false,
            });
            let mut bytes = Vec::new();
            write_export_png(&image, &p, depth, &mut bytes).unwrap();
            let (info, cropped) = read(bytes);
            assert_eq!((info.width, info.height), (5, 4));
            for y in 0..4 {
                assert_eq!(
                    &cropped[y * 5 * bytes_per_pixel..(y + 1) * 5 * bytes_per_pixel],
                    &full[((y + 1) * 9 + 2) * bytes_per_pixel..((y + 1) * 9 + 7) * bytes_per_pixel]
                );
            }
            // Entering crop again requires a full preview, independent of export bounds.
            let (preview, _) = read(render_png(&image, &p, depth).unwrap());
            assert_eq!((preview.width, preview.height), (9, 7));
        }
    }
    #[test]
    fn geometry_export_applies_offsets_and_writes_transparent_edges_at_full_depth() {
        let image = LinearImage::new(4, 1, vec![[0.02; 3], [0.1; 3], [0.3; 3], [0.6; 3]]).unwrap();
        let mut bytes = Vec::new();
        let adjustments = Adjustments {
            geometry: Some([1.0, 0.0, -0.25, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0]),
            ..Default::default()
        };
        write_export_png(&image, &adjustments, OutputDepth::Sixteen, &mut bytes).unwrap();
        let read = |bytes| {
            let mut reader = png::Decoder::new(std::io::Cursor::new(bytes))
                .read_info()
                .unwrap();
            let mut data = vec![0; reader.output_buffer_size().unwrap()];
            let info = reader.next_frame(&mut data).unwrap();
            (info, data)
        };
        let (info, mut transformed) = read(bytes);
        let (_, original) = read(render_png(&image, &adjustments, OutputDepth::Sixteen).unwrap());
        assert_eq!(
            (info.width, info.color_type, info.bit_depth),
            (4, png::ColorType::Rgba, png::BitDepth::Sixteen)
        );
        assert_eq!(transformed.drain(..8).collect::<Vec<_>>(), [0; 8]);
        for (pixel, source) in transformed.chunks_exact(8).zip(original.chunks_exact(6)) {
            assert_eq!(&pixel[..6], source);
            assert_eq!(&pixel[6..], [255, 255]);
        }
    }
    #[test]
    fn lens_blur_survives_native_preview_and_sixteen_bit_export() {
        let pixels = (0..81 * 61)
            .map(|i| std::array::from_fn(|c| 0.03 + ((i * 17 + c * 31) % 97) as f32 / 120.0))
            .collect();
        let image = LinearImage::new(81, 61, pixels).unwrap();
        let settings = Adjustments {
            lens_blur: Some(crate::LensBlurSettings {
                enabled: true,
                amount: 100.0,
                ..Default::default()
            }),
            ..Default::default()
        };
        let read = |data| {
            let mut decoder = png::Decoder::new(std::io::Cursor::new(data))
                .read_info()
                .unwrap();
            let mut out = vec![0; decoder.output_buffer_size().unwrap()];
            decoder.next_frame(&mut out).unwrap();
            out
        };
        let baseline =
            read(render_png(&image, &Adjustments::default(), OutputDepth::Eight).unwrap());
        let preview = read(render_png(&image, &settings, OutputDepth::Eight).unwrap());
        let export = read(render_png(&image, &settings, OutputDepth::Sixteen).unwrap());
        assert_ne!(preview, baseline);
        let center = (30 * 81 + 40) * 3;
        assert_eq!(&preview[center..center + 3], &baseline[center..center + 3]);
        for (i, value) in preview.iter().enumerate() {
            let full = u16::from_be_bytes([export[i * 2], export[i * 2 + 1]]) as f32 / 257.0;
            assert!((full - *value as f32).abs() <= 0.51);
        }
    }

    #[test]
    fn retouch_changes_sixteen_bit_raw_export_at_the_selected_pixel() {
        let size = 64;
        let center = (32 * size + 32) * 3 * 2;
        let mut pixels = vec![[0.4; 3]; size * size];
        pixels[32 * size + 32] = [0.04; 3];
        let image = LinearImage::new(size as u32, size as u32, pixels).unwrap();
        let adjustments: Adjustments = serde_json::from_value(serde_json::json!({
            "retouch": [{
                "mode": "remove",
                "radius": 0.04,
                "points": [{"x": 32.0 / 63.0, "y": 32.0 / 63.0}],
                "feather": 0.3,
                "opacity": 1.0
            }]
        }))
        .unwrap();
        let export = |settings: &Adjustments| {
            let mut bytes = Vec::new();
            write_export_png(&image, settings, OutputDepth::Sixteen, &mut bytes).unwrap();
            let mut reader = png::Decoder::new(std::io::Cursor::new(bytes))
                .read_info()
                .unwrap();
            let mut output = vec![0; reader.output_buffer_size().unwrap()];
            reader.next_frame(&mut output).unwrap();
            output
        };
        let original = export(&Adjustments::default());
        let repaired = export(&adjustments);
        assert_ne!(&original[center..center + 6], &repaired[center..center + 6]);
        assert_eq!(&original[0..6], &repaired[center..center + 6]);
        assert_eq!(&original[0..6], &repaired[0..6]);
    }

    #[test]
    fn calibration_survives_native_eight_and_sixteen_bit_export() {
        let image =
            LinearImage::new(3, 1, vec![[0.02, 0.04, 0.08], [0.6, 0.2, 0.1], [1.0; 3]]).unwrap();
        let mut settings = Adjustments {
            calibration: Some(crate::CalibrationSettings {
                shadow_tint: 70.0,
                blue_hue: -65.0,
                red_saturation: 40.0,
                ..Default::default()
            }),
            ..Default::default()
        };
        let read = |data| {
            let mut reader = png::Decoder::new(std::io::Cursor::new(data))
                .read_info()
                .unwrap();
            let mut out = vec![0; reader.output_buffer_size().unwrap()];
            reader.next_frame(&mut out).unwrap();
            out
        };
        let baseline =
            read(render_png(&image, &Adjustments::default(), OutputDepth::Eight).unwrap());
        let preview = read(render_png(&image, &settings, OutputDepth::Eight).unwrap());
        let export = read(render_png(&image, &settings, OutputDepth::Sixteen).unwrap());
        assert_ne!(preview, baseline);
        for (i, value) in preview.iter().enumerate() {
            let full = u16::from_be_bytes([export[i * 2], export[i * 2 + 1]]) as f32 / 257.0;
            assert!((full - *value as f32).abs() <= 0.51);
        }
        settings.calibration.as_mut().unwrap().enabled = false;
        assert_eq!(
            read(render_png(&image, &settings, OutputDepth::Eight).unwrap()),
            baseline
        );
    }

    #[test]
    fn gpu_reference_vectors_match_the_current_cpu_pipeline_and_shader() {
        for text in [
            include_str!("../tests/fixtures/gpu-reference.json"),
            include_str!("../tests/fixtures/white-balance-reference.json"),
        ] {
            let reference: serde_json::Value = serde_json::from_str(text).unwrap();
            assert_eq!(reference["fragmentShader"], crate::PREVIEW_FRAGMENT_SHADER);
            let pixels = serde_json::from_value(reference["pixels"].clone()).unwrap();
            let mut image = LinearImage::new(4, 4, pixels).unwrap();
            image.white_balance =
                serde_json::from_value(reference["whiteBalance"].clone()).unwrap();
            for case in reference["cases"].as_array().unwrap() {
                let settings = serde_json::from_value(case["settings"].clone()).unwrap();
                let expected: Vec<u8> = serde_json::from_value(case["expected"].clone()).unwrap();
                let png = render_png(&image, &settings, OutputDepth::Eight).unwrap();
                let mut reader = png::Decoder::new(std::io::Cursor::new(png))
                    .read_info()
                    .unwrap();
                let mut data = vec![0; reader.output_buffer_size().unwrap()];
                let frame = reader.next_frame(&mut data).unwrap();
                assert_eq!(&data[..frame.buffer_size()], expected, "{settings:?}");
            }
        }
    }

    fn process(c: [f32; 3], p: &Adjustments) -> [f32; 3] {
        process_with(
            c,
            p,
            gains(p),
            (p.contrast / 100.0).exp2(),
            crate::white_balance::IDENTITY,
        )
    }
    fn display(c: [f32; 3]) -> [f32; 3] {
        display_with(
            c,
            color::multiply(color::XYZ_TO_SRGB, color::REC2020_TO_XYZ),
        )
    }
    #[test]
    fn exposure_is_linear_and_unbounded_until_display() {
        let p = Adjustments {
            exposure: 1.0,
            ..Default::default()
        };
        for (a, b) in process([0.1, 0.3, 1.2], &p)
            .into_iter()
            .zip([0.2, 0.6, 2.4])
        {
            assert!((a - b).abs() < 2e-6);
        }
        let neutral = Adjustments::default();
        let before = [0.1, 0.3, 1.2];
        for (a, b) in process(before, &neutral).into_iter().zip(before) {
            assert!((a - b).abs() < 2e-6);
        }
        let reduced = process(
            [2.0; 3],
            &Adjustments {
                exposure: -2.0,
                ..Default::default()
            },
        );
        assert!(
            (reduced[0] - 0.5).abs() < 1e-6,
            "highlight data survives until exposure"
        );
    }

    #[test]
    fn system_view_is_not_tone_mapped_or_primary_adjusted_twice() {
        let mut image = LinearImage::new(1, 1, vec![[0.9; 3]]).unwrap();
        image.system_rendered = true;
        let neutral = render_png(&image, &Adjustments::default(), OutputDepth::Eight).unwrap();
        let mut decoder = png::Decoder::new(std::io::Cursor::new(&neutral))
            .read_info()
            .unwrap();
        let mut pixels = vec![0; decoder.output_buffer_size().unwrap()];
        decoder.next_frame(&mut pixels).unwrap();
        assert!(pixels.iter().take(3).all(|v| v.abs_diff(243) <= 1));
        let changed = Adjustments {
            exposure: 2.0,
            contrast: 100.0,
            highlights: -80.0,
            temperature_kelvin: Some(6000.0),
            tint: 50.0,
            ..Default::default()
        };
        assert_eq!(
            neutral,
            render_png(&image, &changed, OutputDepth::Eight).unwrap()
        );
        assert!(image.preview(1).unwrap().system_rendered);
        assert!(image.region(0.5, 0.5, 1, 1).unwrap().0.system_rendered);
    }
    #[test]
    fn tone_ranges_and_neutral_color_invariants() {
        let neutral = Adjustments::default();
        for level in [0.001, 0.02, 0.18, 0.8, 4.0] {
            let c = [level; 3];
            let bright = process(
                c,
                &Adjustments {
                    shadows: 60.0,
                    ..neutral.clone()
                },
            );
            assert!(bright[0] > level);
            let dark = process(
                c,
                &Adjustments {
                    highlights: -60.0,
                    ..neutral.clone()
                },
            );
            assert!(dark[0] < level);
            let saturated = process(
                c,
                &Adjustments {
                    saturation: 100.0,
                    vibrance: 100.0,
                    ..neutral.clone()
                },
            );
            assert!((saturated[0] - saturated[1]).abs() < 1e-6);
        }
        let c = process(
            [0.4, 0.2, 0.1],
            &Adjustments {
                saturation: -100.0,
                ..neutral
            },
        );
        assert!((c[0] - c[1]).abs() < 1e-7 && (c[1] - c[2]).abs() < 1e-7);
        for c in [[-0.2, 0.5, 2.0], [4.0; 3], [0.0; 3]] {
            assert!(
                display(c)
                    .iter()
                    .all(|v| v.is_finite() && (0.0..=1.0).contains(v))
            );
        }
    }
    #[test]
    fn png_export_has_srgb_tag_correct_depth_and_matches_preview() {
        let image = LinearImage::new(2, 1, vec![[0.18; 3], [0.1, 0.4, 1.2]]).unwrap();
        let p = Adjustments {
            exposure: 0.4,
            temperature: 20.0,
            details: Some(crate::DetailSettings {
                sharpening: 65.0,
                radius: 1.4,
                luminance_noise: 35.0,
                color_noise: 25.0,
                ..Default::default()
            }),
            grading: Some(crate::GradingSettings {
                shadows: crate::ColorGrade {
                    hue: 230.0,
                    saturation: 60.0,
                    luminance: -20.0,
                },
                highlights: crate::ColorGrade {
                    hue: 35.0,
                    saturation: 45.0,
                    luminance: 15.0,
                },
                ..Default::default()
            }),
            mixer: Some(crate::MixerSettings {
                blue: crate::ColorMix {
                    hue: -40.0,
                    saturation: 35.0,
                    luminance: -20.0,
                },
                ..Default::default()
            }),
            ..Default::default()
        };
        let mut outputs = Vec::new();
        for depth in [OutputDepth::Eight, OutputDepth::Sixteen] {
            let bytes = render_png(&image, &p, depth).unwrap();
            let mut reader = png::Decoder::new(std::io::Cursor::new(bytes))
                .read_info()
                .unwrap();
            assert!(reader.info().srgb.is_some());
            let mut data = vec![0; reader.output_buffer_size().unwrap()];
            let frame = reader.next_frame(&mut data).unwrap();
            outputs.push((frame.bit_depth, data[..frame.buffer_size()].to_vec()));
        }
        assert_eq!(outputs[0].0, png::BitDepth::Eight);
        assert_eq!(outputs[1].0, png::BitDepth::Sixteen);
        for (a, b) in outputs[0].1.iter().zip(outputs[1].1.chunks_exact(2)) {
            let high = u16::from_be_bytes([b[0], b[1]]) as f32 / 65535.0;
            assert!((*a as f32 / 255.0 - high).abs() <= 1.0 / 255.0);
        }
    }

    #[test]
    fn source_defaults_are_untouched_and_manual_white_balance_remains_available() {
        for pixel in [[0.18; 3], [-0.2, 0.5, 4.0], [3.0, 2.0, 0.4]] {
            assert_eq!(process(pixel, &Adjustments::default()), pixel);
        }
        let mut image = LinearImage::new(2, 1, vec![[0.18; 3]; 2]).unwrap();
        image.white_balance = Some(crate::WhiteBalanceInput {
            camera_to_working: crate::white_balance::IDENTITY,
            xyz_to_camera: crate::white_balance::IDENTITY,
            as_shot_gains: [1.0; 3],
            as_shot: None,
            calibrations: vec![],
        });
        let baseline = render_png(&image, &Adjustments::default(), OutputDepth::Eight).unwrap();
        for settings in [
            Adjustments {
                temperature_kelvin: Some(5300.0),
                ..Default::default()
            },
            Adjustments {
                tint_absolute: Some(30.0),
                ..Default::default()
            },
        ] {
            assert_ne!(
                baseline,
                render_png(&image, &settings, OutputDepth::Eight).unwrap()
            );
        }
        assert_eq!(
            baseline,
            render_png(&image, &Adjustments::default(), OutputDepth::Eight).unwrap()
        );
    }
}
