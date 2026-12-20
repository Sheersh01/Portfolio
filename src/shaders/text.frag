precision highp float;

uniform sampler2D uAtlas;
uniform vec3 uColor;
uniform float uWeight;      // outline offset in distance field units
uniform float uPixelRange;  // distance field width in device pixels
uniform float uProgress;    // 0 to 1, dissolves the text in
uniform float uPreloader;   // seconds into the preloader, negative for page text

in vec2 vUv;
in vec2 vEm;
in float vTone;
out vec4 fragColor;

float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

void main() {
  vec3 field = texture(uAtlas, vUv).rgb;
  float median = max(min(field.r, field.g), min(max(field.r, field.g), field.b));
  float edge = median - 0.5 + uWeight;

  vec3 color = uColor;
  float shown = 1.0;

  bool preloader = uPreloader >= 0.0;
  if (uProgress < 1.0 || preloader) {
    float grain = noise(vEm * 7.0) * 0.65 + noise(vEm * 17.0) * 0.35;
    float soak = smoothstep(grain - 0.12, grain + 0.12, uProgress * 1.24 - 0.12);

    if (preloader) {
      // "Does" turns red while the rest goes dark, then burns away
      float turn = smoothstep(2.0, 4.0, uPreloader);
      color = mix(color, vTone > 0.5 ? vec3(1.0, 0.0, 0.0) : vec3(0.0), turn);
      if (vTone > 0.5) {
        float leave = clamp(uPreloader - 4.5, 0.0, 1.0) * 1.24 - 0.12;
        soak *= 1.0 - smoothstep(grain - 0.12, grain + 0.12, leave);
      }
    } else {
      color = mix(vec3(0.55, 0.02, 0.02), color, soak);
    }
    // Strokes start thin and swell to full weight, like ink taking to paper
    edge -= (1.0 - soak) * 0.18;
    shown = soak;
  }

  float alpha = clamp(edge * uPixelRange + 0.5, 0.0, 1.0) * shown;
  if (alpha < 0.004) discard;
  fragColor = vec4(color, alpha);
}
