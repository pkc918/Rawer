# Bundled RAW demo originals

All four demos are real, unmodified camera RAW files from [raw.pixls.us](https://raw.pixls.us/),
released under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).
Together they occupy about 34 MiB. No remote downloads occur while using the app.

| File             | Camera       | Recording mode                                | Source                                                                                                                                                 |
| ---------------- | ------------ | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| canon-eos-5d.CR2 | Canon EOS 5D | RAW (3:2)                                     | [Original](https://raw.pixls.us/getfile.php/1346/nice/Canon%20-%20EOS%205D%20-%20RAW%20%283:2%29.CR2)                                                  |
| canon-eos-r6.CR3 | Canon EOS R6 | 3:2                                           | [Original](https://raw.pixls.us/getfile.php/4660/nice/Canon%20-%20EOS%20R6%20-%203:2.CR3)                                                              |
| nikon-d70.NEF    | Nikon D70    | 12bit 12bit compressed (Lossy (type 1)) (3:2) | [Original](https://raw.pixls.us/getfile.php/2060/nice/Nikon%20-%20D70%20-%2012bit%2012bit%20compressed%20%28Lossy%20%28type%201%29%29%20%283:2%29.NEF) |
| sony-a7s.ARW     | Sony ILCE-7S | 14bit 14bit compressed (3:2)                  | [Original](https://raw.pixls.us/getfile.php/1582/nice/Sony%20-%20ILCE-7S%20-%2014bit%2014bit%20compressed%20%283:2%29.ARW)                             |

`sources.json` records the original download URL, license, byte count and SHA-256.
The files were verified against the repository checksums before bundling.

Vite bundles each original as a file through `?url`. On first use, the demo
loader sends those exact bytes through the normal photo import path. The native
photo library preserves the originals and extracts embedded thumbnails; opening
a demo in the desktop editor develops its sensor data using `rawer-engine`.
Thumbnails are browsing aids, not the source of the grading calculations.
Subsequent launches load saved asset IDs without reimporting the demo originals.
Browser mode retains its existing restriction: RAW development requires the desktop app.

Existing libraries migrate the four legacy JPEG fixture references in place,
using fresh default adjustments for the replacement originals, while preserving
custom project names, user imports and their adjustments. Deleted projects
and photos stay deleted. The former Unsplash JPEG fixtures have been removed.

To verify all four through native import, preview, each tonal control, and
full-resolution 16-bit PNG export:

```sh
cargo test --manifest-path src-tauri/Cargo.toml --offline \
  bundled_raw_demos_import_develop_adjust_and_export -- --ignored --nocapture
```

This heavier smoke test is opt-in; ordinary unit tests do not develop every sample.
