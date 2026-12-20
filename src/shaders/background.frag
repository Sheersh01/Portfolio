precision highp float;

uniform sampler2D uSilk;
uniform sampler2D uDamask;
uniform sampler2D uVelocity;
uniform sampler2D uDye;
uniform vec2 uResolution;   // css px
uniform vec2 uSilkTexel;
uniform vec2 uDyeTexel;
uniform vec2 uProjects;     // top and bottom of the projects section, css px from the viewport top
uniform float uDamaskShift; // css px
uniform vec2 uCandle;       // css px from the top left of the viewport
uniform float uReveal;
uniform float uTime;

in vec2 vUv;
out vec4 fragColor;

const vec2 TILE = vec2(450.0, 600.0);
const float SILK_BRIGHTNESS = 0.6;
const float WALL_BRIGHTNESS = 0.8;
const float WEAVE_START = 0.3;    // viewport heights before the wallpaper where the damask starts to show
const float WEAVE_END = 0.35;     // and how far into it the change is complete
const float WEAVE_DRIFT = 0.34;   // how unevenly it arrives, 0 is a straight line
const float CANDLE_REACH = 0.8;   // of the short side of the viewport
const float CANDLE_RELIEF = 0.5;  // depth of the embossing

// Light on the damask relative to its average, so 1 changes nothing.
// src/images/damask.webp is bg3.webp, evenly lit and made to tile.
float damask(vec2 px, float lod) {
  vec2 uv = (px - vec2(uResolution.x * 0.5 - TILE.x * 0.5, uDamaskShift)) / TILE;
  return textureLod(uDamask, uv, lod).r * 4.0;
}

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

// Eases in and out softer than smoothstep, so neither end shows as a line
float ramp(float from, float to, float x) {
  float t = clamp((x - from) / (to - from), 0.0, 1.0);
  return t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
}

// Damask in the colours of the silk
vec3 crimson(float light) {
  return light * vec3(0.105, 0.007, 0.0091) + light * light * vec3(0.00245, 0.00147, 0.00118);
}

