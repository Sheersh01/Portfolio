precision highp float;

uniform mat4 modelMatrix;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform float uBend;

in vec3 position; // card units, the card is 1 tall
in vec2 uv;

out vec2 vUv;
out vec2 vLocal;
out vec3 vWorld;
out vec3 vNormal;

void main() {
  vUv = uv;
  vLocal = position.xy;

  // Flying cards curl around their long side
  vec3 at = position;
  float y = position.y + 0.5;
  at.z += uBend * (y * y - 0.33);
  vec3 normal = normalize(vec3(0.0, -2.0 * uBend * y, 1.0));

  vec4 world = modelMatrix * vec4(at, 1.0);
  vWorld = world.xyz;
  vNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * world;
}
