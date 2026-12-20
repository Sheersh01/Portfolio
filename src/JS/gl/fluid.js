import { RedFormat, Vector2 } from "three";
import advect from "../../shaders/fluidAdvect.frag";
import curl from "../../shaders/fluidCurl.frag";
import vorticity from "../../shaders/fluidVorticity.frag";
import divergence from "../../shaders/fluidDivergence.frag";
import pressure from "../../shaders/fluidPressure.frag";
import project from "../../shaders/fluidProject.frag";
import { isMobile } from "./device.js";
import { createPass, createSwap, createTarget, renderPass } from "./pass.js";

const GRID = isMobile ? 96 : 128; // velocity cells along the short side
const DYE_GRID = isMobile ? 224 : 320;
const DYE_RADIUS = 0.036; // viewport heights
const PRESSURE_STEPS = isMobile ? 8 : 14;
const PUSH = 0.5; // how much of the cursor's speed the fluid picks up
const SWIRL = 2;
const VELOCITY_FADE = 3.5; // per second
const DYE_FADE = 1.8;
const HEAT_FADE = 3.2;
const SLEEP_AFTER = 4; // seconds without input until everything has faded out

/**
 * Cursor driven fluid (incompressible Navier-Stokes on a small grid).
 * `velocity` and `dye` are shared uniforms that the background, the orb and
 * the text all read from.
 */
export function createFluid(renderer) {
  const velocity = createSwap(1, 1);
  const pressures = createSwap(1, 1, RedFormat);
  const dye = createSwap(1, 1);
  const curlTarget = createTarget(1, 1, RedFormat);
  const divergenceTarget = createTarget(1, 1, RedFormat);

  const uniforms = {
    velocity: { value: velocity.read.texture },
    dye: { value: dye.read.texture },
    dyeTexel: { value: new Vector2() },
  };
  const uTexel = { value: new Vector2() };
  const uAspect = { value: 1 };
  const uDt = { value: 0 };
  const uFrom = { value: new Vector2() };
  const uTo = { value: new Vector2() };
  const uVelocity = uniforms.velocity;
  const uPressure = { value: null };
  const stroke = { uVelocity, uAspect, uDt, uFrom, uTo };

  const moveVelocity = createPass(advect, {
    ...stroke,
    uSource: uVelocity,
    uDecay: { value: new Vector2() },
    uValue: { value: new Vector2() },
    uRadius: { value: 0.075 },
    uAdditive: { value: false },
  });
  const moveDye = createPass(advect, {
    ...stroke,
    uSource: uniforms.dye,
    uDecay: { value: new Vector2() },
    uValue: { value: new Vector2() },
    uRadius: { value: DYE_RADIUS },
    uAdditive: { value: true },
  });
  const findCurl = createPass(curl, { uVelocity, uTexel });
  const addSwirl = createPass(vorticity, {
    uVelocity,
    uTexel,
    uDt,
    uCurl: { value: curlTarget.texture },
    uStrength: { value: SWIRL },
  });
  const findDivergence = createPass(divergence, { uVelocity, uTexel });
  const relaxPressure = createPass(pressure, {
    uPressure,
    uTexel,
    uDivergence: { value: divergenceTarget.texture },
  });
  const removeDivergence = createPass(project, { uVelocity, uPressure, uTexel });

  const pointer = { x: 0, y: 0, known: false };
  const previous = { x: 0, y: 0 };
  let idle = Infinity;

  const swapped = (swap, uniform, material) => {
    renderPass(renderer, material, swap.write);
    swap.flip();
    uniform.value = swap.read.texture;
  };

  function clear() {
    for (const swap of [velocity, pressures, dye]) {
      for (const target of [swap.read, swap.write]) {
        renderer.setRenderTarget(target);
        renderer.clear();
      }
    }
    renderer.setRenderTarget(null);
  }

  return {
    uniforms,

    /** x and y in 0..1 from the bottom left of the viewport. */
    move(x, y) {
      pointer.x = x;
      pointer.y = y;
      if (!pointer.known) {
        previous.x = x;
        previous.y = y;
        pointer.known = true;
      }
    },

    /** Forget the pointer, so that coming back elsewhere draws no streak. */
    release() {
      pointer.known = false;
    },

    resize(width, height) {
      const aspect = width / height;
      const fit = (short) =>
        aspect > 1 ? [Math.round(short * aspect), short] : [short, Math.round(short / aspect)];
      const grid = fit(GRID);
      const dyeGrid = fit(DYE_GRID);
      for (const target of [velocity, pressures, curlTarget, divergenceTarget]) target.setSize(...grid);
      dye.setSize(...dyeGrid);
      uTexel.value.set(1 / grid[0], 1 / grid[1]);
      uniforms.dyeTexel.value.set(1 / dyeGrid[0], 1 / dyeGrid[1]);
      uAspect.value = aspect;
      clear();
      idle = Infinity;
    },

    step(dt) {
      const aspect = uAspect.value;
      const dx = pointer.known ? (pointer.x - previous.x) * aspect : 0;
      const dy = pointer.known ? pointer.y - previous.y : 0;
      const distance = Math.hypot(dx, dy);

      idle = distance > 1e-4 ? 0 : idle + dt;
      if (idle === Infinity) return;
      if (idle > SLEEP_AFTER) {
        clear();
        idle = Infinity;
        return;
      }

      uDt.value = dt;
      uFrom.value.set(previous.x, previous.y);
      uTo.value.set(pointer.x, pointer.y);
      previous.x = pointer.x;
      previous.y = pointer.y;

      const speed = distance / dt;
      const limit = Math.min(1, 4 / Math.max(speed, 1e-4)) / dt;
      moveVelocity.uniforms.uValue.value.set(dx * limit, dy * limit).multiplyScalar(PUSH);
      moveVelocity.uniforms.uDecay.value.setScalar(Math.exp(-VELOCITY_FADE * dt));
      swapped(velocity, uVelocity, moveVelocity);

      renderPass(renderer, findCurl, curlTarget);
      swapped(velocity, uVelocity, addSwirl);

      renderPass(renderer, findDivergence, divergenceTarget);
      uPressure.value = pressures.read.texture;
      for (let i = 0; i < PRESSURE_STEPS; i++) swapped(pressures, uPressure, relaxPressure);
      swapped(velocity, uVelocity, removeDivergence);

      // Ink per distance, not per frame: the stroke looks the same at any
      // refresh rate, and for touch events that arrive slower than frames
      const amount = Math.min(0.7, (distance / DYE_RADIUS) * 0.34);
      moveDye.uniforms.uValue.value.set(amount, amount * 0.8);
      moveDye.uniforms.uDecay.value.set(Math.exp(-DYE_FADE * dt), Math.exp(-HEAT_FADE * dt));
      swapped(dye, uniforms.dye, moveDye);
    },
  };
}
