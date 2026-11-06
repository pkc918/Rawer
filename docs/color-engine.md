# Rawer RAW 调色引擎规范 v1

本版本面向相机拍摄的 RAW：解码实际传感器数据，并将编辑参数应用到浮点像素。
相机内嵌 JPEG 只继续用于项目封面和缩略图，不作为 RAW 显影或导出的数据源。
这是 Rawer 自己的版本化渲染引擎，不声称复现 Adobe Camera Raw、ACES 或 ASC CDL。

## 架构边界

| 模块                                         | 责任                                                                                            |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `src-tauri/crates/rawer-engine`              | 独立 Rust library：RAW 适配、颜色矩阵、调色、SDR 输出、PNG 编码；不依赖 Tauri、React、账户或 AI |
| `src-tauri/src/raw_render.rs`                | 应用服务：校验资产 ID、缓存预览、阻塞线程调度、Tauri 命令、导出文件                             |
| `src/features/editor/adjustments.ts`         | 前端参数边界，默认值、版本与范围校验；未来 Agent 工具也应经过此入口                             |
| `src/features/editor/adjustment-commands.ts` | 分组件的纯函数修改入口：亮、颜色、效果；UI 与未来 Agent 共用，返回完整参数，不依赖 React 或 IPC |
| `src/features/editor/raw-engine.ts`          | 原生命令客户端、合并请求、串行渲染、旧结果丢弃和对象 URL 生命周期                               |
| `src/features/editor/use-raw-preview.ts`     | React 生命周期与预览连接；没有像素调色公式                                                      |
| 编辑面板／编辑历史                           | 修改照片参数、撤销重做、持久化；不单独维护另一套面板参数                                        |

手动滑块和未来 Agent 应修改同一份照片参数，再调用同一渲染接口。
未来可以替换 CPU 实现为 GPU 实现，但需要通过同一参数版本的参考图像测试。

## 标准与自行定义的行为

| 内容                                            | 依据／边界                                                                                                           |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| RAW 文件解码、相机配置、Bayer／X-Trans 去马赛克 | 固定依赖 `rawler 0.8.0`；Bayer 使用其 PPG 路径，X-Trans 使用其双线性路径                                             |
| 相机 XYZ 颜色矩阵                               | 使用 rawler 从文件或相机数据库得到的 XYZ→camera 矩阵；参考 DNG 的相机颜色矩阵概念，但不是完整 DNG 颜色处理规范的实现 |
| 白点转换                                        | 必要时使用 Bradford 变换：将输入 D65 XYZ 适配到矩阵的标定光源后，再进入 XYZ→camera                                   |
| 工作空间                                        | **线性 Rec.2020 RGB、D65 白点、32 位浮点**。原色来自 ITU-R BT.2020；没有使用 BT.2020 视频编码曲线                    |
| 输出空间                                        | **sRGB、D65**，使用标准分段 sRGB 传递函数；PNG 写入 sRGB 色彩标记                                                    |
| 曝光单位                                        | EV；在线性工作空间乘以 `2^exposure`                                                                                  |
| 明暗、对比度、相对色温、饱和度、视图映射        | **Rawer v1 的产品定义**，公式见下文；相同数字不对应 ACR／Lightroom 的同名滑块                                        |

资料：

