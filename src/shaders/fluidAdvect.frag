// Moves a field along the velocity and stamps the pointer stroke into it.
// Velocity is stored in viewport heights per second.
precision highp float;

uniform sampler2D uVelocity;
uniform sampler2D uSource;
uniform vec2 uDecay;
uniform vec2 uFrom;
uniform vec2 uTo;
uniform vec2 uValue;
uniform float uRadius;
uniform float uAspect;
uniform float uDt;
uniform bool uAdditive;

in vec2 vUv;
out vec4 fragColor;

void main() {
  vec2 velocity = texture(uVelocity, vUv).xy;
  vec2 field = texture(uSource, vUv - velocity * uDt / vec2(uAspect, 1.0)).xy * uDecay;

  // Distance to the segment the pointer travelled, so fast strokes stay solid
  vec2 scale = vec2(uAspect, 1.0);
  vec2 p = (vUv - uFrom) * scale;
  vec2 s = (uTo - uFrom) * scale;
  float along = clamp(dot(p, s) / max(dot(s, s), 1e-6), 0.0, 1.0);
  vec2 offset = p - s * along;
  float stamp = exp(-dot(offset, offset) / (uRadius * uRadius));

  field = uAdditive
    ? min(field + uValue * stamp, vec2(1.0))
    : mix(field, uValue, stamp * step(1e-5, dot(uValue, uValue)));

  fragColor = vec4(field, 0.0, 1.0);
}
