import { tool } from "@openai/agents";
import { photoAnalysisSchema } from "../schemas/tool.ts";
import type { ToolContext } from "./context.ts";

export const photoAnalysisTool = tool<typeof photoAnalysisSchema, ToolContext, string>({
  name: "analyze_photo",
  description:
    "读取最近一次真实渲染预览的本地像素分析：32 桶亮度直方图、曝光分位、阴影/高光溢出比例、白平衡倾向、噪点、锐度和 3×3 区域统计。需要判断曝光、溢出、偏色、噪点、锐度或局部亮度时先调用，再决定调整。warmCool 正值偏暖、负值偏冷；greenMagenta 正值偏绿、负值偏品红。结果对应当前已渲染画面，不包含尚未渲染的本轮参数修改；它是预览估算，不是 RAW 传感器测量，白平衡 cast 只是方向提示而非精确 Kelvin。",
  parameters: photoAnalysisSchema,
  isEnabled: ({ runContext }) => Boolean(runContext.context.photo?.analysis),
  errorFunction: () => "图像分析参数无效。",
  execute(_args, run) {
    const analysis = run?.context?.photo?.analysis;
    if (!analysis) return "当前预览没有可用的图像分析数据。";
    return JSON.stringify(analysis);
  },
});
