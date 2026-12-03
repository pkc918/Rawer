import { MaskPreview } from "./mask-renderer";
import { RetouchPreview } from "./retouch-renderer";
import { calibrationMatrix, hasActiveCalibration, resolveCalibration } from "./calibration";
import { LensBlurPreview } from "./lens-blur-preview";
import { hasActiveLensBlur } from "./lens-blur";
import { hasActiveOptics, resolveOptics, opticsCoefficients, estimateAberration } from "./optics";
import { resolveDetails, hasActiveDetails, hasNoise, hasSharpening } from "./details";
import { hasActiveGrading, resolveGrading, gradingRanges } from "./color-grading";
import type { PhotoAdjustments } from "@/features/projects/types";
import { engineAdjustments } from "./adjustments";
import { rawWhiteBalanceMatrix, type RawWhiteBalanceCalibration } from "./white-balance";
import { buildCurveLut, hasCurves, curveLutSize } from "./curves";
import { hasActiveMixer, mixerColors, mixerAxes, resolveMixer } from "./color-mixer";

export type RawPreviewPixels = { width: number; height: number; pixels: Float32Array };
export type DetailRenderOptions = {
  lensBlurInteractive?: boolean;
  scale?: number;
  mask?: boolean;
  origin?: [number, number];
  fullSize?: [number, number];
  aberration?: [number, number];
};
export type RawPreviewFrame = {
  canvas: HTMLCanvasElement;
  revision: number;
  imageSize?: { width: number; height: number };
  maskSource?: HTMLCanvasElement;
  aberration?: [number, number];
  /** The display surface calls this after the GPU canvas enters the document. */
  onAttach?: () => void;
  needsAttachRedraw?: false;
};

/** RWR1 transports unbounded scene-linear Rec.2020, never an already toned JPEG. */
export function decodePreviewPixels(buffer: ArrayBuffer): RawPreviewPixels {
  if (buffer.byteLength < 16) throw new Error("RAW 预览数据不完整");
  const header = new DataView(buffer);
  const width = header.getUint32(4, true);
  const height = header.getUint32(8, true);
  if (
    header.getUint32(0, true) !== 0x31525752 ||
    header.getUint32(12, true) !== 3 ||
    !width ||
    !height ||
    width * height > 80_000_000 ||
    buffer.byteLength !== 16 + width * height * 12
  )
    throw new Error("RAW 预览数据格式不支持");
  return { width, height, pixels: new Float32Array(buffer, 16) };
}

const vertexShader = `#version 300 es
void main() {
  vec2 position = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(position * 2.0 - 1.0, 0.0, 1.0);
}`;

/** Upload once, then update only uniforms. No IPC, pixel loop or PNG per edit. */
export class RawPreviewRenderer {
  get estimatedBytes() {
    return (
      this.canvas.width *
        this.canvas.height *
        (28 +
          (this.stageTexture ? 16 : 0) +
          (this.detailTexture ? 16 : 0) +
          (this.lensCanvas ? 4 : 0)) +
      this.retouch.estimatedBytes +
      this.masks.estimatedBytes
    );
  }
  readonly canvas = document.createElement("canvas");
  private gl: WebGL2RenderingContext;
  private program?: WebGLProgram;
  private texture?: WebGLTexture;
  private stageTexture?: WebGLTexture;
  private framebuffer?: WebGLFramebuffer;
  private detailTexture?: WebGLTexture;
  private detailFramebuffer?: WebGLFramebuffer;
  private revision = 0;
  private baseRenderKey?: string;
  private blurPreview?: LensBlurPreview;
  private lensCanvas?: HTMLCanvasElement;
  private retouch = new RetouchPreview();
  private masks = new MaskPreview();
  private maskSourceKey?: string;
  private uniforms = new Map<string, WebGLUniformLocation>();
  private displaySource: boolean;
  private curveTexture?: WebGLTexture;
  private curveKey?: string;
  private inputSource: RawPreviewPixels | HTMLCanvasElement;
  private autoAberration?: [number, number];

  invalidate() {
    this.baseRenderKey = undefined;
  }

