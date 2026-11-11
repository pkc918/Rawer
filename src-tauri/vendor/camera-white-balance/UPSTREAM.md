# White-balance camera calibration data

Source: rawler 0.8.0, dnglab/dnglab, `rawler/data/cameras/`.
https://github.com/dnglab/dnglab/tree/ae01bcb2d0f8a74f9dfbb9f7b5c7e315c8e668b7/rawler/data/cameras

Copyright Daniel Vogelbacher, Pedro Côrte-Real and contributors. LGPL-2.1;
see LICENSE. Only the A/D65 colour matrix numbers and exact camera identifiers
from sony/a6400.toml, sony/a7s.toml, canon/r6.toml, canon/5d.toml and nikon/d70.toml
are retained. Matrices are reshaped to row-major JSON, illuminants are recorded
as 2856 K / 6504 K, with identity camera calibration and unit analog balance.

This is a small, separately attributed dataset, not a rawler crate dependency.
It contains no sensor decoding or colour-rendering code. Rawer uses it only as
an exact-model fallback for temperature/tint coordinates and manual white-balance
adjustments. PhotoCraft sensor development and embedded-JPEG look fitting do not
consume these fallback profiles. Embedded file calibrations take priority;
unknown models have no invented profile.
