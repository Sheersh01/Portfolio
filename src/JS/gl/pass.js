import {
  BufferAttribute,
  BufferGeometry,
  Camera,
  GLSL3,
  HalfFloatType,
  LinearFilter,
  Mesh,
  RawShaderMaterial,
  RGFormat,
  WebGLRenderTarget,
} from "three";
import fullscreen from "../../shaders/fullscreen.vert";

// One triangle that covers the screen, shared by every full screen pass
const geometry = new BufferGeometry();
geometry.setAttribute("position", new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
const camera = new Camera();
const mesh = new Mesh(geometry);
mesh.frustumCulled = false;
mesh.matrixAutoUpdate = false;

export function createPass(fragmentShader, uniforms) {
  return new RawShaderMaterial({
    glslVersion: GLSL3,
    vertexShader: fullscreen,
    fragmentShader,
    uniforms,
    depthTest: false,
    depthWrite: false,
  });
}

export function renderPass(renderer, material, target = null) {
  mesh.material = material;
  renderer.setRenderTarget(target);
  renderer.render(mesh, camera);
}

export function createTarget(width, height, format = RGFormat) {
  return new WebGLRenderTarget(width, height, {
    format,
    type: HalfFloatType,
    minFilter: LinearFilter,
    magFilter: LinearFilter,
    depthBuffer: false,
    stencilBuffer: false,
    generateMipmaps: false,
  });
}

/** Two targets to read from and write to in turn. */
export function createSwap(width, height, format) {
  const swap = {
    read: createTarget(width, height, format),
    write: createTarget(width, height, format),
    flip() {
      [swap.read, swap.write] = [swap.write, swap.read];
    },
    setSize(w, h) {
      swap.read.setSize(w, h);
      swap.write.setSize(w, h);
    },
  };
  return swap;
}
