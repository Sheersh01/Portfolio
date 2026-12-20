// The page burning away. Transparent where the page is still whole, the room
// behind it where it is gone. Output is premultiplied, so light adds up.
precision highp float;

uniform sampler2D uDamask;
uniform vec2 uResolution; // css px
uniform vec2 uOrigin;     // the burger, in viewport heights
uniform float uReach;
uniform float uBurn;
uniform float uTime;
uniform vec2 uCandle;     // css px from the top left
uniform vec2 uLook;       // -1 to 1, parallax

in vec2 vUv;
out vec4 fragColor;

#include lib/noise.glsl;
#include lib/burnField.glsl;

float damask(vec2 px, float lod) {
  return textureLod(uDamask, px / vec2(450.0, 600.0), lod).r * 4.0;
}

// Crimson at the edges of a flame, pale gold in its heart
vec3 fireColor(float heat) {
  vec3 color = mix(vec3(0.35, 0.01, 0.005), vec3(0.95, 0.16, 0.02), smoothstep(0.05, 0.45, heat));
  color = mix(color, vec3(1.0, 0.55, 0.14), smoothstep(0.4, 0.8, heat));
  return mix(color, vec3(1.0, 0.9, 0.62), smoothstep(0.8, 1.25, heat)) * smoothstep(0.0, 0.2, heat);
}

vec3 room(vec2 px) {
  float unit = min(uResolution.x, uResolution.y);
  vec2 at = px + uLook * vec2(-14.0, 10.0);
  float pattern = damask(at, 0.6);
  vec2 relief = vec2(
    damask(at + vec2(1.5, 0.0), 1.0) - damask(at - vec2(1.5, 0.0), 1.0),
    damask(at + vec2(0.0, 1.5), 1.0) - damask(at - vec2(0.0, 1.5), 1.0)
  );
  vec3 normal = normalize(vec3(relief * 0.5, 1.0));

  vec2 away = uCandle - px;
  float reach = length(away) / (unit * 0.75);
  float flicker = 1.0 + 0.05 * sin(uTime * 7.3) + 0.04 * sin(uTime * 12.7 + 1.3);
  float glow = flicker / (1.0 + reach * reach * 3.0);
  glow *= glow;
  float facing = max(dot(normal, normalize(vec3(away, unit * 0.2))), 0.0);

  vec3 paper = pattern * vec3(0.1, 0.0065, 0.009) + pattern * pattern * vec3(0.0025, 0.0015, 0.0012);
  // A low light rises from below, as if from a hearth
  float hearth = smoothstep(0.1, 1.1, px.y / uResolution.y);
  vec3 color = paper * (0.42 + hearth * 0.6);
  color += (paper * 0.8 + pattern * vec3(0.016, 0.009, 0.005)) * glow * facing;

  // Smoke drifting past
  vec2 s = px / uResolution.y;
  float smoke = noise(s * 2.2 + vec2(uTime * 0.05, uTime * 0.09)) * noise(s * 4.7 + vec2(-uTime * 0.04, uTime * 0.14));
  color += vec3(0.09, 0.016, 0.013) * smoke * (0.4 + hearth);

  float vignette = smoothstep(1.25, 0.2, length((vUv - 0.5) * vec2(1.05, 0.95)) * 1.35);
  return color * mix(0.35, 1.0, vignette) + (hash(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) * 0.014;
}

// Heat of a flame h above its root (0 to 1), where the rim is d away
float tongue(float d, float h, float lick) {
  return exp(-abs(d) * mix(42.0, 18.0, h)) * smoothstep(h * 0.75, h * 0.75 + 0.4, lick) * (1.0 - h * h)
    * mix(1.0, 0.4, h) * (0.5 + lick * 0.75);
}

void main() {
  // Once the fire is out only the room is left
  if (uBurn > 1.3) {
    fragColor = vec4(max(room(vec2(vUv.x, 1.0 - vUv.y) * uResolution), 0.0), 1.0);
    return;
  }

  vec2 p = vec2(vUv.x * uResolution.x / uResolution.y, vUv.y);
  float field = burnField(p);
  float edge = uBurn - field; // above 0 the page is gone

  // Far from the fire there is nothing to work out
  if (edge < -0.3) {
    fragColor = vec4(0.0);
    return;
  }

  vec3 color = vec3(0.0);
  float alpha = 0.0;
  // Paper does not burn in smooth curves
  edge += (noise(p * 17.0) - 0.5) * 0.03 + (noise(p * 48.0) - 0.5) * 0.011;

  float gone = smoothstep(0.0, 0.0035, edge);
  if (gone > 0.0) color = room(vec2(vUv.x, 1.0 - vUv.y) * uResolution) * gone;

  if (edge < 0.45) {
    // The page browns, then chars
    float scorch = smoothstep(-0.12, -0.004, edge + (noise(p * 9.0) - 0.5) * 0.035);
    alpha = max(gone, scorch * 0.95);
    color += vec3(0.05, 0.016, 0.008) * scorch * (1.0 - scorch) * 2.0 * (1.0 - gone);

    // Glowing rim
    float rim = exp(-abs(edge) * mix(65.0, 260.0, noise(p * 6.0 + vec2(0.0, -uTime * 0.7))));
    // Veins of ember crawl through the char
    vec2 q = mat2(0.8, 0.6, -0.6, 0.8) * p;
    float vein = abs(noise(q * 34.0 + vec2(0.0, uTime * 0.5)) + noise(p * 61.0 - vec2(0.0, uTime * 0.8)) - 1.0);
    vein = smoothstep(0.13, 0.0, vein) * smoothstep(0.35, 0.75, noise(q * 11.0 + uTime * 0.4));
    color += vec3(1.0, 0.2, 0.03) * vein * smoothstep(-0.075, -0.008, edge) * (1.0 - gone) * 0.9;

    // Flames: look down for the rim. The further below it lies, the more
    // the rising noise has eaten out of the flame.
    float lick = noise(vec2(p.x * 9.0, p.y * 3.2 - uTime * 2.1)) * 0.62
               + noise(vec2(p.x * 23.0, p.y * 8.0 - uTime * 4.2)) * 0.38;
    float sway = noise(vec2(p.x * 3.0, p.y * 2.5 - uTime * 1.2)) - 0.5;
    float above = uBurn - burnField(p);
    float flame = tongue(above, 0.0, lick);
    for (int i = 1; i <= 6; i++) {
      float h = float(i) / 6.0;
      float below = uBurn - burnField(p - vec2(sway * 0.11, 0.2) * h);
      flame = max(flame, tongue(below, h, lick));
      // The rim runs between the two samples: take it from where it is exactly
      if (above * below < 0.0) flame = max(flame, tongue(0.0, h - below / (below - above) / 6.0, lick));
      above = below;
    }
    flame *= smoothstep(0.0, 0.16, uBurn);
    float heat = max(rim * 1.3, flame * 1.05);
    color += fireColor(heat) * min(heat, 1.0);
    alpha = max(alpha, flame * 0.45);

    // The room is lit by the fire that opened it
    color += vec3(0.4, 0.05, 0.012) * exp(-max(edge, 0.0) * 9.0) * gone * 0.35;
  } else {
    alpha = 1.0;
  }
  fragColor = vec4(max(color, 0.0), alpha);
}
