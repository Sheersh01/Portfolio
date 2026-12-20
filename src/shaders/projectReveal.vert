// A quad at the place of a project image, in css pixels from the top left
precision highp float;

uniform vec4 uRect; // left, top, width, height
uniform vec2 uResolution;

in vec2 position; // 0 to 1, y down
out vec2 vAt;

void main() {
  vAt = position;
  vec2 px = uRect.xy + position * uRect.zw;
  gl_Position = vec4(px / uResolution * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
}
