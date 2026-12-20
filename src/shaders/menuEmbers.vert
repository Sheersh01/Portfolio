precision highp float;

uniform vec2 uResolution;
uniform vec2 uOrigin;
uniform float uReach;
uniform float uBurn;
uniform float uTime;
uniform float uPixelRatio;

in vec4 seed;
in float loose; // 1 for embers that keep floating in the room

out float vHeat;

#include lib/noise.glsl;
#include lib/burnField.glsl;

void main() {
  float aspect = uResolution.x / uResolution.y;
  vec2 home = vec2(seed.x * aspect, seed.y);
  float age;
  vec2 at;
  float size;

  if (loose > 0.5) {
    age = fract(seed.z + uTime * (0.03 + seed.w * 0.05));
    at = vec2(home.x + sin(uTime * 0.5 + seed.y * 30.0) * 0.04, age * 1.15 - 0.08);
    vHeat = sin(age * 3.1416) * smoothstep(0.0, 0.1, uBurn - burnField(at)) * (0.35 + 0.65 * seed.w);
    vHeat *= 0.6 + 0.4 * sin(uTime * (3.0 + seed.y * 5.0) + seed.x * 40.0);
    size = 2.0 + seed.w * 4.5;
  } else {
    // Thrown up as the rim passes. Tied to uBurn, so it all runs backwards too.
    age = (uBurn - burnField(home)) / (0.14 + seed.w * 0.2);
    float alive = step(0.0, age) * step(age, 1.0);
    at = home + vec2(sin(age * 7.0 + seed.z * 20.0) * 0.025 + (seed.z - 0.5) * 0.16 * age, age * (0.08 + seed.w * 0.28));
    vHeat = alive * (1.0 - age) * 1.4;
    size = mix(5.0, 1.5, age) * (0.5 + seed.w);
  }

  gl_PointSize = size * uPixelRatio * 2.0;
  gl_Position = vHeat > 0.01 ? vec4(at / vec2(aspect, 1.0) * 2.0 - 1.0, 0.0, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}
