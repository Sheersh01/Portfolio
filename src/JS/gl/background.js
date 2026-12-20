import { LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, TextureLoader, Vector2 } from "three";
import damaskUrl from "../../images/damask.webp";
import silkShader from "../../shaders/silk.frag";
import backgroundShader from "../../shaders/background.frag";
import { createPass, createTarget, renderPass } from "./pass.js";

const CANDLE_LAG = 5; // higher follows the cursor more closely
const SILK_HEIGHT = 270; // the cloth is smooth, so a small render is enough

export function createBackground(renderer, shared, fluid) {
  const damask = new TextureLoader().load(damaskUrl);
  damask.wrapS = damask.wrapT = RepeatWrapping;
  damask.minFilter = LinearMipmapLinearFilter;
  damask.magFilter = LinearFilter;
  damask.flipY = false;

  const silk = createTarget(1, 1);
  const silkPass = createPass(silkShader, {
    uTime: shared.time,
    uAspect: shared.aspect,
    uScroll: { value: 0 },
  });
  const uniforms = {
    uSilk: { value: silk.texture },
    uDamask: { value: damask },
    uVelocity: fluid.uniforms.velocity,
    uDye: fluid.uniforms.dye,
    uDyeTexel: fluid.uniforms.dyeTexel,
    uSilkTexel: { value: new Vector2() },
    uResolution: shared.resolution,
    uProjects: { value: new Vector2() },
    uDamaskShift: { value: 0 },
    uCandle: { value: new Vector2() },
    uReveal: { value: 0 },
    uTime: shared.time,
  };
  const composite = createPass(backgroundShader, uniforms);

  const section = document.querySelector(".projects");
  const projects = { top: 0, height: 0 };
  const candle = { x: 0.5, y: 0.5 };
  let lastScroll = NaN;
  let odd = false;

  return {
    reveal: uniforms.uReveal,

    resize(width, height) {
      const w = Math.round((SILK_HEIGHT * width) / height);
      silk.setSize(w, SILK_HEIGHT);
      uniforms.uSilkTexel.value.set(1 / w, 1 / SILK_HEIGHT);
      lastScroll = NaN;
    },

    /** Page positions are cached here, so no frame has to ask the DOM. */
    measure(scrollY) {
      if (!section) return;
      const rect = section.getBoundingClientRect();
      projects.top = rect.top + scrollY;
      projects.height = rect.height;
    },

    /** Is this spot, `y` css px below the viewport top, on the wallpaper? */
    isWallpaper(y, scrollY) {
      const top = projects.top - scrollY;
      return y >= top && y < top + projects.height;
    },

    render(scrollY, height, dt, pointer) {
      const top = projects.top - scrollY;
      const bottom = top + projects.height;

      const follow = 1 - Math.exp(-CANDLE_LAG * dt);
      candle.x += (pointer.x - candle.x) * follow;
      candle.y += (pointer.y - candle.y) * follow;
      const { x: width } = uniforms.uResolution.value;
      uniforms.uCandle.value.set(candle.x * width, (1 - candle.y) * height);

      // The cloth moves slowly: every other frame will do unless we scroll
      odd = !odd;
      if (scrollY !== lastScroll || odd) {
        silkPass.uniforms.uScroll.value = scrollY / height;
        renderPass(renderer, silkPass, silk);
        lastScroll = scrollY;
      }

      uniforms.uProjects.value.set(top, bottom);
      // Wallpaper scrolls at 70% of the section's speed
      const progress = (height - top) / (height + projects.height);
      uniforms.uDamaskShift.value = top - progress * projects.height * 0.3;
      renderPass(renderer, composite);
    },
  };
}
