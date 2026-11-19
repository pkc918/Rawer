Source: https://github.com/storytold/photocraft
Commit: 2772ac1e77ee612479c636557e28b4128849bfbc
Upstream package: photocraft-raw 0.20.1
Local package: rawer-raw
Changes: package/directory renamed, Rust crate import identifiers updated, workspace metadata and dependencies expanded in Cargo.toml. The local JPEG look fitter retains the plausible iteration with the lowest training colour error for each ridge strength before applying upstream's held-out validation.
License: MIT OR Apache-2.0; see included license files.
