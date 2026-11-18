<h1 align="center">
  <img src="docs/assets/rawer-wordmark.svg" alt="Rawer" width="360" />
</h1>

<p align="center"><strong>An Agent that edits photos and teaches you along the way.</strong></p>

Rawer is an Agent focused on photo editing. Describe the look you want in natural language, and let it use Rawer's editing tools to adjust exposure, color, and the overall mood of your photos. You can also enable teaching mode to learn from your own photos: why each adjustment is made, how it affects the image, and what it improves. Its AI capabilities focus on editing existing photos and do not include image generation.

<p align="center">
  <strong>English</strong> · <a href="README.zh-CN.md">简体中文</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/macOS-000000?style=flat-square&amp;logo=apple&amp;logoColor=white" alt="macOS" />
  <img src="https://img.shields.io/badge/Linux-FCC624?style=flat-square&amp;logo=linux&amp;logoColor=black" alt="Linux" />
  <img src="https://img.shields.io/badge/Windows-0078D4?style=flat-square" alt="Windows" />
</p>

## Features

- **RAW development** — Start with your camera originals. A native development engine and real-time GPU previews bring out the light and color in your photos.
- **Versatile editing tools** — Adjust exposure, white balance, curves, color mixing, and color grading, then refine your image with detail, optics, and lens blur controls.
- **Nondestructive editing** — Keep your originals intact and save edits separately. Reset adjustments, undo changes, and compare with the original as you work.
- **Projects and photo management** — Every project is a local folder. Imports copy originals into it, renaming renames the folder, and photos can be managed directly in your file browser.
- **High-quality export** — Export full-resolution PNG images, with 8-bit and 16-bit PNG options for developed RAW photos.
- **AI editing and teaching** — Describe the result you want and let the Agent use Rawer's editing tools to make adjustments. Enable teaching mode for explanations of the editing choices and how each parameter affects your photo.

## Supported formats

The desktop RAW engine supports the formats below. Compatibility depends on the camera model, shooting mode, and compression method.

| Brand / type        | RAW formats    | Current support                                                                                                                                           |
| ------------------- | -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Canon               | `.cr2`         | Full-resolution lossless JPEG RAW, plus sRAW / mRAW.                                                                                                      |
| Canon               | `.cr3`         | Single-image, four-plane RGGB CRX files; sequences and other sensor layouts are unsupported.                                                              |
| Sony                | `.arw`         | Uncompressed, lossless JPEG, and cRAW (ARW 2). Compressed RAW 2 and reduced-size M / S lossless files are unsupported.                                    |
| Nikon               | `.nef`, `.nrw` | Uncompressed and lossless JPEG data; NEF also supports 12 / 14-bit lossless and lossy compression. High Efficiency / High Efficiency* NEF is unsupported. |
| Fujifilm            | `.raf`         | Bayer and X-Trans data, including uncompressed, lossless, and lossy compression.                                                                          |
| Panasonic / Leica   | `.rw2`         | RawFormat 3 / 4 compressed and RawFormat 5 packed data; RawFormat 6 and later are unsupported.                                                            |
| Olympus / OM System | `.orf`         | Uncompressed 16-bit data; compressed ORF is unsupported.                                                                                                  |
| Pentax / Ricoh      | `.pef`         | Uncompressed and lossless JPEG data; proprietary compressed PEF is unsupported.                                                                           |
| Hasselblad          | `.3fr`, `.fff` | Uncompressed 16-bit decoding only; compressed files are unsupported. X2D II 100C originals exceed the engine's current 80 MP limit.                       |
| DNG                 | `.dng`         | Uncompressed, Deflate, lossless JPEG, lossy JPEG, and JPEG XL; Bayer CFA and LinearRaw. Some DNG features remain unsupported.                             |

RAW processing is limited to 80 million sensor pixels and 256 MiB per file and requires the desktop app. See the [decoder support matrix](src-tauri/vendor/rawer-raw/README.md#support-matrix) and [Rawer's CR3 integration](docs/color-engine.md) for details.

## Contributors

Thank you to everyone who contributes to Rawer.

<a href="https://github.com/pkc918/Rawer/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=pkc918/Rawer" alt="Rawer contributors" />
</a>

## Acknowledgements

Special thanks to the following community and open-source project:

- [Linux DO community](https://linux.do/)
- [PhotoCraft](https://github.com/storytold/photocraft)
