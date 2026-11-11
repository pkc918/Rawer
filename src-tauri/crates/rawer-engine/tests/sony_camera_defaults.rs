use rawer_engine::{Adjustments, OutputDepth, RawParameters, decode_raw, render_png};
use std::{fs, path::Path};
#[test]
#[ignore = "decodes the full 24 MP Sony original and compares values directly with rawler"]
fn sony_defaults_use_only_decoder_source_parameters() {
    let path =
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../src/assets/demo/sony-a6400.ARW");
    let original = fs::read(&path).unwrap();
    let source = rawler::rawsource::RawSource::new(&path).unwrap();
    let decoder = rawler::get_decoder(&source).unwrap();
    let raw = decoder
        .raw_image(&source, &Default::default(), true)
        .unwrap();
    let expected = RawParameters::from_raw(&raw);
    let decoded = decode_raw(&path).unwrap();
    assert_eq!((decoded.image.width, decoded.image.height), (6000, 4000));
    assert!(!decoded.image.system_rendered);
    let values = serde_json::to_value(decoded.image.raw_parameters.as_ref().unwrap()).unwrap();
    assert_eq!(values, serde_json::to_value(expected).unwrap());
    let json = values.to_string();
    for removed in ["temperature", "tint", "asShot", "cameraLook"] {
        assert!(!json.contains(removed));
    }
    assert_eq!(values["whiteBalanceCoefficients"][0], raw.wb_coeffs[0]);
    let input = serde_json::to_value(decoded.image.white_balance.as_ref().unwrap()).unwrap();
    for removed in [
        "asShotTemperatureKelvin",
        "asShotTint",
        "samples",
        "legacyTemperatures",
        "legacyTints",
    ] {
        assert!(input.get(removed).is_none());
    }
    assert!(decoded.image.pixels.iter().flatten().any(|v| *v > 1.0));
    let preview = decoded.image.preview(900).unwrap();
    let baseline = render_png(&preview, &Adjustments::default(), OutputDepth::Eight).unwrap();
    let edited = render_png(
        &preview,
        &Adjustments {
            exposure: 1.0,
            ..Default::default()
        },
        OutputDepth::Eight,
    )
    .unwrap();
    assert_ne!(baseline, edited);
    assert_eq!(
        baseline,
        render_png(&preview, &Adjustments::default(), OutputDepth::Eight).unwrap()
    );
    let data = render_png(&preview, &Adjustments::default(), OutputDepth::Sixteen).unwrap();
    let reader = png::Decoder::new(std::io::Cursor::new(data))
        .read_info()
        .unwrap();
    assert_eq!(reader.info().bit_depth, png::BitDepth::Sixteen);
    assert_eq!(fs::read(path).unwrap(), original);
}
