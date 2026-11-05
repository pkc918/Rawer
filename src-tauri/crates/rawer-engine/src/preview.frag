#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D pixels;
uniform vec3 gains;
uniform mat3 whiteBalance;
uniform float contrast;
uniform vec4 tones; // highlights, shadows, whites, blacks, in v1 units
uniform vec2 saturation; // saturation, vibrance, in v1 units
out vec4 outputColor;

// Same scene-linear Rec.2020/D65 -> sRGB view as pipeline.rs / color.rs.
vec3 process(vec3 c) {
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
    return mix(1.055 * pow(linear, vec3(1.0 / 2.4)) - 0.055,
        12.92 * linear, lessThanEqual(linear, vec3(0.0031308)));
}

void main() {
    ivec2 position = ivec2(gl_FragCoord.xy);
    position.y = textureSize(pixels, 0).y - 1 - position.y;
    outputColor = vec4(display(process(texelFetch(pixels, position, 0).rgb)), 1.0);
}
