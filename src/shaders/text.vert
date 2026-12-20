// Lays glyph quads out in page pixels, exactly where the DOM text sits.
precision highp float;

uniform vec2 uResolution;
uniform float uScrollY;
uniform float uFontSize;
uniform sampler2D uVelocity;
uniform float uDrift;

in vec2 position;
in vec2 uv;
in vec2 center;
in float tone;

out vec2 vUv;
out vec2 vEm;
out float vTone;

void main() {
  // Each letter drifts as one rigid piece, so its edges stay crisp
  vec2 middle = vec2(center.x, center.y - uScrollY) / uResolution;
  vec2 flow = texture(uVelocity, vec2(middle.x, 1.0 - middle.y)).xy;
  flow *= uDrift * 0.009 / (1.0 + length(flow) * 0.5);

  vec2 px = vec2(position.x, position.y - uScrollY) + vec2(flow.x, -flow.y) * uResolution.y;
  gl_Position = vec4(px / uResolution * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
  vUv = uv;
  vEm = position / uFontSize;
  vTone = tone;
}