  constructor(
    source: RawPreviewPixels | HTMLCanvasElement,
    fragmentShader: string,
    private whiteBalance?: RawWhiteBalanceCalibration | null,
    private systemRendered = false,
    _cameraLook?: import("./camera-look").RawCameraLook | null,
  ) {
    this.inputSource = source;
    this.canvas.width = source.width;
    this.canvas.height = source.height;
    this.displaySource = !("pixels" in source);
    const gl = this.canvas.getContext("webgl2", {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: true,
      powerPreference: "high-performance",
    });
    if (!gl) throw new Error("GPU 预览暂不可用");
    this.gl = gl;
    try {
      this.validateSize(source.width, source.height);
      const program = gl.createProgram();
      if (!program) throw new Error("无法创建 GPU 预览");
      this.program = program;
      for (const [type, code] of [
        [gl.VERTEX_SHADER, vertexShader],
        [gl.FRAGMENT_SHADER, fragmentShader],
      ] as const) {
        const shader = gl.createShader(type);
        if (!shader) throw new Error("无法创建调色着色器");
        gl.shaderSource(shader, code);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
          const message = gl.getShaderInfoLog(shader);
          gl.deleteShader(shader);
          throw new Error(`调色着色器编译失败：${message}`);
        }
        gl.attachShader(program, shader);
        gl.deleteShader(shader);
      }
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS))
        throw new Error(`调色着色器链接失败：${gl.getProgramInfoLog(program)}`);
      gl.useProgram(program);
      for (const name of [
        "opticsEnabled",
        "opticsDistortion",
        "opticsVignette",
        "opticsCA",
        "opticsMidpoint",
        "opticsPurple",
        "opticsGreen",
        "detailPass",
        "detailSharp",
        "detailNoise",
        "detailColor",
        "detailMask",
        "detailScale",
        "imageGeometry",
        "pixels",
        "gains",
        "whiteBalance",
        "contrast",
        "tones",
        "saturation",
        "effects",
        "grain",
        "displayInput",
        "systemRendered",
        "curveTable",
        "curveEnabled",
        "curvesInInput",
        "refineSaturation",
        "calibrationEnabled",
        "calibrationMatrix",
        "shadowTint",
        "gradingEnabled",
        "gradingBands[0]",
        "gradingControls",
        "mixerEnabled",
        "mixerBands[0]",
      ]) {
        const location = gl.getUniformLocation(program, name);
        if (location === null) throw new Error(`调色着色器缺少参数：${name}`);
        this.uniforms.set(name, location);
      }
      const texture = gl.createTexture();
      if (!texture) throw new Error("无法创建 RAW 纹理");
      this.texture = texture;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if ("pixels" in source)
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RGB32F,
          source.width,
          source.height,
          0,
          gl.RGB,
          gl.FLOAT,
          source.pixels,
        );
      else this.uploadBitmap(source);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.uniform1i(this.uniforms.get("pixels")!, 0);
      this.curveTexture = gl.createTexture() ?? undefined;
      if (!this.curveTexture) throw new Error("无法创建曲线纹理");
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.curveTexture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA32F,
        curveLutSize,
        1,
        0,
        gl.RGBA,
        gl.FLOAT,
        buildCurveLut(),
      );
      gl.uniform1i(this.uniforms.get("curveTable")!, 1);
      gl.activeTexture(gl.TEXTURE0);
      gl.disable(gl.DITHER);
      gl.viewport(0, 0, source.width, source.height);
      if (gl.getError() !== gl.NO_ERROR) throw new Error("GPU 无法载入 RAW 预览纹理");
    } catch (error) {
      this.dispose();
      throw error;
    }
  }

  private createStage(
    width: number,
    height: number,
  ): [WebGLTexture | undefined, WebGLFramebuffer | undefined] {
    const gl = this.gl,
      texture = gl.createTexture(),
      buffer = gl.createFramebuffer();
    if (texture && buffer) {
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, width, height, 0, gl.RGBA, gl.FLOAT, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE)
        return [texture, buffer];
    }
    gl.deleteTexture(texture);
    gl.deleteFramebuffer(buffer);
    return [undefined, undefined];
  }

  private validateSize(width: number, height: number) {
    const gl = this.gl;
    const maxTexture = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
    const maxViewport = gl.getParameter(gl.MAX_VIEWPORT_DIMS) as Int32Array;
    if (
      width > maxTexture ||
      height > maxTexture ||
      width > maxViewport[0] ||
      height > maxViewport[1]
    )
      throw new Error("原尺寸图像超出 GPU 限制，使用原生全尺寸渲染");
    if (gl.drawingBufferWidth !== width || gl.drawingBufferHeight !== height)
      throw new Error("GPU 无法创建原尺寸画布，使用原生全尺寸渲染");
  }

  private ensureStages(details: boolean) {
    const gl = this.gl;
    if (!gl.getExtension("EXT_color_buffer_float")) throw new Error("此设备不支持多阶段 GPU 预览");
    // Full-resolution float buffers are substantial. Allocate only when an
    // adjustment needs them, while retaining the immutable input texture.
    if (!this.stageTexture || !this.framebuffer)
      [this.stageTexture, this.framebuffer] = this.createStage(
        this.canvas.width,
        this.canvas.height,
      );
    if (details && (!this.detailTexture || !this.detailFramebuffer))
      [this.detailTexture, this.detailFramebuffer] = this.createStage(
        this.canvas.width,
        this.canvas.height,
      );
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, this.texture!);
    if (
      !this.framebuffer ||
      !this.stageTexture ||
      (details && (!this.detailFramebuffer || !this.detailTexture))
    )
      throw new Error("GPU 无法创建原尺寸处理缓冲区，使用原生全尺寸渲染");
  }

  render(values?: PhotoAdjustments, options: DetailRenderOptions = {}): RawPreviewFrame {
    const gl = this.gl;
    if (gl.isContextLost() || !this.program) throw new Error("GPU 预览已中断");
    const p = engineAdjustments(values);
    const baseKey = JSON.stringify([
      { ...p, lensBlur: undefined, retouch: undefined, blemishes: undefined, masks: undefined },
      { ...options, lensBlurInteractive: undefined },
    ]);
    // The display image survives depth-only edits. Reuse it through the whole stroke.
    if (!options.mask && baseKey === this.baseRenderKey) return this.finishLensBlur(p, options);
    const optics = resolveOptics(p.optics);
    if (
      hasActiveOptics(p.optics) &&
      optics.removeAberration &&
      !options.aberration &&
      !this.autoAberration
    ) {
      const source = this.inputSource;
      if ("pixels" in source)
        this.autoAberration = estimateAberration(source.pixels, source.width, source.height);
      else {
        const rgba = source.getContext("2d")!.getImageData(0, 0, source.width, source.height).data;
        const linear = Float32Array.from({ length: source.width * source.height * 3 }, (_, i) => {
          const v = rgba[Math.floor(i / 3) * 4 + (i % 3)] / 255;
          return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
        });
        this.autoAberration = estimateAberration(linear, source.width, source.height);
      }
    }
    const coefficients = opticsCoefficients(optics, options.aberration ?? this.autoAberration);
    const details = resolveDetails(p.details);
    const activeDetails = hasActiveDetails(p.details) || options.mask;
    if (activeDetails || hasActiveOptics(p.optics) || p.texture || p.clarity)
      this.ensureStages(Boolean(activeDetails));
    const temperature = p.temperatureKelvin === undefined ? p.temperature : 0;
    const gains = [
      2 ** (temperature / 200),
      2 ** (-(p.tintAbsolute === undefined ? p.tint : 0) / 200),
      2 ** (-temperature / 200),
    ];
    const norm = gains[0] * 0.2627002 + gains[1] * 0.67799807 + gains[2] * 0.059301715;
    gl.useProgram(this.program);
    gl.uniform1i(this.uniforms.get("opticsEnabled")!, hasActiveOptics(p.optics) ? 1 : 0);
    gl.uniform4f(
      this.uniforms.get("opticsDistortion")!,
      coefficients.k[0],
      coefficients.k[1],
      coefficients.k[2],
      coefficients.zoom,
    );
    gl.uniform4f(
      this.uniforms.get("opticsVignette")!,
      coefficients.v[0],
      coefficients.v[1],
      coefficients.v[2],
      optics.vignette * 0.02,
    );
    gl.uniform2f(this.uniforms.get("opticsCA")!, coefficients.ca[0], coefficients.ca[1]);
    gl.uniform1f(this.uniforms.get("opticsMidpoint")!, optics.midpoint);
    gl.uniform3f(
      this.uniforms.get("opticsPurple")!,
      optics.purpleAmount,
      optics.purpleHue,
      optics.purpleRange,
    );
    gl.uniform3f(
      this.uniforms.get("opticsGreen")!,
      optics.greenAmount,
      optics.greenHue,
      optics.greenRange,
    );
    gl.uniform1i(this.uniforms.get("detailPass")!, 0);
    gl.uniform1i(this.uniforms.get("detailMask")!, options.mask ? 1 : 0);
    gl.uniform1f(this.uniforms.get("detailScale")!, options.scale ?? 1);
    gl.uniform4f(
      this.uniforms.get("imageGeometry")!,
      ...((options.origin ?? [0, 0]) as [number, number]),
      ...((options.fullSize ?? [this.canvas.width, this.canvas.height]) as [number, number]),
    );
    gl.uniform4f(
      this.uniforms.get("detailSharp")!,
      hasSharpening(details) ? details.sharpening : 0,
      details.radius,
      details.detail,
      details.masking,
    );
    gl.uniform4f(
      this.uniforms.get("detailNoise")!,
      hasNoise(details) ? details.luminanceNoise : 0,
      details.luminanceDetail,
      details.luminanceContrast,
      hasNoise(details) ? details.colorNoise : 0,
    );
    gl.uniform2f(this.uniforms.get("detailColor")!, details.colorDetail, details.smoothness);
    gl.uniformMatrix3fv(
      this.uniforms.get("whiteBalance")!,
      false,
      rawWhiteBalanceMatrix(
        this.whiteBalance,
        this.systemRendered ? undefined : p.temperatureKelvin,
        this.systemRendered ? undefined : p.tintAbsolute,
      ),
    );
    gl.uniform3fv(
      this.uniforms.get("gains")!,
      gains.map((v) => (v / norm) * 2 ** p.exposure),
    );
    gl.uniform1f(this.uniforms.get("contrast")!, 2 ** (p.contrast / 100));
    gl.uniform4f(this.uniforms.get("tones")!, p.highlights, p.shadows, p.whites, p.blacks);
    gl.uniform2f(this.uniforms.get("saturation")!, p.saturation, p.vibrance);
    gl.uniform1i(
      this.uniforms.get("calibrationEnabled")!,
      hasActiveCalibration(p.calibration) ? 1 : 0,
    );
    gl.uniformMatrix3fv(
      this.uniforms.get("calibrationMatrix")!,
      false,
      calibrationMatrix(resolveCalibration(p.calibration)),
    );
    gl.uniform1f(this.uniforms.get("shadowTint")!, p.calibration?.shadowTint ?? 0);
    const grading = resolveGrading(p.grading);
    gl.uniform1i(this.uniforms.get("gradingEnabled")!, hasActiveGrading(p.grading) ? 1 : 0);
    gl.uniform3fv(
      this.uniforms.get("gradingBands[0]")!,
      gradingRanges.flatMap(({ key }) => [
        grading[key].hue,
        grading[key].saturation,
        grading[key].luminance,
      ]),
    );
    gl.uniform3f(
      this.uniforms.get("gradingControls")!,
      grading.blending,
      grading.balance,
      grading.amount,
    );
    const mixer = resolveMixer(p.mixer);
    gl.uniform1i(this.uniforms.get("mixerEnabled")!, hasActiveMixer(p.mixer) ? 1 : 0);
    gl.uniform3fv(
      this.uniforms.get("mixerBands[0]")!,
      mixerColors.flatMap(({ key }) => mixerAxes.map((axis) => mixer[key][axis])),
    );
    const curveKey = JSON.stringify(p.curves) ?? "";
    if (curveKey !== this.curveKey) {
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.curveTexture!);
      gl.texSubImage2D(
        gl.TEXTURE_2D,
        0,
        0,
        0,
        curveLutSize,
        1,
        gl.RGBA,
        gl.FLOAT,
        buildCurveLut(p.curves),
      );
      gl.activeTexture(gl.TEXTURE0);
      this.curveKey = curveKey;
    }
    gl.uniform1i(this.uniforms.get("curveEnabled")!, hasCurves(p.curves) ? 1 : 0);
    gl.uniform1i(this.uniforms.get("curvesInInput")!, 0);
    gl.uniform1f(this.uniforms.get("refineSaturation")!, (p.curves?.refineSaturation ?? 100) / 100);
    gl.bindTexture(gl.TEXTURE_2D, this.texture!);
    gl.uniform1i(this.uniforms.get("displayInput")!, this.displaySource ? 1 : 0);
    gl.uniform1i(this.uniforms.get("systemRendered")!, this.systemRendered ? 1 : 0);
    if (
      (activeDetails || hasActiveOptics(p.optics) || p.texture || p.clarity) &&
      this.framebuffer &&
      this.stageTexture
    ) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.framebuffer);
      gl.uniform4f(this.uniforms.get("effects")!, 0, 0, 0, 0);
      gl.uniform3f(this.uniforms.get("grain")!, 0, 25, 50);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindTexture(gl.TEXTURE_2D, this.stageTexture);
      gl.uniform1i(this.uniforms.get("displayInput")!, 1);
      gl.uniform1i(this.uniforms.get("curvesInInput")!, 1);
      if (activeDetails) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.detailFramebuffer!);
        gl.uniform1i(this.uniforms.get("detailPass")!, 1);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindTexture(gl.TEXTURE_2D, this.detailTexture!);
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.framebuffer);
        gl.uniform1i(this.uniforms.get("detailPass")!, 2);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindTexture(gl.TEXTURE_2D, this.stageTexture);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.uniform1i(this.uniforms.get("detailPass")!, 0);
    }
    if (options.mask) {
      this.baseRenderKey = undefined;
      gl.uniform4f(this.uniforms.get("effects")!, 0, 0, 0, 0);
      gl.uniform3f(this.uniforms.get("grain")!, 0, 25, 50);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return {
        canvas: this.canvas,
        revision: ++this.revision,
        aberration: options.aberration ?? this.autoAberration,
      };
    }
    gl.uniform4f(this.uniforms.get("effects")!, p.texture, p.clarity, p.dehaze, p.vignette);
    gl.uniform3f(this.uniforms.get("grain")!, p.grain, p.grainSize, p.grainRoughness);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (gl.getError() !== gl.NO_ERROR) throw new Error("原尺寸 GPU 渲染失败，使用原生全尺寸渲染");
    this.retouch.invalidate();
    this.masks.invalidate();
    this.baseRenderKey = baseKey;
    return this.finishLensBlur(p, options);
  }

  private finishLensBlur(p: PhotoAdjustments, options: DetailRenderOptions): RawPreviewFrame {
    let canvas = this.canvas;
    if (hasActiveLensBlur(p.lensBlur)) {
      this.blurPreview ??= new LensBlurPreview();
      canvas = this.blurPreview.render(this.canvas, p.lensBlur!, options);
      this.lensCanvas = canvas;
    }
    if (!options.origin) canvas = this.retouch.render(canvas, p);
    if (p.masks?.items.length) {
      const key = JSON.stringify([p.lensBlur, p.retouch, p.blemishes, options.lensBlurInteractive]);
      if (key !== this.maskSourceKey) this.masks.invalidate();
      this.maskSourceKey = key;
    }
    const maskSource = canvas;
    const imageSize = { width: canvas.width, height: canvas.height };
    canvas = this.masks.render(canvas, p.masks, options, options.lensBlurInteractive);
    return {
      canvas,
      revision: ++this.revision,
      ...(canvas !== maskSource ? { maskSource } : {}),
      ...(canvas.width !== imageSize.width || canvas.height !== imageSize.height
        ? { imageSize }
        : {}),
      ...(this.retouch.owns(canvas) || this.masks.owns(canvas)
        ? { needsAttachRedraw: false as const }
        : {}),
      aberration: options.aberration ?? this.autoAberration,
    };
  }

  ownsFrame(frame: RawPreviewFrame) {
    return (
      frame.canvas === this.canvas ||
      frame.canvas === this.lensCanvas ||
      this.retouch.owns(frame.canvas) ||
      this.masks.owns(frame.canvas)
    );
  }

  get available() {
    return Boolean(this.program) && !this.gl.isContextLost();
  }

  /** Already developed opaque bitmap input uses only the shared effects stage. */
  uploadBitmap(source: HTMLCanvasElement) {
    this.baseRenderKey = undefined;
    this.inputSource = source;
    this.autoAberration = undefined;
    this.resizeInput(source.width, source.height);
    const gl = this.gl;
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  }

  /** Replace a native tile without recompiling shaders or creating a GL context. */
  uploadPixels(source: RawPreviewPixels) {
    this.baseRenderKey = undefined;
    this.inputSource = source;
    this.autoAberration = undefined;
    this.resizeInput(source.width, source.height);
    const gl = this.gl;
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGB32F,
      source.width,
      source.height,
      0,
      gl.RGB,
      gl.FLOAT,
      source.pixels,
    );
  }

  private resizeInput(width: number, height: number) {
    const gl = this.gl;
    const resized = this.canvas.width !== width || this.canvas.height !== height;
    if (this.canvas.width !== width) this.canvas.width = width;
    if (this.canvas.height !== height) this.canvas.height = height;
    this.validateSize(width, height);
    gl.viewport(0, 0, width, height);
    gl.activeTexture(gl.TEXTURE0);
    for (const texture of resized ? [this.stageTexture, this.detailTexture] : []) {
      if (!texture) continue;
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, width, height, 0, gl.RGBA, gl.FLOAT, null);
    }
    gl.bindTexture(gl.TEXTURE_2D, this.texture!);
  }

  dispose() {
    this.retouch.dispose();
    this.masks.dispose();
    this.blurPreview?.dispose();
    this.gl.deleteTexture(this.texture ?? null);
    this.gl.deleteTexture(this.stageTexture ?? null);
    this.gl.deleteTexture(this.detailTexture ?? null);
    this.gl.deleteFramebuffer(this.detailFramebuffer ?? null);
    this.gl.deleteTexture(this.curveTexture ?? null);
    this.gl.deleteFramebuffer(this.framebuffer ?? null);
    this.gl.deleteProgram(this.program ?? null);
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
    this.program = undefined;
    this.texture = undefined;
  }
}
