use rawer_engine::{Adjustments, OutputDepth, decode_raw, render_png};
use std::{fs, path::Path};

fn rgb(png: Vec<u8>) -> image::RgbImage {
    let mut reader = png::Decoder::new(std::io::Cursor::new(png))
        .read_info()
        .unwrap();
    let mut bytes = vec![0; reader.output_buffer_size().unwrap()];
    let output = reader.next_frame(&mut bytes).unwrap();
    bytes.truncate(output.buffer_size());
    image::RgbImage::from_raw(output.width, output.height, bytes).unwrap()
}
fn error(a: &image::RgbImage, b: &image::RgbImage) -> f32 {
    a.as_raw()
        .iter()
        .zip(b.as_raw())
        .map(|(a, b)| (*a as f32 - *b as f32).abs() / 255.0)
        .sum::<f32>()
        / a.as_raw().len() as f32
}

#[test]
#[ignore = "decodes the full 24 MP Sony original and compares against its camera JPEG"]
fn sony_defaults_match_camera_tones_and_keep_sensor_headroom() {
    let path =
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../src/assets/demo/sony-a6400.ARW");
    let original = fs::read(&path).unwrap();
    let mut decoded = decode_raw(&path).unwrap();
    assert_eq!((decoded.image.width, decoded.image.height), (6000, 4000));
    assert!(!decoded.image.system_rendered);
    assert_eq!(
        decoded.image.camera_look.as_ref().unwrap().source,
        "embedded-preview"
    );
    assert!(decoded.image.pixels.iter().flatten().any(|v| *v > 1.0));
    let calibration = decoded.image.white_balance.as_ref().unwrap();
    assert!((calibration.as_shot_temperature_kelvin - 4786.0).abs() < 1.0);
    assert!((calibration.as_shot_tint - 50.23).abs() < 0.2);
    let calibrated = Adjustments {
        temperature_kelvin: Some(calibration.as_shot_temperature_kelvin),
        tint_absolute: Some(calibration.as_shot_tint),
        ..Default::default()
    };
    let analysis = decoded.image.preview(900).unwrap();
    let baseline = render_png(&analysis, &Adjustments::default(), OutputDepth::Eight).unwrap();
    assert_eq!(
        baseline,
        render_png(&analysis, &calibrated, OutputDepth::Eight).unwrap(),
        "displaying as-shot coordinates must not add a second WB"
    );
    let view = rgb(baseline.clone());
    let png16 = render_png(&analysis, &Adjustments::default(), OutputDepth::Sixteen).unwrap();
    let mut reader16 = png::Decoder::new(std::io::Cursor::new(png16))
        .read_info()
        .unwrap();
    let mut bytes16 = vec![0; reader16.output_buffer_size().unwrap()];
    let output16 = reader16.next_frame(&mut bytes16).unwrap();
    for (a, b) in view
        .as_raw()
        .iter()
        .zip(bytes16[..output16.buffer_size()].chunks_exact(2))
    {
        assert!(
            (*a as f32 / 255.0 - u16::from_be_bytes([b[0], b[1]]) as f32 / 65535.0).abs()
                <= 1.0 / 255.0
        );
    }
    let source = rawler::rawsource::RawSource::new(&path).unwrap();
    let decoder = rawler::get_decoder(&source).unwrap();
    let reference = decoder
        .preview_image(&source, &Default::default())
        .unwrap()
        .unwrap()
        .resize_exact(
            view.width(),
            view.height(),
            image::imageops::FilterType::Lanczos3,
        )
        .to_rgb8();
    decoded.image.camera_look = None;
    let old = rgb(render_png(
        &decoded.image.preview(900).unwrap(),
        &Adjustments::default(),
        OutputDepth::Eight,
    )
    .unwrap());
    let old_error = error(&old, &reference);
    let new_error = error(&view, &reference);
    eprintln!(
        "Sony default camera comparison: old RGB MAE {old_error}, matched RGB MAE {new_error}"
    );
    assert!(new_error < 0.035 && new_error < old_error * 0.5);
    for settings in [
        Adjustments {
            exposure: 1.0,
            ..Default::default()
        },
        Adjustments {
            tint_absolute: Some(25.0),
            ..calibrated.clone()
        },
    ] {
        assert_ne!(
            baseline,
            render_png(&analysis, &settings, OutputDepth::Eight).unwrap()
        );
    }
    assert_eq!(
        baseline,
        render_png(&analysis, &Adjustments::default(), OutputDepth::Eight).unwrap()
    );
    assert_eq!(original, fs::read(path).unwrap());
}
