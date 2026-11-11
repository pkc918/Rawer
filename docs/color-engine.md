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

`source.rawParameters` 保存源参数。用户 `defaults` / `values` 单独保存，初始化不反推或填入拍摄 Kelvin、Tint。曝光、对比度等初始为中性值；RAW 色温、色调保持空值，已有用户编辑保留。

默认曝光为 0 表示额外曝光为零，基础曝光已经进入基础显影。默认白平衡使用拍摄系数，控件没有额外白平衡输入时保持它。

用户调参沿用现有 Rawer CPU/GPU 数学模型，并非复制 PhotoCraft 全部 Camera Raw UI。Kelvin/Tint 通过单独的白平衡适配器作用于基础画面，属于显影后的色彩调整；曲线存在时，它不等同于重新从传感器执行白平衡。预览、细节预览和导出均读取同一份不可变基础画面，重置恢复到基础显影。

GPU 着色器位于 `preview.frag`，CPU 与 PNG 导出位于 `user_adjustments.rs`。原先用于直接显示 JPEG 和绕过调参的诊断开关已清理。颜色区撤掉此前功能接入时新增的配置文件行和影调预览，恢复原有色调量程；色温、色调为空时仍可手动输入，不会自动填入推算值。

## 格式与输出边界

CR3 当前接入单张、四平面 RGGB 的 CRX 传感器解码，支持 codec 0x100/0x200、0–3 级子带。压缩数据来自校验过的 BMFF sample table 与 mdat 范围；裁切读取 CDI1/IAD1，白平衡、黑白电平读取 CTMD ColorData。相机外观通过 PhotoCraft 从内嵌 JPEG 拟合，内嵌 JPEG 不替代传感器像素。

已用内置 EOS R6 C-RAW 文件验证：5568×3708 传感器，5472×3648 裁切，14 位，拍摄白平衡 `[1.802734375, 1, 1.640625]`，黑电平 512、白电平 14008。其他机型/压缩变体仍需样本验证；未知 ColorData、CRM、连拍序列和不支持的布局明确返回错误，不猜测参数。扩展名列表不是完整机型兼容承诺。

原片上限 256 MiB，传感器最多 8000 万像素。预览、细节区域与导出共享缓存的基础图像。最终显示和 PNG 导出转换为 sRGB，16 位 PNG 采用标准大端样本及 sRGB 标记。原文件字节不受调参影响。
