precision highp float;

uniform float uStrength;

in vec2 vLocal;
out vec4 fragColor;

void main() {
  vec2 q = abs(vLocal) - vec2(0.32, 0.5) + 0.1;
  float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.1;
  fragColor = vec4(0.0, 0.0, 0.0, smoothstep(0.09, -0.1, d) * uStrength);
}
