// Height of slowly moving folded silk. Rendered small, lit in background.frag.
precision highp float;

uniform float uTime;
uniform float uAspect;
uniform float uScroll;

in vec2 vUv;
out vec4 fragColor;

vec3 permute(vec3 x) {
  return mod((x * 34.0 + 1.0) * x, 289.0);
}

float snoise(vec2 v) {
  const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
  vec2 i = floor(v + dot(v, C.yy));
  vec2 x0 = v - i + dot(i, C.xx);
  vec2 i1 = x0.x > x0.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz;
  x12.xy -= i1;
  i = mod(i, 289.0);
  vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
  vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
  m = m * m;
  m = m * m;
  vec3 x = 2.0 * fract(p * C.www) - 1.0;
  vec3 h = abs(x) - 0.5;
  vec3 a0 = x - floor(x + 0.5);
  m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
  vec3 g;
  g.x = a0.x * x0.x + h.x * x0.y;
  g.yz = a0.yz * x12.xz + h.yz * x12.yw;
  return 130.0 * dot(m, g);
}

void main() {
  vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0);
  p.y -= uScroll * 0.22;
  float t = uTime * 0.035;

  vec2 q = vec2(snoise(p * 0.45 + vec2(t, 0.0)), snoise(p * 0.45 + vec2(5.2, -t)));
  vec2 r = vec2(snoise(p * 0.7 + q * 0.55 + vec2(1.7, t * 1.3)), snoise(p * 0.7 + q * 0.55 + vec2(8.3, -t)));

  // Broad folds hang diagonally, finer pleats ride on top of them
  float axis = p.x * 1.15 - p.y * 0.55 + q.x * 0.75 + r.x * 0.4;
  float folds = sin(axis * 4.2 + r.y * 1.1);
  float pleats = sin(axis * 10.0 + q.y * 3.0 + r.x * 2.0) + 0.45 * sin(axis * 19.0 - q.x * 4.0 + r.y * 3.0);
  float height = folds * 0.5 + 0.5 + pleats * 0.085 * (0.45 + 0.55 * smoothstep(-0.6, 0.8, r.y));

  // Where the light falls across the cloth
  float light = smoothstep(-0.7, 0.9, q.y + r.x * 0.45);
  fragColor = vec4(height, light, 0.0, 1.0);
}
