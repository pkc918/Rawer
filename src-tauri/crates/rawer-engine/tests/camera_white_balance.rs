use rawer_engine::{Adjustments, OutputDepth, decode_raw, render_png};
use std::path::Path;

#[test]
#[ignore = "develops the other four bundled full-resolution RAW originals"]
fn bundled_camera_profiles_have_numeric_coordinates_and_exact_pixel_resets() {
    for name in [
        "sony-a7s.ARW",
        "canon-eos-r6.CR3",
        "canon-eos-5d.CR2",
        "nikon-d70.NEF",
    ] {
        let path = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../../src/assets/demo")
            .join(name);
        let decoded = decode_raw(&path).unwrap();
        let coordinates = decoded
            .image
            .white_balance
            .as_ref()
            .unwrap()
            .as_shot
            .unwrap_or_else(|| panic!("missing coordinates: {name}"));
        println!(
            "{name}: {:.2} K, tint {:.4}",
            coordinates.temperature, coordinates.tint
        );
        assert!((2000.0..=50000.0).contains(&coordinates.temperature));
        assert!(coordinates.tint.abs() <= 150.0);
        let preview = decoded.image.preview(512).unwrap();
        let restored = Adjustments {
            temperature_kelvin: Some(coordinates.temperature as f32),
            tint_absolute: Some(coordinates.tint as f32),
            ..Default::default()
        };
        for depth in [OutputDepth::Eight, OutputDepth::Sixteen] {
            assert_eq!(
                render_png(&preview, &Default::default(), depth).unwrap(),
                render_png(&preview, &restored, depth).unwrap(),
                "{name}"
            );
        }
    }
}
