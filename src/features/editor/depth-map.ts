import type { DepthMap } from "@rawer/shared";

export async function loadDepthMap(file: File): Promise<DepthMap> {
  if (file.size > 12 * 1024 * 1024) throw new Error("请选择小于 12 MB 的灰度深度图");
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    if (image.naturalWidth * image.naturalHeight > 50_000_000)
      throw new Error("深度图尺寸过大，请缩小后导入");
    const scale = Math.min(1, 256 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("无法读取深度图");
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return {
      width: canvas.width,
      height: canvas.height,
      values: Array.from({ length: canvas.width * canvas.height }, (_, i) =>
        Number(
          (
            (data[i * 4] * 0.2126 + data[i * 4 + 1] * 0.7152 + data[i * 4 + 2] * 0.0722) /
            255
          ).toFixed(4),
        ),
      ),
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}
