use rawer_engine::{Adjustments, OutputDepth, decode_raw, render_png};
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
    assert_eq!(
        decoded.image.pixels.len(),
        decoded.image.width as usize * decoded.image.height as usize
    );
    let preview = decoded.image.preview(600).unwrap();
    let baseline = render_png(&preview, &Default::default(), OutputDepth::Eight).unwrap();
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
    assert_eq!(fs::read(path).unwrap(), original);
}
