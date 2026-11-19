# 显影与调参链路

实现分为三个模块，已有调参组件通过原来的参数适配器工作。

| 模块     | 文件                                                    | 职责                                                                                       |
| -------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| RAW 解析 | `src-tauri/crates/rawer-engine/src/decode.rs`           | 调用 `rawer-raw`，保留传感器数据、拍摄白平衡、黑白电平、颜色校准、裁切与基础曝光           |
| 基础显影 | `src-tauri/crates/rawer-engine/src/base_develop.rs`     | PhotoCraft 去马赛克、拍摄白平衡、基础曝光与相机外观；转换至编辑器工作空间                  |
| 用户调参 | `src-tauri/crates/rawer-engine/src/user_adjustments.rs` | 将用户曝光、影调、白平衡、曲线、混色、分级、细节、光学、效果、镜头模糊和校准叠加到基础画面 |

## 上游依赖

`rawer-raw` 与预览色彩管理所用的 `rawer-cms` 来自
[PhotoCraft](https://github.com/storytold/photocraft)，固定提交
`2772ac1e77ee612479c636557e28b4128849bfbc`，版本 0.20.1。
源码保存在 `src-tauri/vendor`，本地包名和 Rust 导入名已统一为 Rawer 命名，算法与 ICC 数据保留上游内容；包的 Cargo workspace 元数据展开为独立依赖。各包包含上游提交说明、MIT 与 Apache-2.0 许可证。

项目已移除 `rawler` crate 依赖。其他格式使用 PhotoCraft 解析；CR3 的 CRX 解压由独立的 `src-tauri/crates/rawer-cr3` 完成，统一输出 PhotoCraft `Sensor`。所有格式的基础显影均使用 PhotoCraft。

`rawer-cr3/src/crx` 从 rawler 0.8.0 的 CRX 算法适配，保留原作者署名及 LGPL-2.1 许可证，并补充输入尺寸、分块数量与字节范围检查。容器和元数据适配代码分别位于 `container.rs` 和 `metadata.rs`。它不包含原先的色彩矩阵、去马赛克、白平衡显影或色调映射实现；色彩拟合与显影仍由 PhotoCraft 负责。来源与修改说明见包内 `UPSTREAM.md`。

## 基础显影

使用 PhotoCraft 的 AsShot 白平衡、默认去马赛克方式、文件基础曝光和相机配置。文件缺少白平衡时，PhotoCraft 可以进行灰世界估计并返回提示。

带颜色校准的文件直接使用校准。没有校准且不是单色传感器时，按照上游方案从内嵌 JPEG 拟合矩阵与色调曲线；拟合使用方向校正后的 sRGB 像素。ICC、Adobe RGB、ProPhoto 预览先经 PhotoCraft CMS 转为 sRGB。拟合拒绝时保留上游基础渲染并返回原因。

PhotoCraft 输出 16 位 ProPhoto RGB、D50、gamma 1.8。适配层解码 gamma，通过 Bradford D50→D65 适配，再转换为线性 Rec.2020 浮点数据。相机外观此时已包含在基础画面中，不会在后续调参或显示时重复应用。

这份工作数据已经包含基础外观，不能再称为未经映射的传感器场景数据。PhotoCraft 的高光裁切、16 位输出和拟合精度限制同样适用；不保证逐像素匹配相机内嵌 JPEG。

## 默认值与用户调参

`source.rawParameters` 保存原始解析参数。用户 `defaults` / `values` 单独保存；有有效拍摄白点或相机标定时，初始化为转换得到的原照 Kelvin、Tint。曝光、对比度等初始为中性值；缺少可靠白点和标定时 RAW 色温、色调保持空值，已有用户编辑保留。

默认曝光为 0 表示额外曝光为零，基础曝光已经进入基础显影。默认白平衡使用拍摄系数；有有效白点或相机标定时，控件显示转换后的原照色温与色调，原照模式仍不附加白平衡变换。

用户调参沿用现有 Rawer CPU/GPU 数学模型，并非复制 PhotoCraft 全部 Camera Raw UI。Kelvin/Tint 通过单独的白平衡适配器作用于基础画面，属于显影后的色彩调整；曲线存在时，它不等同于重新从传感器执行白平衡。预览、细节预览和导出均读取同一份不可变基础画面，重置恢复到基础显影。

GPU 着色器位于 `preview.frag`，CPU 与 PNG 导出位于 `user_adjustments.rs`。原先用于直接显示 JPEG 和绕过调参的诊断开关已清理。颜色区撤掉此前功能接入时新增的配置文件行和影调预览，恢复原有色调量程；缺少可靠白点和标定时，色温、色调保持为空但仍可手动输入；有标定时初始化为转换坐标。

## 格式与输出边界

CR3 当前接入单张、四平面 RGGB 的 CRX 传感器解码，支持 codec 0x100/0x200、0–3 级子带。压缩数据来自校验过的 BMFF sample table 与 mdat 范围；裁切读取 CDI1/IAD1，白平衡、黑白电平读取 CTMD ColorData。相机外观通过 PhotoCraft 从内嵌 JPEG 拟合，内嵌 JPEG 不替代传感器像素。

已用内置 EOS R6 C-RAW 文件验证：5568×3708 传感器，5472×3648 裁切，14 位，拍摄白平衡 `[1.802734375, 1, 1.640625]`，黑电平 512、白电平 14008。其他机型/压缩变体仍需样本验证；未知 ColorData、CRM、连拍序列和不支持的布局明确返回错误，不猜测参数。扩展名列表不是完整机型兼容承诺。

原片上限 256 MiB，传感器最多 8000 万像素。预览、细节区域与导出共享缓存的基础图像。最终显示和 PNG 导出转换为 sRGB，16 位 PNG 采用标准大端样本及 sRGB 标记。原文件字节不受调参影响。

## 每张照片的配置文件

桌面版在项目文件夹中的原图旁保存一个同名 XMP，例如 `IMG_0001.ARW` 对应 `IMG_0001.xmp`。每个项目是照片库默认目录下的一个文件夹，文件夹名就是项目名；项目内的图片文件直接位于该文件夹中。导入会把原图复制到项目文件夹，重命名项目会重命名对应文件夹，同一文件名的再次导入会得到新的文件名，因此不会共享配置。配置文件因此位于项目文件夹内，而非导入前的来源目录。

内部 IPC 文档仍为 `{ version: 1, editorState: PhotoEditorState }`；磁盘中使用 XMP RDF/XML 的 `rawer:Edits` 结构，命名空间 URI 为 `https://rawer.app/ns/edits/1.0/`。`editorState.source` 单独保存来源和解析信息，`defaults` 与 `values` 使用相同的组件分组结构：前者是重置基线，后者是最后一次提交的用户调色。平铺的 `PhotoAdjustments` 只用于渲染适配及旧数据迁移。

各组件保存为独立 RDF 结构，曲线、矩阵和笔触等使用有序的 `rdf:Seq`。简单值使用 `rdf:value` 和 Rawer 的 `kind` 限定符区分数字、布尔、字符串与空值，因此 RAW 色温的空值、关闭组件保留的数值以及数值精度都可以完整恢复；文件中没有把整份 JSON 塞进一个文本字段。读写按命名空间 URI 识别字段，不依赖前缀拼写，并支持 XMP 工具把限定符展开为 `rdf:value` 子节点的形式。

现有 XMP 只替换 Rawer 自己的 `Edits` 属性，其他软件的字段、命名空间、注释和包裹信息保留原始字节。Rawer 的调色字段不会冒充 Adobe `crs` 参数，XMP 容器一致不等于 Lightroom/Camera Raw 能复现 Rawer 的显影。

XMP 是桌面版唯一的调色配置来源。不读取、迁移或归档旧 `.rawer.json`、JSON 备份，以及旧项目索引里残留的调色字段；没有 XMP 时使用正常的初始参数。旧文件保持原样，不会被删除。项目目录元数据、照片标识和拍摄元数据缓存保存在项目内的 `.rawer/` 隐藏目录中。损坏或未知版本的 XMP 会返回错误，不回退到旧 JSON，也不会被默认值覆盖。

| 字段          | 对应组件与内容                                                    |
| ------------- | ----------------------------------------------------------------- |
| `light`       | 光线：曝光、对比度、高光、阴影、白色、黑色                        |
| `color`       | 颜色：白平衡模式、色温坐标、色温、色调、自然饱和度、饱和度        |
| `effects`     | 效果：纹理、清晰度、去朦胧、暗角、颗粒及颗粒尺寸/粗糙度           |
| `curves`      | 曲线：RGB 和各通道控制点、参数曲线和分区、饱和度优化              |
| `mixer`       | 混色器：启用状态及各色相的色相/饱和度/明亮度                      |
| `grading`     | 颜色分级：启用状态、阴影/中间调/高光/全局色轮、强度、混合、平衡   |
| `details`     | 细节：启用状态、锐化与降噪开关、对应强度/半径/细节/蒙版等         |
| `optics`      | 光学：启用状态、配置校正、畸变、暗角、色差及裁切设置              |
| `lensBlur`    | 镜头模糊：启用状态、深度来源/深度图、焦点范围、散景、深度修正笔触 |
| `calibration` | 校准：启用状态、阴影色调及三原色的色相/饱和度                     |

组件关闭时仍保留其参数，重新启用后继续使用原值。类型与参数适配位于 `editor-parameters.ts`，IPC 文档边界位于 `photo-edit-document.ts`，原生文件读写位于 `photo_edits.rs`，XMP 结构、解析及保留第三方内容的合并逻辑位于 `xmp_edits.rs`。

打开照片时先读取配置，再生成首次显影请求；主画布在等待期间显示可用的内嵌 JPEG 和加载状态，原尺寸显影完成后切换到应用保存参数的结果。GPU 画布挂入 DOM 后会使渲染缓存失效并在下一帧重绘，避免离屏缓冲在显示切换中丢失后仍被视为可用帧。GPU 上下文丢失时清理该渲染器并切换到原生显影预览，等待期间显示加载状态。滑块松手后提交一次，保存队列合并短时间内的改动，只写变化的配置，并以临时文件加重命名替换原文件。本地编辑模式也写入对应原图的配置，再次打开相同文件名和相同字节的原片会复用该记录。

项目列表不再由中心索引维护，而是扫描默认照片库目录下的项目文件夹；每个文件夹内的 `.rawer/project.json` 保存稳定的项目 ID、创建时间和照片文件到稳定资源 ID 的映射。全新照片库首次启动时只创建一个空的 `默认项目` 文件夹，不再内置任何示例图片。启动或用户主动刷新时扫描目录并建立进程内索引，单张照片的读取、缩略图和显影不再遍历其他项目。图库启动只读取 EXIF 与内嵌 JPEG，并把预览流缓存到 `.rawer/previews/`；完整 RAW 传感器解码只发生在打开编辑器时，首次缩略图生成也不再解码整张高分辨率预览。新建、导入、重命名和删除等结构调整在文件操作成功后立即原子写入对应的 `project.json`；调色参数不写入 `project.json`，而是继续通过防抖队列写入原图旁的 XMP。外部新增的图片会在下一次工作区刷新时被发现。读取旧版 `workspace.json` 时仅迁移项目和照片信息，不迁移其中的调色参数。配置文件损坏、版本未知或原片标识不匹配时返回错误，不以默认值覆盖文件。浏览器版继续使用 IndexedDB 保存项目，无法通过普通文件输入框自动写入磁盘旁车文件。

浏览器回归页 `tests/editor-opening.html` 使用真实的编辑组件、渲染器和项目 Hook，并模拟原生存储/像素 IPC，检查解码期间主画布显示内嵌预览、实际显示像素、配置优先级、组件开关/深度笔触保存和重新打开后的像素一致性。`?clearOnAttach&contextLoss` 额外模拟画布挂载时丢失缓冲，并触发实际 GPU 上下文丢失，验证重绘及原生预览恢复。Rust 测试覆盖 XMP 往返、嵌套数组/空值/Unicode、命名空间别名、第三方元数据保留、忽略旧 JSON/索引调色、原图不变及损坏文件保护。

解析状态复用直方图下方固定高度的提示行，不在正常加载期间添加或移除侧栏消息卡片；侧栏同时预留滚动条空间。缩略图按照片尺寸与方向预留图框，保留初始图片节点，等完整快照画好后再显示并淡入；不会先换成空白画布，也不会因显影尺寸变化挤动其他缩略图。独立的 `use-thumbnail-frames.ts` 最多每秒生成 10 次、长边 320 像素的快照，LRU 上限为 64 张。`?layout&differentAspect` 回归会逐帧测量侧栏与缩略图几何尺寸、统计空白帧，并确认调色仍能更新缩略图。

## 原照色温与色调坐标

`temperature.rs` 参考 Adobe DNG SDK `dng_temperature::Set_xy_coord` / `Get_xy_coord` 的 Robertson 等温线方法独立实现白点 xy 与 Temperature/Tint 的转换；共享数据表位于 `temperature-table.json`，GPU 和原生导出使用同一张表。算法参考：[Adobe SDK 源码公开覆盖报告](https://storage.googleapis.com/oss-fuzz-coverage/dng_sdk/reports/20260920/linux/src/dng_sdk/source/dng_temperature.cpp.html)。项目没有打包 Adobe SDK 源码或二进制。

来源白点使用拍摄白平衡系数与相机标定求解，考虑 ColorMatrix、CameraCalibration、AnalogBalance 和双光源倒色温插值；有效 AsShotWhiteXY 也可直接转换。结果通过 `whiteBalance.asShot` 返回，并以 `editorState.source.whiteBalanceCoordinates` 保存在 XMP 中。原始解析字段仍保留在 `rawParameters`，不把标定光源温度当作拍摄色温，也不使用 JPEG 外观拟合矩阵猜测拍摄光源。缺少有效白点和标定、矩阵不可逆、转换不收敛或坐标超出支持范围时，返回不可用状态并保留原照显影。

控件的原照数值是显示与重置基准；`as-shot` 模式不把它们再次应用到画面。自定义白平衡按目标坐标相对于原照基准计算增益，使首次微调连续，并保证恢复原照坐标得到单位变换。旧 XMP 的额外调色保留，有标定结果时只补齐未修改的基准值；没有新解析结果时使用已保存的来源坐标。RAW 的绝对色温、色调与 JPEG 的相对调节仍分别处理。坐标与 Adobe Camera Raw 的最终数值一致性还取决于使用的相机配置，采用同一转换方法不代表复制 Adobe 的相机配置。

原生测试验证标准白点、双光源插值、DNG 实际解码及 8/16 位原照像素不变；`white-balance-reference.json` 保存原生生成的白平衡像素参考，可用 `gpu_reference --white-balance` 重新生成候选数据。`tests/raw-preview.html?coordinates` 验证这些参考与 GPU 的一致性；`tests/editor-opening.html?coordinates&layout&clearOnAttach&contextLoss` 验证数值初始化、调色、重置、XMP 重开和画布恢复。

颜色组件直接显示色温、色调，并提供单个“重置白平衡”按钮；不再显示“原照设置／自定义”模式切换。数值调整立即生效，按钮同时恢复两项原照值，双击各滑块只恢复该项。内部白平衡状态仍用于兼容已有 XMP 和防止原照系数被重复应用。

对于文件未携带颜色标定的机型，`camera_white_balance.rs` 按 Make/Model 精确匹配独立的白平衡标定表。目前覆盖项目内的 Sony ILCE-6400（含 6400A）、ILCE-7S、Canon EOS R6、EOS 5D 和 Nikon D70；不匹配未知型号或近似名称。数据及其 LGPL-2.1 来源说明见 `src-tauri/vendor/camera-white-balance/UPSTREAM.md`。仅保留标定数字，不引入 rawler 解码依赖或显影代码。该表在基础像素生成后才参与白平衡坐标和用户调节，原片解码、PhotoCraft 基础显影及 JPEG 外观拟合不读取此表；文件自身的标定优先。
