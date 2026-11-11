//! Browser GPU parity fixture (stdout), or a real RAW linear preview (INPUT OUTPUT.bin).
use rawer_engine::{
    Adjustments, LinearImage, OutputDepth, PREVIEW_FRAGMENT_SHADER, WhiteBalanceInput, decode_raw,
    render_png,
};
use serde_json::json;
use std::{fs, path::Path};

fn main() -> Result<(), String> {
    let args: Vec<_> = std::env::args().skip(1).collect();
    let converted = args == ["--white-balance"];
    if args.len() == 2 && args[0] == "--white-balance-info" {
        let decoded = decode_raw(Path::new(&args[1]))?;
        println!(
            "{}",
            json!({"camera":decoded.camera,"whiteBalance":decoded.image.white_balance,"rawParameters":decoded.image.raw_parameters})
        );
        return Ok(());
    }
    if args.len() == 3 && args[0] == "--detail" {
        let decoded = decode_raw(Path::new(&args[1]))?;
        let (image, x, y) = decoded.image.region(0.5, 0.5, 512, 512)?;
        let mut bytes = Vec::new();
        bytes.extend_from_slice(b"RWD1");
        for v in [
            image.width,
            image.height,
            3,
            x,
            y,
            decoded.image.width,
            decoded.image.height,
        ] {
            bytes.extend_from_slice(&v.to_le_bytes());
        }
        for pixel in &image.pixels {
            for v in pixel {
                bytes.extend_from_slice(&v.to_le_bytes());
            }
        }
        fs::write(&args[2], bytes).map_err(|e| e.to_string())?;
        fs::write(format!("{}.json",args[2]),json!({"width":decoded.image.width,"height":decoded.image.height,"whiteBalance":image.white_balance}).to_string()).map_err(|e|e.to_string())?;
        return Ok(());
    }
    if args.len() == 2 {
        let decoded = decode_raw(Path::new(&args[0]))?;
        let image = decoded.image.preview(1600)?;
        let mut bytes = Vec::new();
        bytes.extend_from_slice(b"RWR1");
        for value in [image.width, image.height, 3] {
            bytes.extend_from_slice(&value.to_le_bytes());
        }
        for pixel in &image.pixels {
            for value in pixel {
                bytes.extend_from_slice(&value.to_le_bytes());
            }
        }
        fs::write(&args[1], bytes).map_err(|e| e.to_string())?;
        fs::write(
            format!("{}.png", args[1]),
            render_png(&image, &Adjustments::default(), OutputDepth::Eight)?,
        )
        .map_err(|e| e.to_string())?;
        fs::write(
            format!("{}.json", args[1]),
            json!({"whiteBalance": image.white_balance, "rawParameters": image.raw_parameters, "baseDeveloped": image.base_developed, "warnings": decoded.warnings})
                .to_string(),
        )
        .map_err(|e| e.to_string())?;
        return Ok(());
    }
    if !args.is_empty() && !converted {
        return Err("Usage: gpu_reference [INPUT.RAW OUTPUT.bin]".into());
    }
    let mut image = LinearImage::new(
        4,
        4,
        vec![
            [0.0; 3],
            [0.001; 3],
            [0.02; 3],
            [0.18; 3],
            [0.75; 3],
            [1.0; 3],
            [4.0; 3],
            [0.1, 0.3, 1.2],
            [-0.2, 0.5, 2.0],
            [1.2, 0.1, 0.1],
            [0.1, 1.2, 0.1],
            [0.1, 0.1, 1.2],
            [0.4, 0.2, 0.1],
            [0.1, 0.4, 0.2],
            [0.2, 0.1, 0.4],
            [-0.5, -0.2, -0.1],
        ],
    )?;
    image.white_balance = Some(WhiteBalanceInput {
        xyz_to_camera: [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]],
        camera_to_working: [[1.1, -0.1, 0.0], [-0.05, 1.1, -0.05], [0.0, -0.1, 1.1]],
        as_shot_gains: [1.0 / 0.95047, 1.0, 1.0 / 1.08883],
        as_shot: None,
        calibrations: vec![],
    });
    if converted {
        let wb = image.white_balance.as_mut().unwrap();
        wb.as_shot = Some(rawer_engine::WhiteBalanceCoordinates {
            temperature: 4500.0,
            tint: 15.0,
        });
        wb.calibrations = serde_json::from_value(json!([
            {"temperature":2856,"xyzToCamera":[[0.8,0.1,0],[0,1,0],[0,0.1,0.7]],"cameraCalibration":[[1.1,0,0],[0,1,0],[0,0,0.9]],"analogBalance":[1.1,1,0.9]},
            {"temperature":6504,"xyzToCamera":[[0.9,0,0],[0.1,0.9,0],[0,0,1.1]],"cameraCalibration":[[0.9,0,0],[0,1,0],[0,0,1.1]],"analogBalance":[1.1,1,0.9]}
        ])).unwrap();
    }
    let mut settings = vec![Adjustments::default()];
    for key in [
        "exposure",
        "contrast",
        "highlights",
        "shadows",
        "whites",
        "blacks",
        "temperature",
        "tint",
        "saturation",
        "vibrance",
        "texture",
        "clarity",
        "dehaze",
        "vignette",
    ] {
        let max = if key == "exposure" { 5.0 } else { 100.0 };
        for value in [-max, max] {
            let mut parameters = serde_json::to_value(Adjustments::default()).unwrap();
            parameters[key] = json!(value);
            settings.push(serde_json::from_value(parameters).unwrap());
        }
    }
    for (grain, size, roughness) in [
        (1.0, 0.0, 0.0),
        (100.0, 25.0, 50.0),
        (100.0, 100.0, 100.0),
        (100.0, 0.0, 100.0),
    ] {
        settings.push(Adjustments {
            grain,
            grain_size: size,
            grain_roughness: roughness,
            ..Default::default()
        });
    }
    settings.push(Adjustments {
        texture: 55.0,
        clarity: -35.0,
        dehaze: 45.0,
        vignette: -70.0,
        grain: 65.0,
        exposure: 0.4,
        tint: 15.0,
        ..Default::default()
    });
    settings.push(Adjustments {
        exposure: -0.76,
        contrast: 100.0,
        highlights: -9.0,
        ..Default::default()
    });
    for kelvin in [2000.0, 2850.0, 5000.0, 10000.0, 50000.0, 6500.0] {
        settings.push(Adjustments {
            temperature_kelvin: Some(kelvin),
            ..Default::default()
        });
    }
    settings.push(Adjustments {
        temperature_kelvin: Some(5300.0),
        tint: 25.0,
        exposure: 0.4,
        saturation: 20.0,
        ..Default::default()
    });
    for tint in [-40.0, 0.0, 50.0] {
        settings.push(Adjustments {
            temperature_kelvin: Some(5300.0),
            tint_absolute: Some(tint),
            ..Default::default()
        });
    }
    settings.push(Adjustments {
        exposure: 0.7,
        temperature: 35.0,
        tint: -22.0,
        shadows: 40.0,
        highlights: -60.0,
        vibrance: 35.0,
        ..Default::default()
    });
    for channel in ["rgb", "red", "green", "blue"] {
        for points in [
            json!([{"x":0,"y":20},{"x":110,"y":170},{"x":255,"y":235}]),
            json!([{"x":20,"y":0},{"x":220,"y":255}]),
            json!([{"x":0,"y":255},{"x":90,"y":160},{"x":255,"y":0}]),
        ] {
            let mut curves = json!({});
            curves[channel] = points;
            settings.push(Adjustments {
                curves: Some(serde_json::from_value(curves).unwrap()),
                ..Default::default()
            });
        }
    }
    for region in ["shadows", "darks", "lights", "highlights"] {
        for amount in [-100, 100] {
            let mut curves = json!({"parametric":{"splits":[36,142,226]}});
            curves["parametric"][region] = json!(amount);
            settings.push(Adjustments {
                curves: Some(serde_json::from_value(curves).unwrap()),
                ..Default::default()
            });
        }
    }
    for refine in [0, 50, 100] {
        let curves = json!({"rgb":[{"x":0,"y":10},{"x":83,"y":65},{"x":163,"y":200},{"x":255,"y":245}], "blue":[{"x":0,"y":25},{"x":255,"y":240}], "parametric":{"lights":70,"shadows":-35}, "refineSaturation":refine});
        settings.push(Adjustments {
            curves: Some(serde_json::from_value(curves).unwrap()),
            texture: 35.0,
            clarity: -25.0,
            grain: 45.0,
            exposure: 0.35,
            vignette: -30.0,
            ..Default::default()
        });
    }
    for band in [
        "red", "orange", "yellow", "green", "aqua", "blue", "purple", "magenta",
    ] {
        for axis in ["hue", "saturation", "luminance"] {
            for amount in [-100, 100] {
                let mut mixer = json!({});
                mixer[band] = json!({axis: amount});
                settings.push(Adjustments {
                    mixer: Some(serde_json::from_value(mixer).unwrap()),
                    ..Default::default()
                });
            }
        }
    }
    for enabled in [true, false] {
        settings.push(Adjustments {
            mixer: Some(serde_json::from_value(json!({"enabled": enabled, "red":{"hue":85,"saturation":-60,"luminance":30}, "blue":{"hue":-75,"saturation":50,"luminance":-35}})).unwrap()),
            curves: Some(serde_json::from_value(json!({"rgb":[{"x":0,"y":12},{"x":128,"y":150},{"x":255,"y":245}]})).unwrap()),
            texture: 35.0,
            clarity: -25.0,
            grain: 30.0,
            ..Default::default()
        });
    }
    for range in ["shadows", "midtones", "highlights", "global"] {
        for hue in [0.0, 120.0, 240.0, 359.0] {
            for luminance in [-100.0, 0.0, 100.0] {
                let mut grading = json!({});
                grading[range] = json!({"hue":hue,"saturation":100,"luminance":luminance});
                settings.push(Adjustments {
                    grading: Some(serde_json::from_value(grading).unwrap()),
                    ..Default::default()
                });
            }
        }
    }
    for blending in [0, 50, 100] {
        for balance in [-100, 0, 100] {
            for amount in [0, 50, 100] {
                settings.push(Adjustments {
                    grading: Some(serde_json::from_value(json!({"blending":blending,"balance":balance,"amount":amount,"shadows":{"hue":230,"saturation":75,"luminance":-35},"midtones":{"hue":120,"saturation":25},"highlights":{"hue":35,"saturation":60,"luminance":20},"global":{"hue":300,"saturation":15}})).unwrap()),
                    curves: Some(serde_json::from_value(json!({"rgb":[{"x":0,"y":12},{"x":128,"y":150},{"x":255,"y":245}]})).unwrap()),
                    texture: 35.0, clarity: -25.0, grain: 30.0,
                    ..Default::default()
                });
            }
        }
    }
    for key in [
        "sharpening",
        "radius",
        "detail",
        "masking",
        "luminanceNoise",
        "luminanceDetail",
        "luminanceContrast",
        "colorNoise",
        "colorDetail",
        "smoothness",
    ] {
        for amount in [0.0, 50.0, 100.0] {
            let mut detail = json!({"sharpening":100,"luminanceNoise":65,"colorNoise":70});
            detail[key] = json!(if key == "radius" {
                0.5 + amount / 40.0
            } else {
                amount
            });
            settings.push(Adjustments {
                details: Some(serde_json::from_value(detail).unwrap()),
                ..Default::default()
            });
        }
    }
    for enabled in [true, false] {
        settings.push(Adjustments { details:Some(serde_json::from_value(json!({"enabled":enabled,"sharpening":150,"radius":2.4,"masking":45,"luminanceNoise":80,"colorNoise":100})).unwrap()), texture:35.0, clarity:-25.0, vignette:-30.0, grain:20.0, ..Default::default() });
    }
    for patch in [
        json!({"distortion":-100}),
        json!({"distortion":100}),
        json!({"distortion":-100,"constrainCrop":false}),
        json!({"vignette":100}),
        json!({"vignette":-100,"midpoint":0}),
        json!({"vignette":100,"midpoint":100}),
        json!({"red":100,"blue":-100}),
        json!({"removeAberration":true}),
        json!({"purpleAmount":100,"purpleHue":275,"purpleRange":90}),
        json!({"greenAmount":100,"greenHue":120,"greenRange":90}),
        json!({"enabled":false,"distortion":100,"vignette":100,"removeAberration":true}),
        json!({"profileEnabled":true,"profile":{"name":"Reference calibration","make":"Reference","model":"Fixture","distortion":[-0.12,0.02,0.005],"vignette":[0.6,0.2,0.1],"aberration":[0.002,-0.001]}}),
        json!({"profileEnabled":true,"distortionAmount":200,"vignetteAmount":0,"distortion":-20,"profile":{"name":"Reference calibration","make":"Reference","model":"Fixture","distortion":[0.12,0.02,0.005],"vignette":[0.6,0.2,0.1],"aberration":[0.002,-0.001]}}),
    ] {
        settings.push(Adjustments {
            optics: Some(serde_json::from_value(patch.clone()).unwrap()),
            ..Default::default()
        });
        settings.push(Adjustments {
            optics: Some(serde_json::from_value(patch).unwrap()),
            texture: 25.0,
            clarity: -15.0,
            exposure: 0.4,
            details: Some(
                serde_json::from_value(json!({"sharpening":60,"colorNoise":25})).unwrap(),
            ),
            ..Default::default()
        });
    }
    for key in [
        "shadowTint",
        "redHue",
        "redSaturation",
        "greenHue",
        "greenSaturation",
        "blueHue",
        "blueSaturation",
    ] {
        for value in [-100.0, 100.0] {
            let mut patch = json!({});
            patch[key] = json!(value);
            settings.push(Adjustments {
                calibration: Some(serde_json::from_value(patch).unwrap()),
                ..Default::default()
            });
        }
    }
    for enabled in [true, false] {
        settings.push(Adjustments {
            calibration: Some(serde_json::from_value(json!({"enabled":enabled,"redHue":50,"greenSaturation":-50,"blueHue":-80,"shadowTint":60})).unwrap()),
            texture: 25.0, clarity: -15.0,
            optics: Some(serde_json::from_value(json!({"distortion":-20})).unwrap()),
            grading: Some(serde_json::from_value(json!({"global":{"hue":230,"saturation":30}})).unwrap()),
            ..Default::default()
        });
    }
    let cases: Vec<_> = settings
        .into_iter()
        .map(|settings| {
            let png = render_png(&image, &settings, OutputDepth::Eight).unwrap();
            let mut reader = png::Decoder::new(std::io::Cursor::new(png))
                .read_info()
                .unwrap();
            let mut data = vec![0; reader.output_buffer_size().unwrap()];
            let frame = reader.next_frame(&mut data).unwrap();
            json!({ "settings": settings, "expected": &data[..frame.buffer_size()] })
        })
        .collect();
    println!(
        "{}",
        json!({ "width": image.width, "height": image.height, "pixels": image.pixels,
        "fragmentShader": PREVIEW_FRAGMENT_SHADER, "whiteBalance": image.white_balance, "cases": cases })
    );
    Ok(())
}
