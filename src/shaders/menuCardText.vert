precision highp float;

uniform mat4 modelMatrix;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform float uBend;
uniform float uSide; // 1 front, -1 back

in vec2 position;
in vec2 uv;

out vec2 vUv;
out vec2 vLocal;

void main() {
  vUv = uv;
  // Text on the back is laid out to be read from behind
  vLocal = vec2(position.x * uSide, position.y);
  float y = position.y + 0.5;
  vec3 at = vec3(vLocal, uBend * (y * y - 0.33));
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(at, 1.0);
}
