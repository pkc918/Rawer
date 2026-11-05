//! Local smoke test: cargo run -p rawer-engine --example develop --release -- INPUT.CR3 OUTPUT.png
use rawer_engine::{Adjustments, OutputDepth, decode_raw, render_png, write_png};
use std::{
    fs::File,
    io::{BufWriter, Write},
    path::Path,
    time::Instant,
};

fn main() -> Result<(), String> {
    let args: Vec<_> = std::env::args().skip(1).collect();
    if !(2..=3).contains(&args.len()) {
        return Err("Usage: develop INPUT.CR2/CR3/DNG OUTPUT.png [adjustments.json]".into());
    }
    let settings = if let Some(path) = args.get(2) {
        serde_json::from_str::<Adjustments>(
            &std::fs::read_to_string(path).map_err(|e| e.to_string())?,
        )
        .map_err(|e| e.to_string())?
    } else {
        Adjustments::default()
    };
    settings.validate()?;
    let start = Instant::now();
    let decoded = decode_raw(Path::new(&args[0]))?;
    eprintln!(
        "{}: {}x{}, decoded in {:?}; {:?}",
        decoded.camera,
        decoded.image.width,
        decoded.image.height,
        start.elapsed(),
        decoded.warnings
    );
    let preview = decoded.image.preview(1600)?;
    let render_start = Instant::now();
    let bytes = render_png(&preview, &settings, OutputDepth::Eight)?;
    eprintln!(
        "{}x{} preview: {:?}, {} bytes",
        preview.width,
        preview.height,
        render_start.elapsed(),
        bytes.len()
    );
    let file = File::options()
        .write(true)
        .create_new(true)
        .open(&args[1])
        .map_err(|e| e.to_string())?;
    let mut out = BufWriter::new(file);
    write_png(&decoded.image, &settings, OutputDepth::Sixteen, &mut out)?;
    out.flush().map_err(|e| e.to_string())?;
    eprintln!("16-bit sRGB PNG written in {:?}", start.elapsed());
    Ok(())
}
