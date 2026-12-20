precision highp float;

in float vHeat;
out vec4 fragColor;

void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float core = smoothstep(0.45, 0.1, d);
  float halo = exp(-d * d * 5.0) * smoothstep(1.0, 0.7, d) * 0.4;
  vec3 color = mix(vec3(0.9, 0.1, 0.02), vec3(1.0, 0.7, 0.3), core * min(vHeat, 1.0));
  fragColor = vec4(color * (core + halo) * vHeat, 0.0);
}
