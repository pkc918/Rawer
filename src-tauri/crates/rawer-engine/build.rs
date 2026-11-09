fn main() {
    println!("cargo:rerun-if-changed=src/apple_raw.m");
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos")
        && std::env::var_os("CARGO_FEATURE_APPLE_RAW_REFERENCE").is_some()
    {
        cc::Build::new()
            .file("src/apple_raw.m")
            .flag("-fobjc-arc")
            .compile("rawer_apple_raw");
        for framework in ["Foundation", "CoreImage", "CoreGraphics"] {
            println!("cargo:rustc-link-lib=framework={framework}");
        }
    }
}
