// A gothic playing card. Every line is a distance function, so it stays sharp
// however close or tilted the card is.
precision highp float;

uniform sampler2D uDamask;
uniform vec3 cameraPosition;
uniform vec3 uCandle;
uniform float uTime;
uniform float uHover;
uniform float uBand; // the joke and its band, hidden until the card has shown its face
uniform float uBurn;
uniform float uSeed;
uniform int uSuit; // 0 spade, 1 heart, 2 diamond, 3 club

in vec2 vUv;
in vec2 vLocal;
in vec3 vWorld;
in vec3 vNormal;
out vec4 fragColor;

const vec2 HALF = vec2(0.32, 0.5);

#include lib/noise.glsl;
#include lib/cardBurn.glsl;

float box(vec2 p, vec2 size, float radius) {
  vec2 q = abs(p) - size + radius;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - radius;
}

float heart(vec2 p) {
  p = vec2(abs(p.x), p.y + 0.5);
  if (p.x + p.y > 1.0) return length(p - vec2(0.25, 0.75)) - 0.35355;
  vec2 a = p - vec2(0.0, 1.0);
  vec2 b = p - 0.5 * max(p.x + p.y, 0.0);
  return sqrt(min(dot(a, a), dot(b, b))) * sign(p.x - p.y);
}

// The foot that spades and clubs stand on
float stem(vec2 p) {
  float width = 0.045 + 0.2 * pow(clamp((-0.1 - p.y) / 0.48, 0.0, 1.0), 2.2);
  return max(abs(p.x) - width, max(p.y + 0.05, -0.6 - p.y));
}

// Joins two shapes without a crease
float join(float a, float b) {
  float h = max(0.09 - abs(a - b), 0.0) / 0.09;
  return min(a, b) - h * h * 0.0225;
}

// All suits fit into about -0.5 to 0.5
float suit(vec2 p) {
  if (uSuit == 1) return heart(p);
  if (uSuit == 2) {
    p = abs(p);
    // Four arcs bending inwards, cut off beyond the tips
    return max(0.7765 - length(p - vec2(0.7625, 0.6866)), dot(p, vec2(0.8036, 0.5952)) - 0.3214);
  }
  if (uSuit == 0) return join(heart(vec2(p.x, 0.12 - p.y) * 1.12) / 1.12, stem(p));
  float leaves = min(length(p - vec2(0.0, 0.26)), length(vec2(abs(p.x), p.y) - vec2(0.24, -0.1))) - 0.225;
  return join(leaves, stem(p));
}

// Pointed window: straight sides, two arcs meeting at the top
float lancet(vec2 p, float width, float bottom, float spread) {
  if (p.y < 0.0) return max(abs(p.x) - width, -bottom - p.y);
  return length(vec2(abs(p.x) + spread, p.y)) - (width + spread);
}

float line(float d, float width) {
  float aa = fwidth(d);
  return 1.0 - smoothstep(width - aa, width + aa, abs(d));
}

float fill(float d) {
  float aa = fwidth(d);
  return 1.0 - smoothstep(-aa, aa, d);
}

