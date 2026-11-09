#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D pixels;
uniform vec3 gains;
uniform mat3 whiteBalance;
uniform float contrast;
uniform vec4 tones; // highlights, shadows, whites, blacks, in v1 units
uniform vec2 saturation; // saturation, vibrance, in v1 units
uniform vec4 effects; // texture, clarity, dehaze, vignette
uniform vec3 grain; // amount, size, roughness
uniform bool displayInput; // second pass reads the floating-point SDR view
uniform bool systemRendered; // primary edits and system view are already applied
uniform bool cameraLookEnabled;
uniform sampler2D cameraLookTable;
uniform sampler2D curveTable;
uniform bool curveEnabled;
uniform bool curvesInInput;
uniform float refineSaturation;
uniform bool mixerEnabled;
uniform vec3 mixerBands[8]; // hue, saturation, luminance, -100..100
uniform bool calibrationEnabled;
uniform mat3 calibrationMatrix;
uniform float shadowTint;
uniform bool gradingEnabled;
uniform vec3 gradingBands[4]; // hue degrees, saturation 0..100, luminance -100..100
uniform vec3 gradingControls; // blending, balance, amount
uniform int detailPass;
uniform vec4 detailSharp;
uniform vec4 detailNoise;
uniform vec2 detailColor;
uniform bool detailMask;
uniform float detailScale;
uniform vec4 imageGeometry; // crop origin xy, full image width/height
out vec4 outputColor;
uniform bool opticsEnabled;
uniform vec4 opticsDistortion; // k1,k2,k3,crop zoom
uniform vec4 opticsVignette; // profile EV polynomial, manual EV
uniform vec2 opticsCA;
uniform float opticsMidpoint;
uniform vec3 opticsPurple; // amount,hue,range
uniform vec3 opticsGreen;
vec3 decodeOptics(vec3 c) { return mix(pow((c + 0.055) / 1.055, vec3(2.4)), c / 12.92, lessThanEqual(c, vec3(0.04045))); }
vec3 encodeOptics(vec3 c) { c = clamp(c,0.0,1.0); return mix(1.055 * pow(c,vec3(1.0/2.4))-0.055, c*12.92, lessThanEqual(c,vec3(0.0031308))); }
vec3 opticsFetch(ivec2 p) {
    ivec2 size = textureSize(pixels,0); p = clamp(p,ivec2(0),size-1);
    if (displayInput) return decodeOptics(texelFetch(pixels,ivec2(p.x,size.y-1-p.y),0).rgb);
    return texelFetch(pixels,p,0).rgb;
}
vec3 opticsSample(vec2 p) {
    p = clamp(p,vec2(0.0),vec2(textureSize(pixels,0)-1));
    ivec2 i = ivec2(floor(p)); vec2 f = fract(p);
    if (f.x < 1e-6 && f.y < 1e-6) return opticsFetch(i);
    return mix(mix(opticsFetch(i),opticsFetch(i+ivec2(1,0)),f.x),mix(opticsFetch(i+ivec2(0,1)),opticsFetch(i+ivec2(1,1)),f.x),f.y);
}
vec3 opticalInput(ivec2 position, out float edge) {
    vec2 n = (2.0*(vec2(position)+imageGeometry.xy+0.5)/imageGeometry.zw-1.0)/opticsDistortion.w;
    float r2 = dot(n,n)*0.5;
    float scale = clamp(1.0+r2*(opticsDistortion.x+r2*(opticsDistortion.y+r2*opticsDistortion.z)),0.1,4.0);
    vec2 center = imageGeometry.zw*0.5-0.5-imageGeometry.xy;
    vec2 radial = n*scale*imageGeometry.zw*0.5;
    vec2 q = radial + center;
    vec2 fullQ = q + imageGeometry.xy;
    edge = 0.0;
    if (any(lessThan(fullQ,vec2(-0.5))) || any(greaterThan(fullQ,imageGeometry.zw-0.5))) return vec3(0.0);
    vec3 c = vec3(opticsSample(radial*(1.0+opticsCA.x)+center).r,opticsSample(q).g,opticsSample(radial*(1.0+opticsCA.y)+center).b);
    if (opticsPurple.x > 0.0 || opticsGreen.x > 0.0)
      edge = clamp((abs(opticsSample(q+vec2(1,0)).g-opticsSample(q-vec2(1,0)).g)+abs(opticsSample(q+vec2(0,1)).g-opticsSample(q-vec2(0,1)).g))*2.0,0.0,1.0);
    float ev = r2*(opticsVignette.x+r2*(opticsVignette.y+r2*opticsVignette.z))+opticsVignette.w*smoothstep(opticsMidpoint*0.009,1.0,r2);
    return c*exp2(clamp(ev,-4.0,4.0));
}
float fringeWeight(float hue,vec3 p) {
    float diff = abs(hue-p.y); diff = min(diff,360.0-diff);
    return p.x/100.0*(1.0-smoothstep(p.z*0.5,p.z,diff));
}
vec3 opticsDefringe(vec3 c,float edge) {
    float hi = max(c.r,max(c.g,c.b)), lo = min(c.r,min(c.g,c.b)), d = hi-lo;
    if (d < 1e-7 || edge == 0.0) return c;
    float h = hi == c.r ? (c.g-c.b)/d : hi == c.g ? (c.b-c.r)/d+2.0 : (c.r-c.g)/d+4.0;
    h = mod(h*60.0+360.0,360.0);
    float strength = max(fringeWeight(h,opticsPurple),fringeWeight(h,opticsGreen))*edge;
    return mix(c,vec3(dot(c,vec3(0.2126,0.7152,0.0722))),strength);
}


