import type { AgentInputItem, MemorySession } from "@openai/agents";
import type { AgentSendRequest, AgentPhotoSnapshot } from "@rawer/shared";
import { orientedAspect } from "@rawer/shared";

const previewMarker = "[Rawer photo preview]";

const maskCreationStatus = {
  created: "已创建",
  modelRequired: "本地分割模型未安装，可在手动蒙版面板安装",
  notFound: "未检测到目标区域",
  limit: "已达到蒙版数量或数据容量上限",
  unavailable: "本地智能选区生成失败",
} as const;

/** Retain only the previous generated preview; keep user reference attachments intact. */
export async function trimPhotoHistory(session: MemorySession): Promise<void> {
  const items = await session.getItems();
  const previews = items.flatMap((item, index) =>
    "role" in item &&
    item.role === "user" &&
    Array.isArray(item.content) &&
    item.content.some((part) => part.type === "input_text" && part.text.startsWith(previewMarker))
      ? [index]
      : [],
  );
  if (previews.length <= 1) return;
  const remove = new Set(previews.slice(0, -1));
  await session.clearSession();
  await session.addItems(items.filter((_, index) => !remove.has(index)));
}

/** Images and parameter text always describe the same rendered snapshot. */
export function photoInput(photo: AgentPhotoSnapshot, text: string): AgentInputItem[] {
  const parameters = JSON.stringify(photo.parameters, (key, value) => {
    if (key === "values" && Array.isArray(value)) return `已载入 ${value.length} 个深度样本`;
    if (key === "strokes" && Array.isArray(value)) return `已保留 ${value.length} 笔深度修正`;
    return value;
  });
  return [
    {
      role: "user",
      content: [
        {
          type: "input_text",
          text: [
            previewMarker,
            text,
            `照片类型：${photo.isRaw ? "RAW" : "普通图片"}。`,
            photo.sourceAspect === undefined
              ? ""
              : `按当前朝向、裁剪前的完整画面宽高比：${orientedAspect(photo.geometry, photo.sourceAspect)}。`,
            `当前参数：${parameters}`,
            photo.geometry ? `当前几何参数：${JSON.stringify(photo.geometry)}。` : "",
            photo.renderedCrop ? `预览实际裁剪框：${JSON.stringify(photo.renderedCrop)}。` : "",
            photo.masks?.items.length ? `当前蒙版：${JSON.stringify(photo.masks.items)}。` : "",
            ...(photo.masks?.creation?.map(
              ({ kind, status }) => `本轮智能蒙版 ${kind}：${maskCreationStatus[status]}。`,
            ) ?? []),
            photo.removal?.markedCount ? `当前有 ${photo.removal.markedCount} 笔待移去标记。` : "",
            photo.removal?.removedMarks === undefined
              ? ""
              : `本轮已处理 ${photo.removal.removedMarks} 笔移去标记。`,
            photo.removal?.removedDust === undefined
              ? ""
              : `本轮已处理 ${photo.removal.removedDust} 处污点。`,
          ]
            .filter(Boolean)
            .join("\n"),
        },
        {
          type: "input_image",
          image: `data:${photo.image.mimeType};base64,${photo.image.dataBase64}`,
        },
      ],
    },
  ];
}

/** 将本轮文本和附件转换为模型输入：图片使用数据 URL，其他附件按 UTF-8 文本读取。 */
export function modelInput(request: AgentSendRequest): AgentInputItem[] {
  return [
    ...(request.photo
      ? photoInput(request.photo, "这是本轮开始时的当前效果预览，请结合用户需求分析。")
      : []),
    {
      role: "user",
      content: [
        { type: "input_text", text: request.prompt },
        // 根据附件 MIME 类型构造图片或文本内容项。
        ...request.attachments.map((file) =>
          file.mimeType.startsWith("image/")
            ? {
                type: "input_image" as const,
                image: `data:${file.mimeType};base64,${file.dataBase64}`,
              }
            : {
                type: "input_text" as const,
                text: `附件 ${file.name}:\n${Buffer.from(file.dataBase64, "base64").toString("utf8")}`,
              },
        ),
      ],
    },
  ];
}
