import {
  AddEquation,
  BufferAttribute,
  BufferGeometry,
  CustomBlending,
  GLSL3,
  OneFactor,
  PerspectiveCamera,
  Points,
  RawShaderMaterial,
} from "three";
import gsap from "gsap";
import vertexShader from "../../shaders/orb.vert";
import fragmentShader from "../../shaders/orb.frag";
import { isMobile } from "./device.js";

const DETAIL = isMobile ? 62 : 80; // a small screen packs the points closer anyway
const RADIUS = isMobile ? 1.5 : 2;
const SPEED = isMobile ? 0.8 : 1;
const SWAY = isMobile ? 0.5 : 1;

/**
 * The points of a subdivided icosahedron, each once. Corners and edges are
 * shared by several faces, so only the first face to get there adds them.
 */
function createSphere(detail) {
  const t = (1 + Math.sqrt(5)) / 2;
  const corners = [
    [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t],
    [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1],
  ];
  const faces = [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
  ];
  const steps = detail + 1;
  const points = new Float32Array((10 * steps * steps + 2) * 3);
  let at = 0;
  const add = (a, b, c, i, j) => {
    const k = steps - i - j;
    const x = a[0] * k + b[0] * i + c[0] * j;
    const y = a[1] * k + b[1] * i + c[1] * j;
    const z = a[2] * k + b[2] * i + c[2] * j;
    const length = Math.hypot(x, y, z);
    points[at++] = x / length;
    points[at++] = y / length;
    points[at++] = z / length;
  };

  for (const corner of corners) add(corner, corner, corner, 0, 0);
  const edges = new Set();
  for (const [p, q, r] of faces) {
    for (const [from, to] of [[p, q], [q, r], [r, p]]) {
      const key = Math.min(from, to) * 12 + Math.max(from, to);
      if (edges.has(key)) continue;
      edges.add(key);
      for (let i = 1; i < steps; i++) add(corners[from], corners[to], corners[to], i, 0);
    }
    for (let i = 1; i < steps; i++) {
      for (let j = 1; i + j < steps; j++) add(corners[p], corners[q], corners[r], i, j);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(points, 3));
  return geometry;
}

export function createOrb(shared, fluid) {
  const camera = new PerspectiveCamera(75, 1, 0.1, 100);
  const uniforms = {
    uTime: { value: 0 },
    uColorChange: { value: 0 },
    uNoiseIntensity: { value: isMobile ? 0.8 : 1 },
    uPointSize: { value: 2 },
    uOpacity: { value: 0 },
    uScale: { value: 0 },
    uRadius: { value: RADIUS },
    uScroll: { value: 0 },
    uAspect: shared.aspect,
    uIsMobile: { value: isMobile },
    uVelocity: fluid.uniforms.velocity,
    uDye: fluid.uniforms.dye,
  };
  const points = new Points(
    createSphere(DETAIL),
    new RawShaderMaterial({
      glslVersion: GLSL3,
      vertexShader,
      fragmentShader,
      uniforms,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: CustomBlending,
      blendEquation: AddEquation,
      blendSrc: OneFactor,
      blendDst: OneFactor,
    })
  );
  points.frustumCulled = false;
  points.visible = false;

  const look = { x: 0, y: 0 };

  // Now and then the palette drifts
  const drift = () => {
    if (points.visible && Math.random() > 0.7) {
      gsap.to(uniforms.uColorChange, { value: Math.random(), duration: 3, ease: "none" });
    }
    gsap.delayedCall(isMobile ? 5 : 3, drift);
  };
  drift();

  return {
    camera,
    points,
    opacity: uniforms.uOpacity,
    scale: uniforms.uScale,

    resize(width, height, pixelRatio) {
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      uniforms.uPointSize.value = (isMobile ? 1.5 : 2) * Math.sqrt(Math.max(1, pixelRatio));
    },

    update(elapsed, dt, scroll, pointer) {
      points.visible = scroll < 1 && uniforms.uOpacity.value > 0;
      if (!points.visible) return;

      const time = elapsed * SPEED;
      const ease = 1 - Math.exp(-5 * dt);
      look.x += (pointer.x * 2 - 1 - look.x) * ease;
      look.y += (pointer.y * 2 - 1 - look.y) * ease;

      uniforms.uTime.value = time;
      uniforms.uScroll.value = scroll;
      points.scale.setScalar(uniforms.uScale.value);
      points.rotation.set(
        Math.sin(time * 0.2) * 0.2 * (isMobile ? 0.7 : 1) + look.y * (isMobile ? 0.15 : 0.2),
        time * 0.15 * (isMobile ? 0.7 : 1) + look.x * (isMobile ? 0.2 : 0.3),
        Math.cos(time * 0.1) * 0.1 * (isMobile ? 0.7 : 1)
      );
      camera.position.set(Math.sin(time * 0.3) * 0.8 * SWAY, Math.cos(time * 0.2) * 0.6 * SWAY, 5);
      camera.lookAt(0, 0, 0);
    },
  };
}
