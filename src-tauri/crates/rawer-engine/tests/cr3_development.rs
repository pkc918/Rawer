use rawer_engine::{Adjustments, OutputDepth, decode_raw, decode_sensor_data, render_png};
use std::{fs, path::Path};

#[test]
fn cr3_rejects_invalid_containers_without_fake_sensor_data() {
    for bytes in [
        vec![],
        vec![0; 128],
        b"\0\0\0\x18ftypcrx \0\0\0\x01crx ".to_vec(),
    ] {
        assert!(decode_sensor_data(&bytes, &Default::default()).is_err());
    }
}

#[test]
#[ignore = "decodes the bundled EOS R6 CR3 sensor and develops it with PhotoCraft"]
fn eos_r6_crx_sensor_uses_photocraft_colour_and_existing_user_adjustments() {
    let path =
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../src/assets/demo/canon-eos-r6.CR3");
    let bytes = fs::read(&path).unwrap();
    let sensor = decode_sensor_data(&bytes, &Default::default()).unwrap();
    assert_eq!(
        (sensor.width, sensor.height, sensor.samples),
        (5568, 3708, 1)
    );
    assert_eq!(sensor.data.len(), 5568 * 3708);
    assert_eq!(
        (
            sensor.crop.x,
            sensor.crop.y,
            sensor.crop.width,
            sensor.crop.height
        ),
        (84, 50, 5472, 3648)
    );
    assert_eq!(sensor.camera_wb, Some([1.802734375, 1.0, 1.640625]));
    assert_eq!(sensor.black.values, [512.0; 4]);
    assert_eq!(sensor.white, [14008.0; 3]);
    assert!(sensor.color.calibrations.is_empty()); // No legacy colour matrix or look.
    assert!(sensor.data.iter().any(|v| *v > 4096));
    drop(sensor);
    let decoded = decode_raw(&path).unwrap();
    assert_eq!((decoded.image.width, decoded.image.height), (5472, 3648));
    assert!(decoded.image.base_developed);
    assert!(decoded.warnings.iter().any(|w| w.contains("colour fitted")));
    let params = decoded.image.raw_parameters.as_ref().unwrap();
    assert_eq!(params.decoder, "rawer-cr3");
    assert_eq!(params.bit_depth, Some(14));
    let preview = decoded.image.preview(512).unwrap();
    let baseline = render_png(&preview, &Default::default(), OutputDepth::Eight).unwrap();
    for settings in [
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
            render_png(&preview, &settings, OutputDepth::Eight).unwrap()
        );
    }
    assert_eq!(
        baseline,
        render_png(&preview, &Default::default(), OutputDepth::Eight).unwrap()
    );
    assert_eq!(fs::read(path).unwrap(), bytes);
    for length in [24, 37152, bytes.len() - 1] {
        assert!(decode_sensor_data(&bytes[..length], &Default::default()).is_err());
    }
}