- [ITU-R BT.2020](https://www.itu.int/rec/R-REC-BT.2020/en)
- [W3C 色彩转换参考代码：RGB／XYZ 矩阵与 sRGB 编码](https://www.w3.org/TR/css-color-4/#color-conversion-code)
- [Adobe DNG 规范与 SDK](https://www.adobe.com/support/downloads/dng/dng_sdk.html)
- [rawler 0.8.0](https://docs.rs/rawler/0.8.0/rawler/)

## 固定处理顺序

```text
原始文件 → rawler 解码传感器数据
→ 按实际黑电平重复布局归一化 (sample-black)/(white-black)
→ 去马赛克、有效区域裁切／必要的 Fuji 旋转、默认裁切
→ 相机拍摄白平衡（以绿色通道为基准归一化增益）
→ 相机 RGB → 线性 Rec.2020 D65
→ EXIF 方向变换
→ 可选的相机空间 Kelvin 白平衡（或旧相对色温）／色调 → 曝光
→ 基于亮度的阴影／高光／黑色／白色调整 → 对比度
→ 饱和度／自然饱和度
→ Rec.2020 → XYZ D65 → 线性 sRGB
→ Rawer SDR v1 亮部肩部曲线、沿灰轴的色度压缩
→ 标准 sRGB 编码 → PNG
```

不在相机颜色转换后将所有数值裁切到 0～1。宽色域的负通道和大于 1 的亮度保留到输出阶段，
以便降低曝光时仍能使用这些数据。传感器减黑电平时，低于黑电平的噪声样本归零。
传感器已经完全饱和而丢失的数据不会凭空恢复。

相机矩阵选择顺序是 D65、D50、D55、D75、A、B、C、Daylight、Flash。
既有基线显影仍选择单个矩阵，适配到 D65，与 Rec.2020→XYZ 矩阵相乘，每行按 D65 中性白归一化，再求逆。
新增的 Kelvin 白平衡独立使用可用的 A／D50／D55／D65／D75 标定矩阵，按倒色温插值。
这是 dcraw 风格的基础矩阵标定。矩阵缺失、非有限或不可逆时返回错误，不使用单位矩阵假装正确显影。
颜色 RAW 缺失有效拍摄白平衡时也返回错误；单色传感器不需要彩色白平衡和颜色矩阵。

## 参数协议

保存／传递结构使用 camelCase。所有数值必须有限；越界或未来版本返回错误，不静默裁切。

```json
{
  "engineVersion": 1,
  "exposure": 0,
  "contrast": 0,
  "highlights": 0,
  "shadows": 0,
  "whites": 0,
  "blacks": 0,
  "temperature": 0,
  "tint": 0,
  "saturation": 0,
  "vibrance": 0
}
```

| 参数                | 范围          | 中性值／含义                                                     |
| ------------------- | ------------- | ---------------------------------------------------------------- |
| `engineVersion`     | 仅 1          | 包含解码适配、调色、视图映射的版本；未来改变视觉语义必须新增版本 |
| `exposure`          | -5～5 EV      | 0；+1 在线性数据上乘 2                                           |
| `temperatureKelvin` | 2000～50000 K | 可选；绝对 RAW 白平衡色温，缺省保持原照或旧相对编辑              |
| 其他调色参数        | -100～100     | 0；Rawer 相对单位                                                |

兼容旧项目缺少的字段：缺少 `engineVersion` 按 1 读取，其余缺失控件按 0。
新 RAW 编辑会写入版本 1。已有三个参数的旧 RAW 记录会进入新显影流程，不能保证与旧 CSS 预览相同。
变更过的引擎算法不应在未来继续复用版本 1 来悄悄改变已保存图片的效果。

### RAW 开尔文白平衡

RAW 色温控件显示 `色温` 和 `K` 单位，范围 2000～50000 K，与 Camera Raw 的 RAW 控件范围一致。
普通 JPEG／PNG 仍显示 -100～100 的相对色温，不将已烘焙白平衡伪装成绝对色温。

- 从拍摄白平衡通道增益得到 camera neutral，通过相机 ColorMatrix 反推白点。
- 在 CIE 1960 uv 空间使用 Robertson 等色温线换算 CCT；有双光源矩阵时以倒色温插值并迭代求解。
- 保留原照白点相对普朗克轨迹的偏移；从目标 K 白点和插值后的相机矩阵求目标 camera RGB 增益。
- 用目标增益与拍摄增益的比值调整相机通道，转换成工作空间矩阵；系统端将该矩阵应用于场景线性像素。
- 原生接口一次返回每张照片的原照 K、工作空间变换和倒色温采样增益表；GPU 与 CPU 使用同一份数据插值。
  拖动仍只更新 uniforms，没有新增逐次 IPC。
- 参数新增可选 `temperatureKelvin`，显式 K 设置优先于旧 `temperature`。旧项目不自动重写，继续使用 v1 相对渲染。
  旧相对温度的 K 读数只用于显示近似对应值，首次编辑 K 后切换到相机空间的绝对白平衡模型。
- `原照设置` 清除绝对 K 与相对冷暖偏移、将色调偏移归零；其余颜色和明暗参数不变。
- 没有可用校准数据时显示 `— K` 并禁用 RAW 色温输入，继续保留原照显影，不伪造 5000K 等默认值。

采用 Rawer 的相机数据库、基础矩阵模型和白点换算，不保证原照 K 数字或同 K 的像素与 Adobe 私有配置完全一致。

参考：[Camera Raw 白平衡单位与范围](https://helpx.adobe.com/camera-raw/desktop/using/make-color-tonal-adjustments-camera.html)、
[Robertson 等色温线数据与方法](https://colour.readthedocs.io/en/latest/_modules/colour/temperature/robertson1968.html)。

### 旧相对色温、色调和曝光

拍摄白平衡在相机空间执行。以下控件是在其基础上进行的创作调整，不是绝对开尔文色温：

```text
g = [2^(temperature/200), 2^(-tint/200), 2^(-temperature/200)]
g = g / dot(Rec2020_luminance_weights, g)
RGB = RGB * g * 2^exposure
```

因此 UI 明确写“相对色温”。亮度归一化只让中性输入的亮度保持一致，不保证所有颜色的亮度不变。
旧相对公式保持兼容；新 RAW 白平衡工具改用上述 Kelvin 校准。没有新增肤色识别或自动光源估计。

### 明暗与对比度

Rec.2020 的线性亮度 `Y = 0.2627002 R + 0.67799807 G + 0.059301715 B`。
令 `z = log2(Y/0.18)`，它是相对 18% 中灰的档位位置：

```text
shadowWeight    = 1 / (1 + 2^(z+1))
highlightWeight = 1 / (1 + 2^(1-z))
blackWeight     = shadowWeight²
whiteWeight     = highlightWeight²
EV = 2*(shadows*shadowWeight + highlights*highlightWeight)/100
     + (blacks*blackWeight + whites*whiteWeight)/100
newY = 0.18 * 2^((z+EV) * 2^(contrast/100))
RGB *= newY / Y
```

`0.18` 是本引擎选择的工作中灰中心，不是所有调色软件必须采用的中心。
这些是平滑的全局亮度权重，**尚非 ACR 的局部拉普拉斯／边缘保持算法**。
v1 的黑色、白色也是明暗端权重，并非 Photoshop 的黑白裁切点滑块。

### 饱和度与自然饱和度

```text
chroma = clamp((max(RGB)-min(RGB))/max(max(RGB),epsilon), 0, 1)
factor = (1+saturation/100) * (1+vibrance/100*(1-chroma))
RGB = newY + (RGB-newY)*factor
```

这是工作空间里相对灰轴的色度缩放，保持该空间的线性亮度；`saturation=-100` 输出灰度。

### 效果与分组件调参入口

`changeLightAdjustments(current, changes)`、`changeColorAdjustments(current, changes)`、
`changeEffectsAdjustments(current, changes)` 分别限制各组件可修改的字段，再经过 `engineAdjustments` 校验。
这些方法不改变传入对象、不进行渲染或持久化。直方图拖动也经过亮组件的方法。
UI 收到完整结果后走原有照片更新入口，统一产生撤销记录与项目保存。
后续 Agent 可使用同一组方法，或使用带组件名的命令分发：

```ts
const next = applyAdjustmentCommand(photo.adjustments, {
  module: "effects",
  changes: { texture: 30, clarity: 15, vignette: -20, grain: 25 },
});
// 交给应用现有的 updatePhotoAdjustments(projectId, photo.id, next) 保存及记录历史。
```

当前已经接入真实渲染的组件是亮、颜色、效果、曲线、混色器和颜色分级；其他组件尚未提供可执行命令。
Agent 的消息接收和工具注册仍由后续集成实现。

效果位于颜色与 SDR 显示变换之后，处理显示空间 sRGB。它们是 Rawer 自有算法，
控件用途与常见 RAW 编辑器相同，不承诺与 Camera Raw 私有算法逐像素一致。

| 参数             | 范围／默认  | 处理                                                      |
| ---------------- | ----------- | --------------------------------------------------------- |
| `texture`        | −100…100／0 | 短边 0.2% 半径的九点亮度细节增强或柔化                    |
| `clarity`        | −100…100／0 | 短边 2% 半径的九点局部对比度，按中间调权重处理            |
| `dehaze`         | −100…100／0 | 固定中性空气光 0.8、透射率 `2^(−0.006×dehaze)` 的散射近似 |
| `vignette`       | −100…100／0 | 平滑椭圆边缘权重；负值压暗，正值向白色提亮                |
| `grain`          | 0…100／0    | 稳定的单色颗粒，按亮度限制强度                            |
| `grainSize`      | 0…100／25   | 相对短边的噪声网格尺寸                                    |
| `grainRoughness` | 0…100／50   | 基础与较细噪声的混合比例                                  |

空间半径以短边为基准，四舍五入且至少一像素；颗粒使用固定整数哈希和图像坐标，调参时不会随机闪烁。
颗粒量为 0 时保留大小及粗糙度设置，但不影响像素；旧项目缺省值为 25、50。
全部效果量为 0 时保持原有 v1 输出。

RAW 预览在 WebGL2 中处理，支持浮点帧缓冲时先缓存基础显示结果，再采样邻域，
避免每个邻域像素重复整套调色计算；不支持时使用单次着色器路径。
普通不透明照片的有限尺寸预览复用相同着色器，透明图片及 PNG 导出使用 CPU 实现。
RAW 原生回退及 16 位导出使用 Rust 对应实现；空间效果仅额外分配一份亮度缓冲。
预览、缩略图、直方图共用处理后的画面，调参不插入 loading 或改变布局。
自然饱和度对已鲜艳颜色的影响更小，但没有肤色保护，不能宣称等同于 Adobe Vibrance。

### 点曲线与参数曲线

`PhotoAdjustments.curves` 是可选结构。旧照片缺省为线性曲线，不改变既有 v1 输出。
`changeCurveAdjustments(current, changes)` 独立于数值调参方法，按通道及参数区域合并，深复制控制点并校验。
Agent 可使用同一个入口，或发送 `module: "curves"` 命令：

```ts
applyAdjustmentCommand(photo.adjustments, {
  module: "curves",
  changes: {
    rgb: [
      { x: 0, y: 0 },
      { x: 100, y: 125 },
      { x: 255, y: 255 },
    ],
    parametric: { shadows: 20, splits: [64, 128, 192] },
  },
});
```

- `rgb`、`red`、`green`、`blue` 各保存 2～32 个 `{x,y}` 控制点，坐标为 0～255 整数，输入严格递增。
  端点可移动输入和输出以改变裁切范围，但不能删除；端点以外采用最近端点输出。
- 图线和处理采用相同的保形三次 Hermite 插值，支持非等距节点、平台及反转，不产生节点间过冲。
- `parametric` 包含 `shadows`、`darks`、`lights`、`highlights`（−100～100）及三个严格递增的 `splits`（1～254）。
  每段使用 `x + amount/100 × width/4 × sin²(πu)`，边界连续且斜率为 1，极值参数也不会反转影调顺序。
  这是 Rawer 自有的分区映射，不声称复现 Adobe 的私有参数曲线算法。
- 管线顺序为 SDR sRGB 显示值 → 参数曲线 → RGB 综合点曲线 → 独立通道点曲线 → 效果。
  `refineSaturation` 为 0～100，默认 100：在保持综合色彩强度的映射与标准逐通道综合曲线之间混合；独立 RGB 通道调色随后执行。
- 坐标标签 0～255 不代表把 RAW 变为 8 位；处理使用 4096 项浮点 LUT 与线性采样，原生导出仍为 16 位。
  LUT 只在曲线数据改变时上传 GPU（64 KiB），浮点中间帧已经包含曲线，不会在效果采样阶段重复应用。
- 曲线面板默认折叠。单击线段新增控制点，空白处不改曲线；节点可二维拖动，Shift 锁定输入，Alt 精细拖动，方向键微调。
  删除支持双击、Delete／Backspace、按钮及右键菜单；提供当前通道、参数模式与全部曲线重置。
- 图表提供实时直方图背景、网格、输入／输出渐变轴、精确数值输入、预设，以及参数分区滑块和区域高亮。
- 照片目标调整使用当前预览取样，估算曲线输入；点模式添加／选中对应节点，参数模式调整对应区域。
  裁切、非单调曲线、精细饱和度与后续效果可能让反推输入存在歧义，该工具不用于测量原始 RAW 传感器值。
  Esc 退出目标调整，画布在此模式下保持位置；切图、收起曲线或查看原图会结束目标模式。
- 拖动通过临时参数实时预览，松手一次提交一次历史，取消与 Esc 丢弃临时值。普通数值输入在确认时提交。
  支持 Cmd/Ctrl+Z 撤销、Cmd/Ctrl+Shift+Z 重做；输入框保留原生文本撤销。

### SDR 视图与输出

将像素转换到线性 sRGB 后计算亮度 Y：

```text
Y <= 0.75: targetY = Y
Y >  0.75: targetY = 0.75 + 0.25*(1-exp(-(Y-0.75)/0.25))
```

按 `targetY/Y` 缩放 RGB，再沿目标亮度的灰轴缩小色度，直到所有通道位于 sRGB 的 0～1 范围。
最后执行标准 sRGB 分段编码。`0.75`、`0.25` 是 Rawer v1 的肩部设计常数，**不是色彩标准规定的调色强度**。
这是基础 SDR 色调映射；尚无 HDR 输出、感知均匀的高级色域映射或 ACES 视图变换。

## 预览、导出与资源生命周期

- 原生 RAW 预览固定最长边 1600px，在场景线性空间做 box 平均。
- Rust 最多缓存两张线性预览；不长期缓存全尺寸浮点照片。首次打开和原尺寸导出需要完整解码。
- 首次打开通过 `load_raw_preview_pixels` 传输一次线性 RGB f32 数据，并上传 WebGL2 RGB32F 纹理。
  协议为 `RWR1` + u32 LE 宽／高／通道数（3）+ 按行 RGB f32 LE；保留负值和 HDR 高光。
- 拖动滑杆更新 GPU uniforms，曲线调整另外更新小型 LUT，通过 `preview.frag` 执行同一 v1 公式；没有逐次 IPC、PNG 编码、
  对象 URL 创建或 loading。着色器与 CPU 导出实现一起保存在 `rawer-engine`，由原生接口提供给前端。
- 每张照片只使用自己的已存参数；缺失项逐项补齐默认值。输入草稿和未接通面板的临时状态按照片隔离，切图不继承上一张设置。
- 主画布、当前缩略图和直方图读取同一份开发帧；RAW 不叠加 CSS 滤镜。更新不重置画布缩放。
- 原图对比在 GPU 上使用默认参数，不使用相机内嵌 JPEG；编辑参数会自动返回调整效果。
- WebGL2 不可用时保留原生 PNG 预览：约 70ms 合并请求、最多一个执行、丢弃过时结果；
  PNG 对象 URL 在替换／离开时释放。这个回退模式的交互速度取决于 CPU。
- 切换照片或离开编辑器会释放 GPU 纹理、着色器和 WebGL 上下文；过时加载结果不会被展示。
- 相机配置诊断留在引擎返回数据中，不在编辑界面展示技术说明或直出差异提示。
- 导出重新读取原始 RAW，通过 CPU 的相同 v1 色彩公式，流式写入 **原尺寸 16 位 sRGB PNG**。
- 默认导出至系统“图片”目录下的 `Rawer/`；唯一文件名、create_new，避免覆盖原图和已有导出。
- 同分辨率下 GPU 预览／CPU 导出的数值差异包括浮点运算与输出量化；浏览器参考测试允许 8 位通道误差不超过 2。缩图发生在非线性调色之前，所以缩略预览
  不保证逐像素等于“全尺寸调色后再缩小”的图像。
- 浏览器模式没有原生 RAW 引擎，给出桌面版提示。普通 JPEG／PNG 使用同一调色顺序生成预览、缩略图和原尺寸导出，已接通明暗、颜色、效果和曲线。

## 支持范围与已知限制

主要验证目标为 Canon CR2／CR3；其他相机通过相同 rawler 适配层进入。文件扩展名列表不是机型兼容承诺。
实际支持取决于具体机型、压缩模式、CFA、相机矩阵与拍摄白平衡。

- 当前仅接受不超过 256 MiB、8000 万像素的文件，1／3 样本通道；四颜色 CFA、Foveon 和浮点 RAW 暂不支持。
- rawler 的某些 dummy 模式仍会解码，尺寸预检并不是对恶意文件的完整隔离。真实文件初次处理仍可能有较高内存占用。
- 支持基础 Bayer／X-Trans 及 rawler 支持的特殊传感器路径；X-Trans 的双线性质量需要继续改进。
- 已有 ColorMatrix 倒色温插值；尚无完整 ForwardMatrix／CameraCalibration／AnalogBalance、DCP 创作配置、
  基线曝光补偿和镜头／Opcode 校正流程，不承诺完整 DNG 颜色规范兼容。
- 没有 Camera Raw 的同参数像素兼容性，不保证与 Canon Picture Style 或相机内嵌 JPEG 一致。
- 降噪、锐化和镜头校正等尚未接入显影计算；RAW 侧栏保留全部面板组件，未接通的控件仍作为界面交互。
- 不支持 100% 原尺寸分块预览；当前画布的 100% 是预览像素比例。
- 全尺寸 RAW 导出的 EXIF 不会随 PNG 一起保留。
- 解码错误、颜色矩阵问题或未知引擎版本会返回明确错误，保留原始照片。

## 验证

```sh
vp check
vp test
vp run build
cargo test --manifest-path src-tauri/Cargo.toml --workspace --offline
cargo clippy --manifest-path src-tauri/Cargo.toml --workspace --all-targets --offline -- -D warnings
```

测试覆盖标准矩阵／中性白与 sRGB 编码、曝光档位、超范围亮部保留、灰度与色度不变量、
版本与范围拒绝、8／16 位 PNG 色彩标记、真实 DNG 解码链路、缓存复用、原图不变、
同尺寸预览导出一致性、编辑撤销重做、过时异步结果丢弃与资源释放。

可以独立于桌面应用测试本地相机原片（输出文件必须不存在）：

```sh
cargo run --manifest-path src-tauri/Cargo.toml -p rawer-engine --example develop --release -- input.CR3 output.png
```

也可以加第三个参数 `adjustments.json` 读取上述参数协议。例子会报告解码、预览与导出耗时。
开发模式为 `rawer-engine`、`rawler` 和 PNG 编码开启单独优化，外层 Tauri 保持可调试。

### Canon 实际原片冒烟验证

以下 CC0 样本来自 [raw.pixls.us](https://raw.pixls.us/)，现作为 demo 原片打包；完整清单见 `src/assets/demo/sources.json`：

| 相机／模式              | 样本                                                                                                | 输出尺寸    | SHA-256                                                            |
| ----------------------- | --------------------------------------------------------------------------------------------------- | ----------- | ------------------------------------------------------------------ |
| Canon EOS 5D，CR2 RAW   | [1346](https://raw.pixls.us/getfile.php/1346/nice/Canon%20-%20EOS%205D%20-%20RAW%20%283%3A2%29.CR2) | 4368 × 2912 | `b30089172973388d03e192a14a63f750e22914dfc01db5713b6b3bce3c9baeee` |
| Canon EOS R6，CR3 C-RAW | [4660](https://raw.pixls.us/getfile.php/4660/nice/Canon%20-%20EOS%20R6%20-%203%3A2.CR3)             | 5472 × 3648 | `4775df76433b1e5844bc7a42b95d93efc8438c0a4cd9681e120e23fe3e3007e8` |

两份样本已通过完整传感器解码、默认调色与原尺寸 16 位 PNG 导出，并检查输出图像。
这是格式和流程验证，不是色彩准确度认证，也不代表所有 Canon 机型／压缩模式都已覆盖。

### GPU 预览与 CPU 导出一致性

`tests/raw-preview.html` 是浏览器专用验证页，不是应用入口。它加载 Rust 生成的参考数据，
对 30 组默认、单参数极值、Kelvin 端点和组合参数逐通道比较 GPU 输出（含负值、HDR 和二维方向检查）。
随后挂载实际 `EditorPage`，模拟原生像素传输，记录 IPC 次数、调参到呈现耗时、主图与缩略图校验值。
验证页中的读取和统计仅用于测试，不进入正式编辑器。

```sh
cargo run --manifest-path src-tauri/Cargo.toml -p rawer-engine --example gpu_reference --offline > src-tauri/crates/rawer-engine/tests/fixtures/gpu-reference.json
vp dev
# 浏览器打开 http://localhost:1420/tests/raw-preview.html
```

可用真实 R6 原片验证完整尺寸预览（产生的 bin/PNG 已忽略，不打包）：

```sh
cargo run --manifest-path src-tauri/Cargo.toml -p rawer-engine --example gpu_reference --offline -- src/assets/demo/canon-eos-r6.CR3 tests/fixtures/__raw-preview.bin
# 浏览器打开 http://localhost:1420/tests/raw-preview.html?raw=1
```

手动调整曝光、对比度、高光及原图对比：两份画布校验值应相同、PNG 渲染次数应保持 0，
线性像素传输次数保持 1。首次 prepare 在 React StrictMode 下可能执行两次，原生缓存避免重复解码。
本机 WebKit 验证的 23 组参数最大通道误差为 0；R6 1600px 预览的已测交互呈现耗时约 22～26ms，
该测量用于记录本次环境结果，不是对所有设备的帧率承诺。

## 八色混色器

对照 Lightroom Classic 的基础 Color Mixer（颜色视图、HSL 视图、Targeted Adjustment），
混色器使用 `PhotoAdjustments.mixer` 保存八个色段的色相／饱和度／明亮度，取值均为 -100 到 100。
缺省为启用且所有色段归零，旧照片保持原样。`enabled=false` 暂停效果并保留数值，可撤销。
UI、照片保存、历史、RAW IPC、普通图片预览和 PNG 导出使用同一参数结构。

```ts
applyAdjustmentCommand(current, {
  module: "mixer",
  changes: { orange: { saturation: -20, luminance: 10 }, blue: { hue: -15 } },
});
```

处理顺序为基础明暗／白平衡／全局饱和度 → sRGB 显示变换（RAW）→ 混色器 → 曲线 → 效果。
八色色相中心为 0、30、60、120、180、240、270、300 度；相邻中心之间使用 smoothstep 权重，
洋红与红色跨 360 度连续。所有调整从同一个输入色相计算，不会因前一个色段移动色相而重复选色。
这是 Rawer 自己的 SDR sRGB HSL 算法，并不保证与 Adobe 或 Capture One 的同参数像素相同：
色相最大偏移 ±30°；饱和度乘以 `1 + amount/100` 并限制到 [0,1]；明亮度采用
`L + amount/100 * 0.5 * 4*L*(1-L) * min(1,4*S)`，接近中性时衰减，保留黑白端点与中性灰。
GPU GLSL、Rust 浮点导出和 TypeScript 普通图片处理采用对应公式。

交互包括：八色选择、H／S／L 八色总览、双击参数名称归零、当前颜色／全部重置、修改标记、
模块独立启停对比，以及编辑器会话内只复制／粘贴混色器设置。滑杆与画面拖动先临时预览，
释放后只提交一次历史；Esc 可取消临时预览或退出画面工具。
画面目标调整以混色器之前、曲线和效果之前的像素取色，避免调过的颜色跳到另一个色段；
使用邻近色段权重联动调整，上拖增加、下拖减少，Shift 将拖动灵敏度降为 1/10。
仅在启用画面目标调整时创建取色预览，退出时释放 GPU 资源。

本轮范围是基础 Mixer；Lightroom Point Color 的自定义色样、可编辑 HSL 选区、选区可视化，
以及局部蒙版内的颜色调整尚未实现。
参考：[Adobe Color Mixer 官方说明](https://helpx.adobe.com/lightroom-classic/desktop/process-and-develop-photos/color-mixer.html)。

## 颜色分级

`PhotoAdjustments.grading` 保存阴影、中间调、高光和全局的 `hue`（0～359°）、
`saturation`（0～100）和 `luminance`（−100～100）。模块包含 `enabled`（默认 true）、
`amount`（0～100，默认 100）、`blending`（0～100，默认 50）及 `balance`（−100～100，默认 0）。
缺省分级保持原有画面；停用或总强度为 0 保留参数但跳过计算。纯色相修改也会保存，但饱和度为 0 时不染色。
`changeGradingAdjustments` 校验并不可变地合并参数；手动界面和 Agent 共用 `module: "grading"` 命令：

```ts
applyAdjustmentCommand(current, {
  module: "grading",
  changes: {
    shadows: { hue: 230, saturation: 40 },
    highlights: { hue: 35, saturation: 25 },
    blending: 65,
    balance: -15,
  },
});
```

处理顺序：基础明暗和白平衡 → sRGB 显示变换（RAW）→ 混色器 → 曲线 → **颜色分级** → 效果。
使用 Rawer 自有的显示空间分级算法，不承诺 Adobe/Capture One 私有算法或同参数像素兼容。
TS 普通图片导出、Rust RAW 8/16 位导出和 WebGL2 预览使用相同方程：

- 从输入 sRGB 计算 `Y = 0.2126R + 0.7152G + 0.0722B`。
- 影调位置 `p = clamp(Y + balance × 0.0025, 0, 1)`；宽度 `w = 0.18 + blending × 0.0027`。
  以 0、0.5、1 为中心计算 `exp(-0.5 × ((p-center)/w)²)`，将三个权重归一化。
  增大混合扩大区域重叠，正平衡扩大高光作用范围；全局权重恒为 1，不受混合和平衡影响。
- 每个色相生成纯色向量，减去它的 sRGB 加权亮度，再乘饱和度。三轮按权重相加，并加入全局色向量。
- 明亮度也按上述权重求和并限制到 −1～1。正值向白色移动最多一半距离，负值向黑色移动最多一半距离。
  基础颜色按目标亮度缩放，纯黑使用中性目标值，因此没有染色时也可以提亮黑色／压暗白色。
- 染色向量乘 `2 × targetY × (1-targetY)`，沿目标灰轴压缩至 sRGB 色域内；仅染色时保持 sRGB 加权亮度，黑白端点不变。
- 总强度在输入和最终分级结果之间插值；所有颜色计算使用浮点，量化发生在相应输出路径。

默认三轮总览，每轮可独立拖动及调整明亮度；点击影调名称进入单轮精调，全局单独显示。
外圈只调色相，Shift 拖动锁定色相，Cmd/Ctrl 锁定饱和度，Option/Alt 将移动灵敏度降至 1/10。
抓取已有手柄保留抓取偏移；精细模式从当前设置开始，避免按下时跳变。
方向键微调（Shift 大步进），Home/End 设置饱和度端点；双击色轮只清除染色，保留明亮度。
支持参数双击恢复默认、当前轮／全部重置、轮间复制粘贴和编辑器会话内跨照片复制粘贴。
独立模块启停可撤销；单轮按住对比临时关闭该轮，松开、失焦或 Esc 恢复，不写入历史。
拖动先更新临时预览，释放后只提交一次历史；Esc、指针取消、窗口失焦或丢失捕获丢弃拖动。
切图、收起面板或查看原图清除临时预览；分级设置随照片保存，不继承其他照片。

GPU/CPU 参考向量覆盖四轮多色相与明亮度极值、混合／平衡／总强度组合，以及曲线和空间效果叠加。
普通图片浏览器对照同时覆盖独立分级与混色器／曲线／效果组合；透明度保留且全透明像素跳过计算。
