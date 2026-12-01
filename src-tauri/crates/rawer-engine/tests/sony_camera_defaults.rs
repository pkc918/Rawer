use rawer_engine::{Adjustments, OutputDepth, decode_raw, render_png, write_export_png};
use std::{fs, path::Path};

#[test]
#[ignore = "develops the bundled full-resolution Sony original"]
fn sony_base_development_keeps_source_and_user_adjustments_separate() {
    let path =
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../src/assets/demo/sony-a6400.ARW");
    let original = fs::read(&path).unwrap();
    let sensor = rawer_raw::decode(&original, &Default::default()).unwrap();
    let decoded = decode_raw(&path).unwrap();
    let source = decoded.image.raw_parameters.as_ref().unwrap();
    assert_eq!(source.decoder, "rawer-raw");
    assert_eq!(source.white_balance_coefficients, sensor.camera_wb);
    assert_eq!(source.baseline_exposure, sensor.baseline_exposure);
    assert!(decoded.image.base_developed);
    let coordinates = decoded
        .image
        .white_balance
        .as_ref()
        .unwrap()
        .as_shot
        .expect("bundled Sony camera must have numeric white balance coordinates");
    println!(
        "Sony a6400 as-shot: {:.2} K, tint {:.4}",
        coordinates.temperature, coordinates.tint
    );
    assert!((2000.0..=50000.0).contains(&coordinates.temperature));
    assert!(coordinates.tint.abs() <= 150.0);
    assert_eq!(
        decoded.image.pixels.len(),
        decoded.image.width as usize * decoded.image.height as usize
    );
    let preview = decoded.image.preview(600).unwrap();
    let baseline = render_png(&preview, &Default::default(), OutputDepth::Eight).unwrap();
    assert_eq!(
        baseline,
        render_png(
            &preview,
            &Adjustments {
                temperature_kelvin: Some(coordinates.temperature as f32),
                tint_absolute: Some(coordinates.tint as f32),
                ..Default::default()
            },
            OutputDepth::Eight
        )
        .unwrap()
    );
    for edit in [
        Adjustments {
            exposure: 1.0,
            ..Default::default()
        },
        Adjustments {
            temperature_kelvin: Some(5300.0),
            tint_absolute: Some(10.0),
            ..Default::default()
        },
    ] {
        assert_ne!(
            baseline,
            render_png(&preview, &edit, OutputDepth::Eight).unwrap()
        );
    }
    assert_eq!(
        baseline,
        render_png(&preview, &Default::default(), OutputDepth::Eight).unwrap()
    );
    let mut rotated_png = Vec::new();
    write_export_png(
        &decoded.image,
        &Adjustments {
            geometry: Some([0.0, 1.0, 0.0, -1.0, 0.0, 1.0, 0.0, 0.0, 1.0]),
            transpose: true,
            ..Default::default()
        },
        OutputDepth::Sixteen,
        &mut rotated_png,
    )
    .unwrap();
    let rotated = png::Decoder::new(std::io::Cursor::new(rotated_png))
        .read_info()
        .unwrap();
    assert_eq!(rotated.info().width, decoded.image.height);
    assert_eq!(rotated.info().height, decoded.image.width);
    assert_eq!(rotated.info().bit_depth, png::BitDepth::Sixteen);
    assert_eq!(fs::read(path).unwrap(), original);
}