// One cloth hangs behind the whole page. It starts as plain silk, and the
// damask weaves itself in on the way to the projects section.
void main() {
  float aspect = uResolution.x / uResolution.y;
  vec2 spot = vec2(vUv.x, 1.0 - vUv.y) * uResolution;

  // Distance to the wallpaper in viewport heights, negative inside it
  float outside = max(uProjects.x - spot.y, spot.y - uProjects.y) / uResolution.y;
  float wet = ramp(0.0, 0.25, outside); // fluid dries up before the paper

  // The fluid: thickness in x, short lived heat in y
  vec2 push = texture(uVelocity, vUv).xy * vec2(1.0 / aspect, 1.0) * 0.045 * wet;
  vec2 dye = texture(uDye, vUv).xy * wet;
  vec2 slope = wet * vec2(
    texture(uDye, vUv + vec2(uDyeTexel.x, 0.0)).x - texture(uDye, vUv - vec2(uDyeTexel.x, 0.0)).x,
    texture(uDye, vUv + vec2(0.0, uDyeTexel.y)).x - texture(uDye, vUv - vec2(0.0, uDyeTexel.y)).x
  );

  // Folds
  vec2 suv = vUv - push;
  vec2 e = uSilkTexel * 1.5;
  vec2 cloth = texture(uSilk, suv).xy;
  vec2 grad = vec2(
    (texture(uSilk, suv + vec2(e.x, 0.0)).x - texture(uSilk, suv - vec2(e.x, 0.0)).x) / (2.0 * e.x * aspect),
    (texture(uSilk, suv + vec2(0.0, e.y)).x - texture(uSilk, suv - vec2(0.0, e.y)).x) / (2.0 * e.y)
  );
  vec3 normal = normalize(vec3(-grad * 0.26, 1.0));
  float diffuse = max(dot(normal, normalize(vec3(-0.55, 0.45, 0.6))), 0.0);
  float sheen = pow(max(dot(normal, normalize(vec3(-0.5, 0.35, 1.0))), 0.0), 26.0);

  vec2 px = spot + vec2(-push.x, push.y) * uResolution + slope * vec2(-26.0, 26.0);

  // The damask arrives in drifting patches that follow the folds, not in a row
  float drift = 0.0;
  if (abs(outside) < 0.6) { // further away it could not change the result
    vec2 patchAt = vec2(vUv.x * aspect, outside) + 20.0;
    drift = noise(patchAt * 3.1) * 0.65 + noise(patchAt * 7.3) * 0.35 - 0.5;
  }
  float at = outside + drift * WEAVE_DRIFT + (cloth.x - 0.5) * 0.1;
  float weave = ramp(WEAVE_START, -WEAVE_END, at);      // the pattern appears in the silk
  float wall = ramp(WEAVE_START * 0.3, -WEAVE_END, at); // the silk flattens into wallpaper
  float ink = smoothstep(0.06, 0.42, dye.x);

  // It starts out of focus and sharpens as it gets stronger
  float pattern = damask(px, 3.5 * (1.0 - max(weave, ink)));

  // Plain silk
  vec3 color = mix(vec3(0.034, 0.004, 0.007), vec3(0.36, 0.024, 0.036), cloth.x * diffuse);
  color += vec3(0.34, 0.045, 0.05) * sheen * (0.45 + 0.55 * cloth.y) * (0.25 + 0.75 * cloth.x);
  color *= mix(0.75, 1.15, cloth.y);
  // A dim light from the other side keeps the folds readable in the shadows
  float fill = pow(max(dot(normal, normalize(vec3(0.6, -0.3, 0.75))), 0.0), 7.0);
  color += vec3(0.17, 0.011, 0.02) * fill + vec3(0.03, 0.002, 0.004) * normal.z;
  color *= SILK_BRIGHTNESS;

  if (weave > 0.002) {
    // First the pattern only redistributes the light already on the silk, so
    // the cloth gets neither darker nor brighter where it begins
    color *= mix(1.0, min(pow(pattern, 0.7), 2.4) * 1.12, weave);

    // Damask, shaded by the very same folds
    float fold = 0.72 + cloth.x * diffuse * 0.5 + sheen * 0.35 * cloth.x;
    vec3 woven = color * 0.2 + crimson(pattern) * fold * 1.05 * WALL_BRIGHTNESS;
    color = mix(color, woven, wall);

    // A candle held at the cursor
    float unit = min(uResolution.x, uResolution.y);
    vec2 away = uCandle - px;
    float reach = length(away) / (unit * CANDLE_REACH);
    float flicker = 1.0 + 0.035 * sin(uTime * 7.3) + 0.03 * sin(uTime * 12.7 + 1.3) + 0.025 * sin(uTime * 3.1);
    float glow = flicker / (1.0 + reach * reach * 3.0);
    glow *= glow;

    // The black ornament stands proud of the red ground
    vec2 relief = vec2(
      damask(px + vec2(1.5, 0.0), 1.0) - damask(px - vec2(1.5, 0.0), 1.0),
      damask(px + vec2(0.0, 1.5), 1.0) - damask(px - vec2(0.0, 1.5), 1.0)
    );
    vec3 bump = normalize(vec3(relief * CANDLE_RELIEF, 1.0));
    vec3 light = normalize(vec3(away, unit * 0.2));
    float facing = max(dot(bump, light), 0.0);
    float edge = pow(max(dot(bump, normalize(light + vec3(0.0, 0.0, 1.0))), 0.0), 24.0);
    // Only edges shine, a flat wall facing the candle does not
    edge *= smoothstep(0.02, 0.35, length(bump.xy));

    vec3 candle = (crimson(pattern) * 0.7 + pattern * vec3(0.0154, 0.0098, 0.0056)) * glow * facing;
    candle += vec3(0.5, 0.17, 0.12) * glow * edge * 0.45;
    candle += vec3(0.04, 0.007, 0.007) * glow;
    color += candle * mix(weave * 0.5, 1.0, wall);
  }
  color *= uReveal;

  // Wherever the fluid runs, the damask shows through
  color = mix(color, color * 0.35 + crimson(pattern) * 1.1, ink);

  // Wet surface on the fluid itself
  vec3 film = normalize(vec3(-slope * 5.0, 1.0));
  float gloss = pow(max(dot(film, normalize(vec3(-0.5, 0.6, 0.75))), 0.0), 22.0);
  color += ink * gloss * vec3(0.5, 0.11, 0.09) * 0.55;
  color += dye.y * vec3(0.34, 0.015, 0.02);

  float vignette = smoothstep(1.15, 0.25, length((vUv - 0.5) * vec2(1.0, 0.9)) * 1.25);
  color *= mix(0.6, 1.0, vignette);

  // Grain hides 8 bit banding in the dark gradients
  color += (hash(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) * 0.022 * (0.35 + 0.65 * uReveal);
  fragColor = vec4(max(color, 0.0), 1.0);
}
