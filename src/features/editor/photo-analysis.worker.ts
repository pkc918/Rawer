import { analyzePixels, type PhotoAnalysis } from "./photo-analysis";
type Job = { bitmap: ImageBitmap; filter: string };
const scope = self as unknown as {
  onmessage: (event: MessageEvent<Job>) => void;
  postMessage: (
    message: { result?: PhotoAnalysis; error?: string },
    transfer?: Transferable[],
  ) => void;
};
let canvas: OffscreenCanvas | undefined;
scope.onmessage = ({ data: { bitmap, filter } }) => {
  try {
    canvas ??= new OffscreenCanvas(bitmap.width, bitmap.height);
    if (canvas.width !== bitmap.width) canvas.width = bitmap.width;
    if (canvas.height !== bitmap.height) canvas.height = bitmap.height;
    const context = canvas.getContext("2d", { willReadFrequently: true })!;
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.filter = filter;
    context.drawImage(bitmap, 0, 0);
    const result = analyzePixels(context.getImageData(0, 0, canvas.width, canvas.height));
    scope.postMessage({ result }, [result.pixels.data.buffer as ArrayBuffer]);
  } catch (error) {
    scope.postMessage({ error: String(error) });
  } finally {
    bitmap.close();
  }
};
