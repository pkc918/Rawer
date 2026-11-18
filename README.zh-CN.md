<h1 align="center">
  <img src="docs/assets/rawer-wordmark.svg" alt="Rawer" width="360" />
</h1>

<p align="center"><strong>会修图，也会教你修图的 Agent。</strong></p>

Rawer 是一个专注于照片编辑的 Agent。你可以用自然语言描述想要的效果，让它通过 Rawer 的修图工具调整曝光、色彩与画面风格；也可以开启教学模式，结合自己的照片了解每一步为什么这样调整、如何影响画面，以及能带来哪些改善。AI 能力聚焦于已有照片的编辑，不涉及图像生成。

<p align="center">
  <a href="README.md">English</a> · <strong>简体中文</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/macOS-000000?style=flat-square&amp;logo=apple&amp;logoColor=white" alt="macOS" />
  <img src="https://img.shields.io/badge/Linux-FCC624?style=flat-square&amp;logo=linux&amp;logoColor=black" alt="Linux" />
  <img src="https://img.shields.io/badge/Windows-0078D4?style=flat-square" alt="Windows" />
</p>

## 功能

- **RAW 显影** — 从相机原始文件开始编辑，结合原生显影引擎与 GPU 实时预览，呈现照片的光线和色彩。
- **丰富的调色工具** — 调整曝光、白平衡、曲线、色彩混合与色彩分级，并使用细节、光学和镜头模糊工具完善画面。
- **保留原片的编辑流程** — 编辑参数独立保存，支持重置、撤销与原图对比，让每一次调整都可回溯。
- **项目与照片管理** — 每个项目对应一个本地文件夹，导入即复制原图，重命名即重命名文件夹，可直接在系统中管理照片。
- **高质量导出** — 支持全分辨率 PNG 导出，RAW 照片可导出为 8 位或 16 位 PNG。
- **AI 修图与教学** — 用自然语言描述想要的效果，由 Agent 调用 Rawer 的编辑能力完成调整。开启教学模式，了解调整思路与参数对画面的影响。

## 支持格式

桌面版 RAW 引擎支持以下格式，具体兼容性取决于相机型号、拍摄模式与压缩方式。

| 品牌 / 类型                                 | RAW 格式       | 当前支持范围                                                                                                 |
| ------------------------------------------- | -------------- | ------------------------------------------------------------------------------------------------------------ |
| Canon（佳能）                               | `.cr2`         | 全尺寸无损 JPEG RAW，以及 sRAW / mRAW。                                                                      |
| Canon（佳能）                               | `.cr3`         | 单张、四平面 RGGB 的 CRX 文件；不支持序列及其他传感器布局。                                                  |
| Sony（索尼）                                | `.arw`         | 未压缩、无损 JPEG 及 cRAW（ARW 2）；不支持 Compressed RAW 2 和 M / S 尺寸无损文件。                          |
| Nikon（尼康）                               | `.nef`、`.nrw` | 未压缩及无损 JPEG 数据；NEF 另支持 12 / 14 位无损与有损压缩。不支持 High Efficiency / High Efficiency* NEF。 |
| Fujifilm（富士）                            | `.raf`         | Bayer 与 X-Trans 数据，支持未压缩、无损压缩及有损压缩。                                                      |
| Panasonic / Leica（松下 / 徕卡）            | `.rw2`         | RawFormat 3 / 4 压缩及 RawFormat 5 打包数据；不支持 RawFormat 6 及更新版本。                                 |
| Olympus / OM System（奥林巴斯 / OM System） | `.orf`         | 未压缩 16 位数据；不支持压缩 ORF。                                                                           |
| Pentax / Ricoh（宾得 / 理光）               | `.pef`         | 未压缩及无损 JPEG 数据；不支持专有压缩 PEF。                                                                 |
| Hasselblad（哈苏）                          | `.3fr`、`.fff` | 仅接入未压缩 16 位解码，不支持压缩文件；X2D II 100C 原片超出引擎当前的 8000 万像素上限。                     |
| DNG                                         | `.dng`         | 未压缩、Deflate、无损 JPEG、有损 JPEG 及 JPEG XL；支持 Bayer CFA 与 LinearRaw。部分 DNG 特性尚不支持。       |

RAW 处理限桌面版，单张文件不超过 256 MiB，传感器最多 8000 万像素。详细限制见[解码器支持矩阵](src-tauri/vendor/rawer-raw/README.md#support-matrix)与 [Rawer CR3 接入说明](docs/color-engine.md)。

## 贡献者

感谢每一位参与 Rawer 的贡献者。

<a href="https://github.com/pkc918/Rawer/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=pkc918/Rawer" alt="Rawer 贡献者头像" />
</a>

## 鸣谢

感谢以下社区与开源项目：

- [Linux DO 社区](https://linux.do/)
- [PhotoCraft](https://github.com/storytold/photocraft)
