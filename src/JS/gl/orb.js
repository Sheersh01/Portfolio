import {
  AddEquation,
  BufferAttribute,
  BufferGeometry,
  CustomBlending,
  GLSL3,
  IcosahedronGeometry,
  OneFactor,
  PerspectiveCamera,
  Points,
  RawShaderMaterial,
} from "three";
import gsap from "gsap";
import vertexShader from "../../shaders/orb.vert";
import fragmentShader from "../../shaders/orb.frag";
import { isMobile } from "./device.js";

const DETAIL = isMobile ? 70 : 80;
const RADIUS = isMobile ? 1.5 : 2;
const SPEED = isMobile ? 0.8 : 1;
const SWAY = isMobile ? 0.5 : 1;

/** Sphere points without the copies that IcosahedronGeometry keeps per triangle. */
function createSphere(detail) {
  const source = new IcosahedronGeometry(1, detail);
  const { array } = source.attributes.position;
  const seen = new Set();
  const points = [];
  for (let i = 0; i < array.length; i += 3) {
    const x = Math.round((array[i] + 1) * 1e4);
    const y = Math.round((array[i + 1] + 1) * 1e4);
    const z = Math.round((array[i + 2] + 1) * 1e4);
    const key = (x * 262144 + y) * 262144 + z;
    if (seen.has(key)) continue;
    seen.add(key);
    points.push(array[i], array[i + 1], array[i + 2]);
  }
  source.dispose();
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(points), 3));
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
