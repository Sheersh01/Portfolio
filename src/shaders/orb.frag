precision highp float;

uniform float uTime;
uniform float uColorChange;
uniform float uOpacity;
uniform bool uIsMobile;

in float vElevation;
in vec3 vPosition;
in float vDistance;
in float vHeat;
out vec4 fragColor;

// The sphere used to draw every point once per triangle touching it. Those
// duplicates are gone, this keeps the brightness they added up to.
const float SHARED_TRIANGLES = 6.0;

void main() {
  float dist = length(gl_PointCoord - 0.5);
  if (dist > 0.5) discard;

  vec3 c1 = uIsMobile ? vec3(0.1, 0.05, 0.05) : vec3(0.0);
  vec3 c2 = uIsMobile ? vec3(0.6, 0.05, 0.05) : vec3(0.2, 0.0, 0.0);
  vec3 c3 = uIsMobile ? vec3(0.8, 0.6, 0.6) : vec3(0.8, 0.0, 0.0);
  vec3 c4 = vec3(1.0);

  float v = smoothstep(0.2, 0.8, (vElevation + 0.5) * 0.5);
  vec3 color = mix(mix(c1, c3, v), mix(c2, c4, v), uColorChange);

  color.r += (1.0 - dist * (uIsMobile ? 1.5 : 2.0)) * (uIsMobile ? 0.2 : 0.3);

  float pulse = sin(uTime * 3.0 + vPosition.x * 2.0) * 0.2 + (uIsMobile ? 0.9 : 0.8);
  float flicker = sin(uTime * 15.0 + vPosition.y * 3.0) * 0.1 + (uIsMobile ? 0.95 : 0.9);
  color *= pulse * flicker;
  color += vec3(0.16, 0.07, 0.05) * vHeat;

  float alpha = 1.0 - smoothstep(0.0, 0.5, dist);
  alpha *= 1.0 - vDistance * 0.1;
  alpha *= uOpacity;

  fragColor = vec4(max(color, 0.0) * alpha * SHARED_TRIANGLES, 1.0);
}
