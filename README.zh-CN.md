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

<p align="center">
  <img src="docs/assets/rawer-light-dark.png" alt="Rawer 浅色与深色界面" width="880" />
</p>

## 功能

- **RAW 显影** — 使用原生 RAW 引擎打开相机原片，并通过 GPU 实时预览调整效果。
- **影调与色彩** — 调整光线、白平衡、曲线、支持画面目标调整的混色器、颜色分级、效果、细节、光学、镜头模糊与校准；各模块支持重置、复制粘贴和前后对比。
- **裁剪与几何** — 按比例裁剪、拉直、旋转或翻转，并使用 Upright 与引导线校正透视。
- **蒙版与选区** — 使用画笔、线性渐变和径向渐变；按颜色、明亮度或深度创建范围选区；也可创建主体、天空、背景、风景、物体和人物智能蒙版。
- **修饰** — 移去、修复和仿制画面中的斑点或物体，并支持自动检测灰尘。
- **AI 修图与教学** — 用自然语言描述想要的效果，由 Agent 完成调整、裁剪、蒙版、镜头模糊和修饰。教学模式会解释每一步的依据；对话支持附件、模型选择和多 AI 服务商。
- **非破坏性编辑** — 调色参数保存在原图旁的 XMP 文件中，支持撤销、重做、原图对比、直方图与溢出警告，并可在胶片栏中切换照片。
- **项目与导出** — 以本地文件夹管理项目；预览最终渲染效果；按宽、高或百分比调整导出尺寸；可选写入版权与联系信息；导出 PNG（RAW 为 16 位）或 JPEG。

## 支持格式

桌面版支持以下 RAW 格式：

| 品牌 / 类型                                 | RAW 格式       |
| ------------------------------------------- | -------------- |
| Canon（佳能）                               | `.cr2`、`.cr3` |
| Sony（索尼）                                | `.arw`         |
| Nikon（尼康）                               | `.nef`、`.nrw` |
| Fujifilm（富士）                            | `.raf`         |
| Panasonic / Leica（松下 / 徕卡）            | `.rw2`         |
| Olympus / OM System（奥林巴斯 / OM System） | `.orf`         |
| Pentax / Ricoh（宾得 / 理光）               | `.pef`         |
| Hasselblad（哈苏）                          | `.3fr`、`.fff` |
| DNG                                         | `.dng`         |

## 参与贡献

开发环境、代码规范、测试与 PR 流程请参阅 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 贡献者

感谢每一位参与 Rawer 的贡献者。

<a href="https://github.com/pkc918/Rawer/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=pkc918/rawer" alt="Rawer 贡献者头像" />
</a>

## 鸣谢

感谢以下社区与开源项目：

- [Linux DO 社区](https://linux.do/)
- [PhotoCraft](https://github.com/storytold/photocraft)
