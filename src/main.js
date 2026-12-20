import { Scene, Vector2, WebGLRenderer } from "three";
import gsap from "gsap";
import { lenis } from "./JS/scroll.js";
import { createBackground } from "./JS/gl/background.js";
import { createFluid } from "./JS/gl/fluid.js";
import { createOrb } from "./JS/gl/orb.js";
import { createProjects } from "./JS/gl/projects.js";
import { createText, loadAtlas } from "./JS/gl/text.js";
import { isMobile, isTouch, maxPixelRatio, reducedMotion } from "./JS/gl/device.js";

const PRELOADER_SECONDS = 6.2;

const page = document.documentElement;

/** Uncovers the page and starts the hero animation. */
function reveal(gl) {
  page.classList.remove("is-loading");
  lenis.start();
  window.dispatchEvent(new CustomEvent("preloaderComplete"));

  const tl = gsap.timeline({ delay: 0.2 });
  if (gl) {
    tl.to(gl.background.reveal, { value: 1, duration: 2.5, ease: "power2.inOut", onComplete: gl.onHeroReady }, 0)
      .to(gl.orb.opacity, { value: 1, duration: isMobile ? 1.5 : 2, ease: "power2.out" }, 0.3)
      .to(gl.orb.scale, { value: 1, duration: isMobile ? 3 : 4, ease: "power2.out" }, 0.3);
  }
  tl.to("#hero h1", { opacity: 1, duration: isMobile ? 1.5 : 2, stagger: 0.3, ease: "power3.out" }, 1.4)
    .to("body > nav", { opacity: 1, duration: isMobile ? 1.5 : 2, ease: "power3.out" }, 1.4);
}

