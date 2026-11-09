import {
  apertureSamples,
  buildDepthGrid,
  resolveLensBlur,
  type LensBlurSettings,
} from "./lens-blur";
import type { DetailRenderOptions } from "./raw-preview-renderer";

const vertex = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;
const fragment = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D image;
uniform sampler2D depths;
uniform vec2 size;
uniform vec4 geometry;
uniform vec4 focus;
uniform vec3 highlights;
uniform vec3 kernel[48];
out vec4 result;
float smoothRange(float a, float b, float v) { float t = clamp((v-a)/max(0.000001,b-a),0.0,1.0); return t*t*(3.0-2.0*t); }
vec3 decode(vec3 c) { return mix(c/12.92,pow((c+0.055)/1.055,vec3(2.4)),step(vec3(0.04045),c)); }
vec3 encode(vec3 c) { return mix(c*12.92,1.055*pow(max(c,vec3(0.0)),vec3(1.0/2.4))-0.055,step(vec3(0.0031308),c)); }
float depthAt(vec2 top) {
  ivec2 dims = textureSize(depths,0);
  vec2 p = clamp((top+geometry.xy)/geometry.zw*vec2(dims)-0.5,vec2(0),vec2(dims-1));
  ivec2 i = ivec2(floor(p)); vec2 f = fract(p);
  return mix(mix(texelFetch(depths,i,0).r,texelFetch(depths,min(i+ivec2(1,0),dims-1),0).r,f.x),mix(texelFetch(depths,min(i+ivec2(0,1),dims-1),0).r,texelFetch(depths,min(i+ivec2(1,1),dims-1),0).r,f.x),f.y);
}
vec4 imageAt(ivec2 top) { return texelFetch(image,ivec2(top.x,int(size.y)-1-top.y),0); }
void main() {
  vec2 top = vec2(gl_FragCoord.x,size.y-gl_FragCoord.y);
  ivec2 index = ivec2(top); vec4 original = imageAt(index);
  float depth = depthAt(top);
  float distance = max(max(focus.x-depth,depth-focus.y),0.0);
  float radius = focus.w*smoothRange(0.0,max(0.01,focus.z),distance);
  if (radius<0.35 || original.a==0.0) { result=original; return; }
  vec2 position=(top+geometry.xy)/geometry.zw-0.5;
  float phi=atan(position.y,position.x), c=cos(phi), s=sin(phi);
  float squeeze=1.0-highlights.z*min(1.0,length(position)*1.414213562)*0.65;
  vec3 sum=vec3(0.0); float total=0.0;
  for(int k=0;k<48;k++) {
    vec3 tap=kernel[k];
    float radial=(tap.x*c+tap.y*s)*squeeze, tangent=-tap.x*s+tap.y*c;
    vec2 px=clamp(top-0.5+vec2(radial*c-tangent*s,radial*s+tangent*c)*radius,vec2(0),size-1.0);
    ivec2 base=ivec2(floor(px)); vec2 f=fract(px);
    for(int j=0;j<4;j++) {
      ivec2 at=min(base+ivec2(j%2,j/2),ivec2(size)-1);
      vec4 sampleColor=imageAt(at);
      float protection=1.0-smoothRange(0.02,0.12,depth-depthAt(vec2(at)+0.5));
      float weight=(j%2==1?f.x:1.0-f.x)*(j>=2?f.y:1.0-f.y)*tap.z*sampleColor.a*protection;
      vec3 linear=decode(sampleColor.rgb);
      float luma=dot(linear,vec3(0.2126,0.7152,0.0722));
      float gain=1.0+highlights.x*2.0*smoothRange(highlights.y,1.0,encode(vec3(luma)).r);
      sum+=linear*weight*gain; total+=weight;
    }
  }
  result=total>0.000001?vec4(clamp(encode(sum/total),0.0,1.0),original.a):original;
}`;

class LensBlurRenderer {
  readonly canvas = document.createElement("canvas");
  private gl: WebGL2RenderingContext;
  private program?: WebGLProgram;
  private image?: WebGLTexture;
  private depths?: WebGLTexture;
  private depthKey?: string;
  private uniforms = new Map<string, WebGLUniformLocation>();
  constructor() {
    const gl = this.canvas.getContext("webgl2", {
      alpha: true,
      premultipliedAlpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: true,
    });
    if (!gl) throw new Error("GPU 镜头模糊不可用");
    this.gl = gl;
    try {
      const program = gl.createProgram();
      if (!program) throw new Error("无法创建镜头模糊着色器");
      this.program = program;
      for (const [type, code] of [
        [gl.VERTEX_SHADER, vertex],
        [gl.FRAGMENT_SHADER, fragment],
      ] as const) {
        const shader = gl.createShader(type);
        if (!shader) throw new Error("无法创建镜头模糊着色器");
        gl.shaderSource(shader, code);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
          const error = gl.getShaderInfoLog(shader);
          gl.deleteShader(shader);
          throw new Error(`镜头模糊着色器编译失败：${error}`);
        }
        gl.attachShader(program, shader);
        gl.deleteShader(shader);
      }
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS))
        throw new Error(`镜头模糊着色器链接失败：${gl.getProgramInfoLog(program)}`);
      gl.useProgram(program);
      for (const name of [
        "image",
        "depths",
        "size",
        "geometry",
        "focus",
        "highlights",
        "kernel[0]",
      ]) {
        const location = gl.getUniformLocation(program, name);
        if (location === null) throw new Error(`镜头模糊着色器缺少参数 ${name}`);
        this.uniforms.set(name, location);
      }
      this.image = gl.createTexture() ?? undefined;
      this.depths = gl.createTexture() ?? undefined;
      if (!this.image || !this.depths) throw new Error("无法创建镜头模糊纹理");
      for (const [index, texture] of [this.image, this.depths].entries()) {
        gl.activeTexture(gl.TEXTURE0 + index);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      }
      gl.uniform1i(this.uniforms.get("image")!, 0);
      gl.uniform1i(this.uniforms.get("depths")!, 1);
      gl.disable(gl.DITHER);
    } catch (cause) {
      this.dispose();
      throw cause;
    }
  }
  render(source: HTMLCanvasElement, settings: LensBlurSettings, options: DetailRenderOptions) {
    const gl = this.gl;
    if (!this.program || gl.isContextLost()) throw new Error("GPU 镜头模糊已中断");
    const p = resolveLensBlur(settings),
      { width, height } = source;
    if (this.canvas.width !== width) this.canvas.width = width;
    if (this.canvas.height !== height) this.canvas.height = height;
    gl.viewport(0, 0, width, height);
    gl.useProgram(this.program);
    const [fw, fh] = options.fullSize ?? [width, height],
      [ox, oy] = options.origin ?? [0, 0];
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.image!);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.depths!);
    const depthKey = JSON.stringify([
      fw / fh,
      p.source,
      p.centerX,
      p.centerY,
      p.angle,
      p.invert,
      p.focusNear,
      p.focusFar,
      p.depthMap,
      p.strokes,
    ]);
    if (depthKey !== this.depthKey) {
      const grid = buildDepthGrid(p, fw / fh);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.R32F,
        grid.width,
        grid.height,
        0,
        gl.RED,
        gl.FLOAT,
        grid.values,
      );
      this.depthKey = depthKey;
    }
    gl.uniform2f(this.uniforms.get("size")!, width, height);
    gl.uniform4f(this.uniforms.get("geometry")!, ox, oy, fw, fh);
    gl.uniform4f(
      this.uniforms.get("focus")!,
      p.focusNear / 100,
      p.focusFar / 100,
      p.transition / 100,
      (Math.min(fw, fh) * 0.025 * p.amount) / 100,
    );
    gl.uniform3f(
      this.uniforms.get("highlights")!,
      p.boost / 100,
      p.threshold / 100,
      p.catEye / 100,
    );
    gl.uniform3fv(
      this.uniforms.get("kernel[0]")!,
      apertureSamples(p).flatMap((tap) => [tap.x, tap.y, tap.weight]),
    );
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (gl.getError() !== gl.NO_ERROR) throw new Error("GPU 无法生成镜头模糊预览");
    return this.canvas;
  }
  dispose() {
    this.gl.deleteTexture(this.image ?? null);
    this.gl.deleteTexture(this.depths ?? null);
    this.gl.deleteProgram(this.program ?? null);
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
    this.program = undefined;
  }
}
const renderers = new WeakMap<HTMLCanvasElement, LensBlurRenderer>();
export function disposeLensBlur(source: HTMLCanvasElement) {
  renderers.get(source)?.dispose();
  renderers.delete(source);
}
export function renderLensBlur(
  source: HTMLCanvasElement,
  settings: LensBlurSettings,
  options: DetailRenderOptions = {},
) {
  let renderer = renderers.get(source);
  try {
    if (!renderer) {
      renderer = new LensBlurRenderer();
      renderers.set(source, renderer);
    }
    return renderer.render(source, settings, options);
  } catch (cause) {
    disposeLensBlur(source);
    throw cause;
  }
}
