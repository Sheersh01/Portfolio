precision highp float;

uniform sampler2D uAtlas;
uniform vec2 uRange; // distance field width in atlas uv
uniform vec3 uColor;
uniform float uOpacity;
uniform float uBurn;
uniform float uSeed;

in vec2 vUv;
in vec2 vLocal;
out vec4 fragColor;

#include lib/noise.glsl;
#include lib/cardBurn.glsl;

void main() {
  float left = uBurn > 0.0 ? cardBurn(vLocal) : 1.0;
  if (left < 0.0) discard;
  vec3 field = texture(uAtlas, vUv).rgb;
  float edge = max(min(field.r, field.g), min(max(field.r, field.g), field.b)) - 0.485;
  float pixels = max(0.5 * dot(uRange, 1.0 / fwidth(vUv)), 1.0);
  float alpha = clamp(edge * pixels + 0.5, 0.0, 1.0) * uOpacity * smoothstep(0.0, 0.13, left);
  fragColor = vec4(uColor * alpha, alpha);
}
