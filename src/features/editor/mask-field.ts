export type MaskField = { width: number; height: number; data: string };
export const maskFieldDimension = 768;
export const maxMaskFieldBytes = 8 * 1024 * 1024;
const decoded = new WeakMap<MaskField, Uint8Array>();

export function encodeMaskField(width: number, height: number, values: Uint8Array): MaskField {
  let binary = "";
  for (let i = 0; i < values.length; i += 8192)
    binary += String.fromCharCode(...values.subarray(i, i + 8192));
  const field = { width, height, data: btoa(binary) };
  decoded.set(field, values);
  return field;
}

export function decodeMaskField(field: MaskField): Uint8Array {
  const existing = decoded.get(field);
  if (existing) return existing;
  const { width, height, data } = field;
  if (
    !Number.isInteger(width) ||
    width < 1 ||
    width > maskFieldDimension ||
    !Number.isInteger(height) ||
    height < 1 ||
    height > maskFieldDimension ||
    typeof data !== "string" ||
    data.length !== 4 * Math.ceil((width * height) / 3)
  )
    throw new Error("蒙版范围数据无效");
  const binary = atob(data);
  if (binary.length !== width * height || btoa(binary) !== data)
    throw new Error("蒙版范围数据无效");
  const values = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  decoded.set(field, values);
  return values;
}

/** The field uses pixel centers in the oriented source image. */
export function maskFieldSampler(field: MaskField, transfer?: (value: number) => number) {
  const { width, height } = field;
  const source = decodeMaskField(field);
  const table = transfer
    ? Uint8Array.from({ length: 256 }, (_, value) => Math.round(255 * transfer(value / 255)))
    : undefined;
  const read = table ? (index: number) => table[source[index]] : (index: number) => source[index];
  return (u: number, v: number) => {
    const x = Math.min(width - 1, Math.max(0, u * width - 0.5));
    const y = Math.min(height - 1, Math.max(0, v * height - 0.5));
    const left = Math.floor(x),
      top = Math.floor(y);
    const right = Math.min(left + 1, width - 1),
      bottom = Math.min(top + 1, height - 1);
    const dx = x - left,
      dy = y - top;
    const near = read(top * width + left) * (1 - dx) + read(top * width + right) * dx;
    const far = read(bottom * width + left) * (1 - dx) + read(bottom * width + right) * dx;
    return (near * (1 - dy) + far * dy) / 255;
  };
}