// Same scene-linear Rec.2020/D65 -> sRGB view as pipeline.rs / color.rs.
vec3 process(vec3 c) {
    if (systemRendered) return c;
    c = (whiteBalance * c) * gains;
    float y = dot(c, vec3(0.2627002, 0.67799807, 0.059301715));
    if (y <= 1e-10) return vec3(0.0);
    float z = log2(y / 0.18);
    float shadow = 1.0 / (1.0 + exp2(z + 1.0));
    float highlight = 1.0 / (1.0 + exp2(1.0 - z));
    float ev = 2.0 * (tones.y * shadow + tones.x * highlight) / 100.0
        + (tones.w * shadow * shadow + tones.z * highlight * highlight) / 100.0;
    float toneY = 0.18 * exp2((z + ev) * contrast);
    c *= toneY / y;
    float hi = max(max(max(c.r, c.g), c.b), 1e-8);
    float lo = min(min(c.r, c.g), c.b);
    float chroma = clamp((hi - lo) / hi, 0.0, 1.0);
    float sat = (1.0 + saturation.x / 100.0)
        * (1.0 + saturation.y / 100.0 * (1.0 - chroma));
    return vec3(toneY) + (c - toneY) * sat;
}

vec3 cameraView(vec3 c) {
    if (!cameraLookEnabled) return c;
    float y = dot(c,vec3(0.2126,0.7152,0.0722));
    if (y <= 1e-10) return c;
    float x = clamp(y,0.0,1.0)*4095.0;
    int i = int(floor(x));
    float target = mix(texelFetch(cameraLookTable,ivec2(i,0),0).r,
        texelFetch(cameraLookTable,ivec2(min(i+1,4095),0),0).r,fract(x));
    return clamp(c*target/y,0.0,1.0);
}
vec3 display(vec3 c) {
    vec3 xyz = vec3(
        dot(vec3(0.636958, 0.1446169, 0.16888098), c),
        dot(vec3(0.2627002, 0.67799807, 0.059301715), c),
        dot(vec3(0.0, 0.028072692, 1.0609851), c)
    );
    vec3 rgb = vec3(
        dot(vec3(3.24097, -1.5373832, -0.49861076), xyz),
        dot(vec3(-0.96924365, 1.8759675, 0.04155506), xyz),
        dot(vec3(0.05563008, -0.20397696, 1.0569715), xyz)
    );
    if (systemRendered) {
        vec3 linear = clamp(rgb, 0.0, 1.0);
        return mix(1.055 * pow(linear, vec3(1.0 / 2.4)) - 0.055, 12.92 * linear, lessThanEqual(linear, vec3(0.0031308)));
    }
    float y = max(dot(rgb, vec3(0.2126, 0.7152, 0.0722)), 0.0);
    if (y <= 1e-10) return vec3(0.0);
    float target = y <= 0.75 ? y : 0.75 + 0.25 * (1.0 - exp(-(y - 0.75) / 0.25));
    vec3 scaled = rgb * (target / y);
    vec3 delta = scaled - target;
    float scale = 1.0;
    for (int i = 0; i < 3; i++) {
        if (delta[i] > 0.0) scale = min(scale, (1.0 - target) / delta[i]);
        if (delta[i] < 0.0) scale = min(scale, -target / delta[i]);
    }
    vec3 linear = clamp(vec3(target) + delta * scale, 0.0, 1.0);
    return cameraView(mix(1.055 * pow(linear, vec3(1.0 / 2.4)) - 0.055,
        12.92 * linear, lessThanEqual(linear, vec3(0.0031308))));
}

