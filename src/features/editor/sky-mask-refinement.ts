/** Preserve thin dark foreground detail that can fall inside a coarse sky label. */
export function refineSkyMask(mask: Uint8Array, width: number, height: number, image: ImageData) {
  const { data } = image;
  const luminance = new Uint8Array(mask.length);
  const localRow = new Uint8Array(mask.length);
  const radius = Math.max(2, Math.round(Math.max(width, height) / 90));
  for (let y = 0; y < height; y++) {
    const sourceRow = Math.floor(((y + 0.5) * image.height) / height) * image.width;
    for (let x = 0; x < width; x++) {
      const source = (sourceRow + Math.floor(((x + 0.5) * image.width) / width)) * 4;
      luminance[y * width + x] = Math.round(
        0.2126 * data[source] + 0.7152 * data[source + 1] + 0.0722 * data[source + 2],
      );
    }
  }
  for (let y = 0; y < height; y++) {
    const offset = y * width;
    for (let x = 0; x < width; x++) {
      let bright = 0;
      for (let u = Math.max(0, x - radius); u < Math.min(width, x + radius + 1); u++)
        if (mask[offset + u]) bright = Math.max(bright, luminance[offset + u]);
      localRow[offset + x] = bright;
    }
  }
  const refined = mask.slice();
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = y * width + x;
      if (!mask[index]) continue;
      let bright = 0;
      for (let v = Math.max(0, y - radius); v < Math.min(height, y + radius + 1); v++)
        bright = Math.max(bright, localRow[v * width + x]);
      if (bright < 80 || bright - luminance[index] < 38) continue;
      const fraction = luminance[index] / bright;
      const t = Math.max(0, Math.min(1, (fraction - 0.3) / 0.38));
      refined[index] = Math.round(mask[index] * t * t * (3 - 2 * t));
    }
  }
  return refined;
}
