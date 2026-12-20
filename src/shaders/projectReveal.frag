// A project image arrives in four layers of smoke that chase each other down it:
// black, crimson, a red print of the image, and at last the image itself.
precision highp float;

uniform sampler2D uImage;
uniform vec4 uRect;
uniform vec2 uCover; // object-fit: cover
uniform float uProgress;
uniform float uTime;
uniform float uSeed;

in vec2 vAt;
out vec4 fragColor;

#include lib/noise.glsl;

const float REACH = 0.36; // the furthest an edge strays from a straight line
const float SOFT = 0.085; // half the width of a smoky edge

float fbm(vec2 p) {
  return noise(p) * 0.55 + noise(p * 2.3 + 4.1) * 0.3 + noise(p * 5.1 + 9.7) * 0.15;
}

// How far a layer has passed this point. Below 0 it has yet to arrive.
float layer(float index, vec2 p) {
  float start = index * 0.15;
  float front = mix(-REACH, 1.0 + REACH, clamp((uProgress - start) / (1.0 - 3.0 * 0.15), 0.0, 1.0));
  vec2 seed = vec2(uSeed * 3.7, index * 17.0);
  float stray = (fbm(p * vec2(2.4, 3.6) + seed - vec2(0.0, uTime * 0.35)) - 0.5) * 0.62;
  return front - vAt.y - stray;
}

void main() {
  vec2 p = vAt * uRect.zw / uRect.w;
  float alpha = smoothstep(-SOFT, SOFT, layer(0.0, p));
  if (alpha <= 0.0) discard;

  float crimsonAt = layer(1.0, p);
  float printAt = layer(2.0, p);
  float imageAt = layer(3.0, p);

  // The image is still molten where it has just arrived
  float molten = 1.0 - smoothstep(0.0, 0.5, imageAt);
  vec2 melt = vec2(noise(p * 4.0 + uSeed) - 0.5, noise(p * vec2(9.0, 2.0) + uSeed) - 0.5) * molten * vec2(0.03, 0.09);
  vec2 uv = (vAt + melt - 0.5) * uCover + 0.5;
  vec3 image = texture(uImage, uv).rgb;
  float light = dot(image, vec3(0.5, 0.3, 0.2));

  vec3 crimson = vec3(0.62, 0.012, 0.045);
  // Hard threshold, like a worn out photocopy
  float shape = smoothstep(0.02, 0.05, light - 0.3 + (fbm(p * 9.0) - 0.5) * 0.16);
  vec3 print = mix(vec3(0.07, 0.0, 0.012), vec3(0.93, 0.05, 0.025), shape);

  vec3 color = vec3(0.012, 0.002, 0.004);
  color = mix(color, crimson, smoothstep(-SOFT, SOFT, crimsonAt));
  color = mix(color, print, smoothstep(-SOFT, SOFT, printAt));
  color = mix(color, image, smoothstep(-SOFT, SOFT, imageAt));
  // The last edge still glows
  color += vec3(0.75, 0.16, 0.03) * exp(-abs(imageAt) * 22.0) * 0.4;

  fragColor = vec4(color * alpha, alpha);
}