float curveValue(float value, int channel) {
    float x = clamp(value, 0.0, 1.0) * 4095.0;
    int i = int(floor(x));
    return mix(texelFetch(curveTable, ivec2(i, 0), 0)[channel], texelFetch(curveTable, ivec2(min(4095, i + 1), 0), 0)[channel], fract(x));
}
vec3 applyCurves(vec3 c) {
    if (!curveEnabled || curvesInInput) return c;
    float y = dot(c, vec3(0.2126, 0.7152, 0.0722));
    float target = curveValue(y, 0);
    vec3 scaled = y > 1e-10 ? c * target / y : vec3(target);
    float gamut = 1.0;
    for (int i = 0; i < 3; i++) {
        float d = scaled[i] - target;
        if (d > 0.0) gamut = min(gamut, (1.0 - target) / d);
        if (d < 0.0) gamut = min(gamut, -target / d);
    }
    vec3 preserved = vec3(target) + (scaled - target) * gamut;
    for (int i = 0; i < 3; i++) c[i] = curveValue(mix(preserved[i], curveValue(c[i], 0), refineSaturation), i + 1);
    return c;
}
vec3 applyCalibration(vec3 inputColor) {
    if (!calibrationEnabled || curvesInInput) return inputColor;
    vec3 c = decodeOptics(inputColor);
    float y = dot(c, vec3(0.2126,0.7152,0.0722));
    float tint = shadowTint / 100.0 * 0.12 * y * (1.0-smoothstep(0.0,0.25,y));
    vec3 colored = calibrationMatrix * c + tint * vec3(1.0,-(0.2126+0.0722)/0.7152,1.0);
    float gamut = 1.0;
    for (int i=0; i<3; i++) {
        float d = colored[i]-y;
        if (d>0.0) gamut=min(gamut,(1.0-y)/d);
        if (d<0.0) gamut=min(gamut,-y/d);
    }
    return encodeOptics(vec3(y)+(colored-y)*gamut);
}
vec3 applyMixer(vec3 c) {
    if (!mixerEnabled || curvesInInput) return c;
    float hi = max(c.r, max(c.g, c.b));
    float lo = min(c.r, min(c.g, c.b));
    float d = hi - lo;
    float l = (hi + lo) / 2.0;
    if (d < 1e-7) return c;
    float h = hi == c.r ? (c.g - c.b) / d : hi == c.g ? (c.b - c.r) / d + 2.0 : (c.r - c.g) / d + 4.0;
    h = mod(h * 60.0 + 360.0, 360.0);
    float s = d / (1.0 - abs(2.0 * l - 1.0));
    float centers[9] = float[9](0.0, 30.0, 60.0, 120.0, 180.0, 240.0, 270.0, 300.0, 360.0);
    int index = 0;
    for (int i = 1; i < 8; i++) if (h >= centers[i]) index = i;
    float t = smoothstep(centers[index], centers[index + 1], h);
    vec3 delta = mix(mixerBands[index], mixerBands[(index + 1) % 8], t);
    h = mod(h + delta.x * 0.3 + 360.0, 360.0);
    float sat = clamp(s * (1.0 + delta.y / 100.0), 0.0, 1.0);
    float light = clamp(l + delta.z / 100.0 * 0.5 * (4.0 * l * (1.0 - l)) * min(1.0, s * 4.0), 0.0, 1.0);
    float chroma = (1.0 - abs(2.0 * light - 1.0)) * sat;
    vec3 k = mod(vec3(0.0, 8.0, 4.0) + h / 30.0, 12.0);
    return clamp(vec3(light) - chroma / 2.0 * clamp(min(k - 3.0, 9.0 - k), -1.0, 1.0), 0.0, 1.0);
}
vec3 applyGrading(vec3 c) {
    if (!gradingEnabled || curvesInInput) return c;
    float y = dot(c, vec3(0.2126, 0.7152, 0.0722));
    float position = clamp(y + gradingControls.y * 0.0025, 0.0, 1.0);
    float width = 0.18 + gradingControls.x * 0.0027;
    vec3 d = (vec3(position) - vec3(0.0, 0.5, 1.0)) / width;
    vec3 weights = exp(-0.5 * d * d);
    weights /= dot(weights, vec3(1.0));
    vec4 w = vec4(weights, 1.0);
    float lum = 0.0;
    vec3 tint = vec3(0.0);
    for (int i = 0; i < 4; i++) {
        vec3 grade = gradingBands[i];
        vec3 k = mod(vec3(0.0, 8.0, 4.0) + grade.x / 30.0, 12.0);
        vec3 rgb = vec3(0.5) - 0.5 * clamp(min(k - 3.0, 9.0 - k), -1.0, 1.0);
        tint += (rgb - dot(rgb, vec3(0.2126, 0.7152, 0.0722))) * grade.y / 100.0 * w[i];
        lum += grade.z / 100.0 * w[i];
    }
    lum = clamp(lum, -1.0, 1.0);
    float target = y + lum * 0.5 * (lum >= 0.0 ? 1.0 - y : y);
    vec3 colored = (y > 1e-7 ? c * target / y : vec3(target)) + 2.0 * target * (1.0 - target) * tint;
    float gamut = 1.0;
    for (int i = 0; i < 3; i++) {
        float delta = colored[i] - target;
        if (delta > 0.0) gamut = min(gamut, (1.0 - target) / delta);
        if (delta < 0.0) gamut = min(gamut, -target / delta);
    }
    return clamp(mix(c, vec3(target) + (colored - target) * gamut, gradingControls.z / 100.0), 0.0, 1.0);
}
vec3 base(ivec2 position) {
    ivec2 size = textureSize(pixels, 0);
    position = clamp(position, ivec2(0), size - 1);
    if (displayInput) return applyGrading(applyCurves(applyMixer(applyCalibration(texelFetch(pixels, ivec2(position.x, size.y - 1 - position.y), 0).rgb))));
    return applyGrading(applyCurves(applyMixer(applyCalibration(display(process(texelFetch(pixels, position, 0).rgb))))));
}
float luminance(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 detailSample(vec2 p) {
    ivec2 i = ivec2(floor(p)); vec2 f = fract(p);
    if (f.x < 1e-6 && f.y < 1e-6) return base(i);
    return mix(mix(base(i), base(i + ivec2(1,0)), f.x), mix(base(i + ivec2(0,1)), base(i + ivec2(1,1)), f.x), f.y);
}
vec3 denoise(ivec2 p) {
    vec3 c = base(p);
    if (detailNoise.x == 0.0 && detailNoise.w == 0.0) return c;
    float cy = luminance(c);
    float sy = 0.008 + detailNoise.x * 0.0012 * (1.0 - detailNoise.y * 0.0085);
    float sc = 0.01 + detailNoise.w * 0.0015 * (1.0 - detailColor.x * 0.008);
    float spatial = 0.65 + detailColor.y * 0.02;
    float sumY = 0.0, wySum = 0.0, wcSum = 0.0;
    vec3 sumC = vec3(0.0);
    for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
        vec3 n = base(p + ivec2(x,y)); float ny = luminance(n), delta = ny - cy;
        vec3 chroma = n - ny - (c - cy);
        float space = float(x*x+y*y);
        float wy = exp(-space/2.0-delta*delta/(2.0*sy*sy));
        float wc = exp(-space/(2.0*spatial*spatial)-delta*delta/0.0288-dot(chroma,chroma)/(2.0*sc*sc));
        sumY += ny*wy; wySum += wy; sumC += (n-ny)*wc; wcSum += wc;
    }
    float average = sumY/wySum;
    float target = cy + (average-cy)*detailNoise.x/100.0*(1.0-detailNoise.z/100.0*clamp(abs(average-cy)*20.0,0.0,1.0));
    return clamp(vec3(target) + c-cy + (sumC/wcSum-(c-cy))*detailNoise.w/100.0,0.0,1.0);
}
vec3 sharpen(ivec2 p) {
    vec3 c = base(p); float cy = luminance(c);
    if (detailSharp.x == 0.0 && !detailMask) return c;
    float left = luminance(base(p+ivec2(-1,0))), right = luminance(base(p+ivec2(1,0)));
    float up = luminance(base(p+ivec2(0,-1))), down = luminance(base(p+ivec2(0,1)));
    float edge = length(vec2(right-left,down-up))*0.5;
    float mask = detailSharp.w == 0.0 ? 1.0 : smoothstep(detailSharp.w*0.0015,detailSharp.w*0.0015+0.04,edge);
    if (detailMask) return vec3(mask);
    float sum = 0.0, weights = 0.0;
    float radius = max(0.5,detailSharp.y*detailScale);
    for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
        float w = exp(-float(x*x+y*y)/2.0);
        sum += luminance(detailSample(vec2(p)+vec2(x,y)*radius))*w; weights += w;
    }
    float high = cy-sum/weights, fine = (cy-(left+right+up+down)/4.0)*1.5;
    float delta = clamp(mix(high,fine,detailSharp.z/100.0)*detailSharp.x/100.0*1.5*mask,-0.15,0.15);
    return clamp(c+delta,0.0,1.0);
}
float average(ivec2 position, int radius) {
    float sum = 0.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
        sum += luminance(base(position + ivec2(x, y) * radius));
    }
    return sum / 9.0;
}
float hash(uvec2 p) {
    uint h = p.x * 374761393u ^ p.y * 668265263u;
    h = (h ^ (h >> 13u)) * 1274126177u;
    return float((h ^ (h >> 16u)) & 65535u) / 65535.0 - 0.5;
}
float noise(vec2 p) {
    uvec2 i = uvec2(floor(p));
    vec2 f = smoothstep(0.0, 1.0, fract(p));
    return mix(mix(hash(i), hash(i + uvec2(1, 0)), f.x),
        mix(hash(i + uvec2(0, 1)), hash(i + uvec2(1, 1)), f.x), f.y);
}
void main() {
    ivec2 size = textureSize(pixels, 0);
    ivec2 position = ivec2(gl_FragCoord.xy);
    position.y = size.y - 1 - position.y;
    if (opticsEnabled && !curvesInInput) {
        float edge; vec3 inputColor = opticalInput(position,edge);
        vec3 c = displayInput ? encodeOptics(inputColor) : display(process(inputColor));
        outputColor = vec4(applyGrading(applyCurves(applyMixer(applyCalibration(opticsDefringe(c,edge))))),1.0);
        return;
    }
    if (detailPass == 1) { outputColor = vec4(denoise(position),1.0); return; }
    if (detailPass == 2) { outputColor = vec4(sharpen(position),1.0); return; }
    vec3 c = base(position);
    float shortEdge = min(imageGeometry.z, imageGeometry.w);
    float y = luminance(c);
    float detail = 0.0;
    if (effects.x != 0.0) detail += effects.x / 100.0 * (y - average(position, max(1, int(floor(shortEdge * 0.002 + 0.5)))));
    if (effects.y != 0.0) detail += effects.y / 100.0 * (y - average(position, max(1, int(floor(shortEdge * 0.02 + 0.5))))) * (4.0 * y * (1.0 - y));
    c = clamp(c + clamp(detail, -0.25, 0.25), 0.0, 1.0);
    if (effects.z != 0.0) {
        float transmission = exp2(-effects.z * 0.006);
        c = clamp((c - 0.8 * (1.0 - transmission)) / transmission, 0.0, 1.0);
    }
    if (effects.w != 0.0) {
        vec2 n = 2.0 * (vec2(position) + imageGeometry.xy + 0.5) / imageGeometry.zw - 1.0;
        float amount = effects.w / 100.0 * smoothstep(0.0, 1.0, (dot(n, n) - 0.15) / 1.25);
        if (amount < 0.0) c *= exp2(amount * 1.5);
        else c += (1.0 - c) * amount * 0.65;
    }
    if (grain.x != 0.0) {
        vec2 g = (vec2(position) + imageGeometry.xy + 0.5) * 1000.0 / shortEdge / (0.65 + grain.y * 0.0335);
        float rough = grain.z / 100.0;
        float n = noise(g) * (1.0 - rough * 0.5) + noise(g * 2.0 + vec2(19.0, 7.0)) * rough * 0.5;
        float lum = luminance(c);
        c = clamp(c + n * grain.x / 100.0 * 0.12 * (0.25 + 0.75 * sqrt(max(0.0, 4.0 * lum * (1.0 - lum)))), 0.0, 1.0);
    }
    outputColor = vec4(c, 1.0);
}