void main() {
  vec2 p = vLocal;
  bool front = gl_FrontFacing;

  float left = cardBurn(p);
  if (uBurn > 0.0 && left < 0.0) discard;

  float outline = box(p, HALF, 0.028);
  float alpha = fill(outline);
  if (alpha <= 0.0) discard;

  vec2 weave = p * 620.0 + uSeed * 90.0;
  float pattern = textureLod(uDamask, weave / vec2(450.0, 600.0), 0.8).r * 4.0;
  float foil = 0.0;  // bone coloured metal
  float blood = 0.0; // crimson enamel
  vec2 bevel = vec2(0.0);
  vec3 base;

  foil += line(box(p, HALF - 0.022, 0.016), 0.0028);
  foil += line(box(p, HALF - 0.034, 0.01), 0.0011);

  if (front) {
    base = vec3(0.018, 0.004, 0.007) + pattern * vec3(0.028, 0.0026, 0.0037);

    // Window with tracery
    vec2 w = p - vec2(0.0, 0.1);
    float arch = lancet(w, 0.225, 0.3, 0.14);
    float inside = fill(arch);
    foil += line(arch, 0.0026) + line(arch + 0.013, 0.001);
    float big = suit((p - vec2(0.0, 0.05)) / 0.25) * 0.25;
    float tracery = line(lancet(vec2(abs(w.x) - 0.1125, w.y + 0.06), 0.1, 0.24, 0.07), 0.0012);
    vec2 rose = abs(w - vec2(0.0, 0.175));
    rose = rose.x > rose.y ? rose : rose.yx;
    tracery = max(tracery, line(length(rose - vec2(0.02, 0.0)) - 0.02, 0.0014));
    foil += tracery * inside * smoothstep(0.0, 0.012, big) * 0.6;

    // Rays behind the suit
    vec2 c = p - vec2(0.0, 0.055);
    float angle = atan(c.y, c.x);
    float rays = smoothstep(0.1, 0.9, abs(sin(angle * 16.0 + uTime * 0.06)));
    float halo = exp(-dot(c, c) * 26.0);
    base += inside * vec3(0.26, 0.014, 0.018) * halo * (0.5 + rays * 0.75 + uHover * 0.6);
    base += inside * pattern * vec3(0.045, 0.003, 0.004);

    // The suit itself
    blood = fill(big);
    foil += line(big, 0.0026) + line(big + 0.021, 0.0009) * blood * 0.7;
    // Raised like a drop of wax
    if (blood > 0.0) {
      vec2 s = (p - vec2(0.0, 0.05)) / 0.25;
      vec2 slope = vec2(suit(s + vec2(0.02, 0.0)), suit(s + vec2(0.0, 0.02))) - big / 0.25;
      bevel = slope / max(length(slope), 1e-5) * smoothstep(-0.035, 0.0, big) * blood;
    }

    // Small ornament above the name
    vec2 o = abs(p - vec2(0.0, -0.245));
    foil += line(o.x * 0.7 + o.y - 0.012, 0.0014) + line(o.y, 0.0007) * step(0.03, o.x) * step(o.x, 0.16);

    // Pips in two corners
    vec2 pip = p.y > 0.0 ? p : -p;
    foil += fill(suit((pip - vec2(-0.252, 0.425)) / 0.042) * 0.042);
  } else {
    base = vec3(0.04, 0.002, 0.004) + pattern * vec3(0.12, 0.007, 0.0095);

    // Ring for the monogram, with points like a rose window
    vec2 c = p - vec2(0.0, 0.14);
    float r = length(c);
    float petals = r - 0.17 - 0.016 * abs(sin(atan(c.y, c.x) * 8.0));
    base = mix(base, vec3(0.014, 0.003, 0.005), fill(petals));
    foil += line(petals, 0.0022) + line(r - 0.152, 0.0011);

    // Dark band for the joke, pointed at both ends
    vec2 b = abs(p - vec2(0.0, -0.21));
    float band = max(b.y - 0.085, (b.x + b.y * 0.6) - 0.28);
    base = mix(base, vec3(0.012, 0.002, 0.004), fill(band) * uBand);
    foil += line(band, 0.0018) * uBand;
  }
  foil = min(foil, 1.0);

  // Light
  vec3 normal = normalize(front ? vNormal : -vNormal);
  vec3 toCandle = uCandle - vWorld;
  float distance = length(toCandle);
  vec3 light = toCandle / distance;
  vec3 view = normalize(cameraPosition - vWorld);
  float near = 1.0 / (1.0 + distance * distance * 0.0000032);
  // Hammered surface, so the foil glitters instead of lighting up flat
  vec2 dent = vec2(noise(p * 90.0), noise(p * 90.0 + 40.0)) - 0.5;
  vec3 rough = normalize(normal + vec3(dent * 0.5, 0.0));
  float diffuse = max(dot(normal, light), 0.0);
  float shine = pow(max(dot(rough, normalize(light + view)), 0.0), 36.0);
  float gloss = pow(max(dot(normal, normalize(light + view)), 0.0), 90.0);

  vec3 color = base * (0.85 + diffuse * near * 2.0);
  vec3 wax = normalize(normal + vec3(bevel, 0.0) * 0.9);
  float lit = max(dot(wax, light), 0.0);
  float waxShine = pow(max(dot(wax, normalize(light + view)), 0.0), 40.0);
  vec3 enamel = vec3(0.5, 0.012, 0.02) * (0.3 + 1.1 * lit * near + uHover * 0.25) * (0.8 + pattern * 0.25);
  enamel += vec3(1.0, 0.42, 0.3) * waxShine * (0.15 + near) * 0.6;
  color = mix(color, enamel, blood);
  vec3 metal = vec3(0.72, 0.6, 0.45) * (0.5 + diffuse * near * 0.6) + vec3(1.0, 0.72, 0.42) * shine * near * 1.3;
  color = mix(color, metal, foil);
  color += vec3(0.5, 0.2, 0.12) * gloss * near * 0.16;

  // Edge of the card catches a little light
  color += vec3(0.25, 0.12, 0.08) * line(outline + 0.003, 0.002) * (0.25 + near);

  if (uBurn > 0.0) {
    color *= smoothstep(0.0, 0.13, left);
    float rim = exp(-left * 55.0);
    color += mix(vec3(0.9, 0.1, 0.02), vec3(1.0, 0.75, 0.35), rim) * rim * 1.4;
  }
  fragColor = vec4(color * alpha, alpha);
}