async function start() {
  const canvas = document.getElementById("gl");
  const renderer = new WebGLRenderer({
    canvas,
    alpha: false,
    antialias: false, // nothing here has polygon edges to smooth
    depth: false,
    stencil: false,
    powerPreference: "high-performance",
  });
  renderer.autoClear = false;
  renderer.sortObjects = false; // drawn in the order they are added
  renderer.setClearColor(0x000000, 0);

  const shared = {
    time: { value: 0 },
    aspect: { value: 1 },
    resolution: { value: new Vector2() },
    scrollY: { value: 0 },
  };
  const fluid = createFluid(renderer);
  const background = createBackground(renderer, shared, fluid);
  const orb = createOrb(shared, fluid);
  const text = createText(await loadAtlas(), shared, fluid);
  const foreground = new Scene();
  // Without motion the images are simply there
  const projects = reducedMotion ? null : createProjects(renderer, shared);
  if (projects) foreground.add(projects.group);
  foreground.add(orb.points, text.group);

  /* ------------------------------- sizing ------------------------------- */

  const size = { width: 0, height: 0 };
  let pixelRatio = maxPixelRatio;

  const applySize = () => {
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(size.width, size.height, false);
    orb.resize(size.width, size.height, pixelRatio);
    text.resize(size.width, size.height, pixelRatio);
  };

  const measure = () => {
    const { scrollY } = window;
    background.measure(scrollY);
    text.measure(scrollY, pixelRatio);
  };

  const resize = () => {
    // The canvas is 100lvh tall, so a mobile URL bar sliding in changes nothing
    const { clientWidth: width, clientHeight: height } = canvas;
    if (width !== size.width || height !== size.height) {
      size.width = width;
      size.height = height;
      shared.resolution.value.set(width, height);
      shared.aspect.value = width / height;
      fluid.resize(width, height);
      background.resize(width, height);
      applySize();
    }
    measure();
  };

  let resizeTimer;
  const queueResize = () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(resize, 100);
  };
  window.addEventListener("resize", queueResize, { passive: true });
  new ResizeObserver(queueResize).observe(document.getElementById("main-content"));
  document.fonts.ready.then(queueResize);
  resize();

  /* ------------------------------- pointer ------------------------------ */

  const pointer = { x: 0.5, y: 0.5 };
  // The cursor leaves no trail until the hero has faded in
  let fluidEnabled = false;
  const onHeroReady = () => (fluidEnabled = !reducedMotion);
  const track = (clientX, clientY) => {
    pointer.x = clientX / size.width;
    pointer.y = 1 - clientY / size.height;
    // Fluid belongs to the silk. On the wallpaper the cursor is a candle.
    if (!fluidEnabled || background.isWallpaper(clientY, window.scrollY)) fluid.release();
    else fluid.move(pointer.x, pointer.y);
  };
  const passive = { passive: true };
  window.addEventListener("pointermove", (e) => e.pointerType !== "touch" && track(e.clientX, e.clientY), passive);
  window.addEventListener("touchstart", () => fluid.release(), passive);
  window.addEventListener("touchmove", (e) => track(e.touches[0].clientX, e.touches[0].clientY), passive);
  page.addEventListener("mouseleave", () => fluid.release(), passive);

  /* -------------------------------- frame ------------------------------- */

  // The open menu covers everything, so nothing needs drawing behind it
  let covered = false;
  window.addEventListener("menu:opened", () => (covered = true));
  window.addEventListener("menu:closing", () => (covered = false));

  // Trade resolution for speed when a device can't keep up
  const menu = document.getElementById("menu");
  let slowFrames = 0;
  let frames = 0;
  const watchSpeed = (dt) => {
    if (dt > 0.25) return; // tab switch or a debugger pause
    if (menu.classList.contains("is-open")) return; // the fire looks after itself
    frames++;
    if (dt > 1 / 42) slowFrames++;
    if (frames < 90) return;
    if (slowFrames > 45 && pixelRatio > 1) {
      pixelRatio = Math.max(1, pixelRatio - 0.5);
      applySize();
    }
    frames = slowFrames = 0;
  };

  let elapsed = 0;
  let fluidTime = 0;
  let loading = true;
  let last = 0;

  gsap.ticker.add((now) => {
    const delta = last ? now - last : 1 / 60;
    last = now;
    if (covered) return;
    watchSpeed(delta);

    const dt = Math.min(delta, 1 / 30);
    const { scrollY } = window;
    const scroll = scrollY / size.height;
    elapsed += dt;
    shared.time.value = reducedMotion ? 0 : elapsed;
    shared.scrollY.value = loading ? 0 : scrollY;

    if (loading) {
      text.updatePreloader(elapsed);
      if (elapsed > PRELOADER_SECONDS) {
        loading = false;
        text.removePreloader();
        reveal({ background, orb, onHeroReady });
      }
    } else {
      text.update(dt, scrollY, size.height);
      projects?.update(dt, size.height);
      orb.update(elapsed, dt, scroll, pointer);
    }

    // Half rate on phones: it runs while a finger scrolls, when every ms counts
    fluidTime += dt;
    if (!isTouch || fluidTime > 1 / 45) {
      fluid.step(fluidTime);
      fluidTime = 0;
    }
    background.render(scrollY, size.height, dt, pointer);
    renderer.render(foreground, orb.camera);
  });
}

// On touch screens the copy is DOM text, which fades in as it comes into view
if (isTouch) {
  page.classList.add("dom-text");
  const seen = new IntersectionObserver(
    (entries) => {
      for (const { isIntersecting, target } of entries) {
        if (!isIntersecting) continue;
        target.classList.add("is-seen");
        seen.unobserve(target);
      }
    },
    { rootMargin: "0px 0px -12% 0px" }
  );
  document.querySelectorAll(".text-canvas").forEach((element) => seen.observe(element));
}

lenis.stop();
start().catch((error) => {
  // No WebGL 2: show the plain DOM text instead
  console.warn("WebGL is unavailable, falling back to plain text.", error);
  page.classList.add("no-webgl");
  reveal(null);
});
