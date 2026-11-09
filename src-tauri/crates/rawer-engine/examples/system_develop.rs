#[cfg(target_os = "macos")]
fn main() -> Result<(), String> {
    use rawer_engine::{Adjustments, OutputDepth, SystemRawSession, render_png};
    use std::{path::Path, time::Instant};
    let args: Vec<_> = std::env::args().skip(1).collect();
    if args.len() < 2 {
        return Err("Usage: system_develop INPUT.RAW OUTPUT.png [EXPOSURE]".into());
    }
    let start = Instant::now();
    let mut session = SystemRawSession::open(Path::new(&args[0]))?;
    eprintln!("System RAW defaults: {:?}", session.info);
    let p = if let Some(value) = args.get(2) {
        match value.parse() {
            Ok(exposure) => Adjustments {
                exposure,
                ..Default::default()
            },
            Err(_) => serde_json::from_str::<Adjustments>(
                &std::fs::read_to_string(value).map_err(|e| e.to_string())?,
            )
            .map_err(|e| e.to_string())?,
        }
    } else {
        Adjustments::default()
    };
    let image = session.render(&p)?;
    eprintln!(
        "{}x{} rendered in {:?}",
        image.width,
        image.height,
        start.elapsed()
    );
    std::fs::write(
        &args[1],
        render_png(&image.preview(1600)?, &p, OutputDepth::Eight)?,
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}
#[cfg(not(target_os = "macos"))]
fn main() {
    eprintln!("System RAW development requires macOS");
}
