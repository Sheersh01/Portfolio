import {
  BufferAttribute,
  BufferGeometry,
  CustomBlending,
  DoubleSide,
  FrontSide,
  GLSL3,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PerspectiveCamera,
  PlaneGeometry,
  Points,
  RawShaderMaterial,
  RepeatWrapping,
  Scene,
  Sphere,
  TextureLoader,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import gsap from "gsap";
import font from "../../msdf/font.json";
import damaskUrl from "../../images/damask.webp";
import fullscreen from "../../shaders/fullscreen.vert";
import fireShader from "../../shaders/menuFire.frag";
import embersVertex from "../../shaders/menuEmbers.vert";
import embersFragment from "../../shaders/menuEmbers.frag";
import cardVertex from "../../shaders/menuCard.vert";
import cardFragment from "../../shaders/menuCard.frag";
import textVertex from "../../shaders/menuCardText.vert";
import textFragment from "../../shaders/menuCardText.frag";
import shadowFragment from "../../shaders/menuShadow.frag";
import { isMobile } from "./device.js";
import { buildGeometry, loadAtlas } from "./text.js";

const SUITS = { spade: 0, heart: 1, diamond: 2, club: 3 };
const CARD_RATIO = 0.64;
const FIRE_EMBERS = isMobile ? 220 : 620;
const LOOSE_EMBERS = isMobile ? 24 : 60;
const MAX_PIXEL_RATIO = 1.5; // fire and candlelight are soft, more is wasted
const BURNT = 1.32; // uBurn at which even the last flames are out

const premultiplied = {
  glslVersion: GLSL3,
  transparent: true,
  depthTest: false,
  depthWrite: false,
  blending: CustomBlending,
  blendSrc: OneFactor,
  blendDst: OneMinusSrcAlphaFactor,
};

/** A line of text in card units: the card is 1 tall and centred on 0. */
function cardText(line, size, y, { mirror = false, x = 0, width = 0.54 } = {}) {
  const scale = 1000;
  const geometry = buildGeometry(font.fonts.gabriola, {
    lines: [line],
    x: 0,
    y: 0,
    width: width * scale,
    fontSize: size * scale,
    lineHeight: size * scale,
    align: "center",
  });
  const { array, count } = geometry.attributes.position;
  for (let i = 0; i < count; i++) {
    const px = array[i * 2] / scale - width / 2;
    array[i * 2] = (mirror ? -px : px) + x;
    array[i * 2 + 1] = y + size / 2 - array[i * 2 + 1] / scale;
  }
  // Mirroring turns the triangles around
  if (mirror) geometry.index.array.reverse();
  geometry.boundingSphere = new Sphere(); // three cannot work it out from 2D positions
  geometry.deleteAttribute("center");
  geometry.deleteAttribute("tone");
  return geometry;
}

export async function createMenuScene(overlay) {
  const canvas = overlay.querySelector(".menu-canvas");
  const renderer = new WebGLRenderer({
    canvas,
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: "high-performance",
  });
  renderer.setClearColor(0x000000, 0);
  const atlas = await loadAtlas();
  const damask = await new TextureLoader().loadAsync(damaskUrl);
  damask.wrapS = damask.wrapT = RepeatWrapping;
  damask.minFilter = LinearMipmapLinearFilter;
  damask.magFilter = LinearFilter;
  damask.flipY = false;

  const size = { width: 1, height: 1 };
  const scene = new Scene();
  const camera = new PerspectiveCamera(35, 1, 10, 20000);
  const shared = {
    time: { value: 0 },
    resolution: { value: new Vector2(1, 1) },
    origin: { value: new Vector2() },
    reach: { value: 1 },
    burn: { value: -0.1 },
    damask: { value: damask },
    candle: { value: new Vector3() },
  };

  /* -------------------------------- fire -------------------------------- */

  const screen = new BufferGeometry();
  screen.setAttribute("position", new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const fire = new Mesh(
    screen,
    new RawShaderMaterial({
      ...premultiplied,
      vertexShader: fullscreen,
      fragmentShader: fireShader,
      uniforms: {
        uDamask: shared.damask,
        uResolution: shared.resolution,
        uOrigin: shared.origin,
        uReach: shared.reach,
        uBurn: shared.burn,
        uTime: shared.time,
        uCandle: { value: new Vector2() },
        uLook: { value: new Vector2() },
      },
    })
  );

  const total = FIRE_EMBERS + LOOSE_EMBERS;
  const dust = new BufferGeometry();
  dust.setAttribute("seed", new BufferAttribute(Float32Array.from({ length: total * 4 }, Math.random), 4));
  dust.setAttribute(
    "loose",
    new BufferAttribute(Float32Array.from({ length: total }, (_, i) => (i < LOOSE_EMBERS ? 1 : 0)), 1)
  );
  dust.setDrawRange(0, total);
  const embers = new Points(
    dust,
    new RawShaderMaterial({
      ...premultiplied,
      vertexShader: embersVertex,
      fragmentShader: embersFragment,
      uniforms: {
        uResolution: shared.resolution,
        uOrigin: shared.origin,
        uReach: shared.reach,
        uBurn: shared.burn,
        uTime: shared.time,
        uPixelRatio: { value: 1 },
      },
    })
  );
  fire.renderOrder = 0;
  embers.renderOrder = 500;

  /* -------------------------------- cards ------------------------------- */

  const plane = new PlaneGeometry(CARD_RATIO, 1, 1, 20);
  const shadowPlane = new PlaneGeometry(CARD_RATIO + 0.2, 1.2);
  const atlasRange = new Vector2(font.range / font.width, font.range / font.height);

  const cards = [...overlay.querySelectorAll(".card")].map((link, index) => {
    const { name, joke, suit } = link.dataset;
    const burn = { value: 0 };
    const bend = { value: 0 };
    const seed = { value: index * 7.31 + 1 };
    const hover = { value: 0 };
    const jokeOpacity = { value: 0 };

    const body = new Mesh(
      plane,
      new RawShaderMaterial({
        ...premultiplied,
        side: DoubleSide,
        forceSinglePass: true,
        vertexShader: cardVertex,
        fragmentShader: cardFragment,
        uniforms: {
          uDamask: shared.damask,
          uCandle: shared.candle,
          uTime: shared.time,
          uHover: hover,
          uBand: jokeOpacity,
          uBurn: burn,
          uBend: bend,
          uSeed: seed,
          uSuit: { value: SUITS[suit] ?? 0 },
        },
      })
    );

    const write = (geometry, front, color, opacity = { value: 1 }) =>
      new Mesh(
        geometry,
        new RawShaderMaterial({
          ...premultiplied,
          side: FrontSide,
          vertexShader: textVertex,
          fragmentShader: textFragment,
          uniforms: {
            uAtlas: { value: atlas },
            uRange: { value: atlasRange },
            uColor: { value: new Vector3(...color) },
            uOpacity: opacity,
            uSide: { value: front ? 1 : -1 },
            uBurn: burn,
            uBend: bend,
            uSeed: seed,
          },
        })
      );
    const bone = [0.86, 0.79, 0.66];
    const group = new Group();
    group.add(
      body,
      write(cardText(name, 0.125, -0.335), true, bone),
      write(cardText("S", 0.22, 0.135, { x: -0.034 }), false, bone),
      write(cardText("S", 0.22, 0.135, { x: 0.034, mirror: true }), false, [0.75, 0.07, 0.07]),
      write(cardText(joke, 0.088, -0.215), false, bone, jokeOpacity)
    );

    const shadow = new Mesh(
      shadowPlane,
      new RawShaderMaterial({
        ...premultiplied,
        vertexShader: cardVertex,
        fragmentShader: shadowFragment,
        uniforms: { uBend: { value: 0 }, uStrength: { value: 0 } },
      })
    );
    scene.add(shadow, group);

    return {
      link, group, shadow, burn, bend, hover, jokeOpacity, index,
      home: new Vector3(), height: 1, tilt: 0,
      deal: 0, // 0 off screen, 1 on the table
      turn: 0, // 0 back, 1 front
      flip: 0, flipSpeed: 0, // hover, on a spring
      lean: new Vector2(),
      active: false,
    };
  });

  scene.add(fire, embers);
  scene.traverse((object) => (object.frustumCulled = false));

  /* -------------------------------- sizing ------------------------------- */

  const pageCanvas = document.getElementById("gl");
  let pixelRatio = 0;

  const setPixelRatio = (ratio) => {
    pixelRatio = ratio;
    renderer.setPixelRatio(ratio);
    renderer.setSize(size.width, size.height, false);
    embers.material.uniforms.uPixelRatio.value = ratio;
  };

  // Trade resolution for speed when a device can't keep up
  let frames = 0;
  let slowFrames = 0;
  const watchSpeed = (dt) => {
    frames++;
    if (dt > 1 / 42) slowFrames++;
    if (frames < 40) return;
    if (slowFrames > 20 && pixelRatio > 1) setPixelRatio(Math.max(1, pixelRatio - 0.5));
    frames = slowFrames = 0;
  };

  function resize(burger) {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height) return;
    if (width !== size.width || height !== size.height) {
      size.width = width;
      size.height = height;
      // The page may already have found out what this device can manage
      setPixelRatio(pixelRatio || Math.min(MAX_PIXEL_RATIO, pageCanvas.width / pageCanvas.clientWidth));
      shared.resolution.value.set(width, height);
      // At z = 0 one unit is one css pixel
      camera.aspect = width / height;
      camera.position.z = height / 2 / Math.tan((camera.fov * Math.PI) / 360);
      camera.updateProjectionMatrix();
    }
    if (burger) {
      const rect = burger.getBoundingClientRect();
      const x = (rect.left + rect.width / 2) / height;
      const y = 1 - (rect.top + rect.height / 2) / height;
      const aspect = width / height;
      shared.origin.value.set(x, y);
      shared.reach.value = Math.hypot(Math.max(x, aspect - x), Math.max(y, 1 - y));
    }
    for (const card of cards) {
      const rect = card.link.getBoundingClientRect();
      card.height = card.link.offsetHeight;
      card.home.set(rect.left + rect.width / 2 - width / 2, height / 2 - rect.top - rect.height / 2, 0);
      card.tilt = -(parseFloat(getComputedStyle(card.link).getPropertyValue("--tilt")) || 0) * (Math.PI / 180);
    }
  }

  /* -------------------------------- frame -------------------------------- */

  const pointer = { x: 0, y: 0 }; // css px from the centre, y up
  const candle = { x: 0, y: 0 };

  function placeCard(card, dt) {
    const { group, shadow, home, height, index } = card;
    const time = shared.time.value;
    const away = 1 - card.deal;

    // Hover: lean towards the pointer and flip over on a soft spring
    const ease = 1 - Math.exp(-9 * dt);
    card.hover.value += ((card.active ? 1 : 0) - card.hover.value) * ease;
    const lean = card.active ? 1 : 0;
    const clamp = gsap.utils.clamp(-1, 1);
    card.lean.x += (clamp((pointer.x - home.x) / (height * 0.5)) * lean - card.lean.x) * ease;
    card.lean.y += (clamp((pointer.y - home.y) / (height * 0.5)) * lean - card.lean.y) * ease;
    card.flipSpeed += ((card.active ? 1 : 0) - card.flip) * 95 * dt;
    card.flipSpeed *= Math.exp(-11 * dt);
    card.flip += card.flipSpeed * dt;

    const hover = card.hover.value;
    const breathe = Math.sin(time * 0.9 + index * 1.7);
    const arc = Math.sin(card.deal * Math.PI);
    const spread = (index - (cards.length - 1) / 2) * 0.25;

    group.position.set(
      home.x * card.deal + away * spread * size.width * 0.3,
      home.y * card.deal - away * size.height * 0.95 + breathe * height * 0.006 + hover * height * 0.03,
      arc * height * 0.9 + hover * height * 0.24
    );
    group.rotation.set(
      -card.lean.y * 0.3 + away * 1.1 + breathe * 0.012,
      Math.PI * (1 - card.turn) + Math.PI * card.flip + card.lean.x * 0.34 + Math.cos(time * 0.7 + index) * 0.02,
      card.tilt * (1 - hover * 0.8) + away * (2.6 + index * 0.5)
    );
    group.scale.setScalar(height);
    card.bend.value = arc * 0.32 + gsap.utils.clamp(-0.1, 0.1, card.flipSpeed * 0.012);
    card.jokeOpacity.value = gsap.utils.clamp(0, 1, card.turn * 1.5 - 0.2);

    // The card in hand lies on top, together with its text
    const order = 10 + (card.active || hover > 0.5 ? 10 : index) * 10;
    group.children.forEach((mesh, i) => (mesh.renderOrder = order + i + 1));
    shadow.renderOrder = order;

    const lift = height * (0.03 + 0.1 * hover + 0.25 * arc);
    const dx = home.x - candle.x;
    const dy = home.y - candle.y;
    const far = Math.hypot(dx, dy) + height * 0.4;
    shadow.position.set(group.position.x + (dx / far) * lift, group.position.y + (dy / far) * lift - lift * 0.5, -1);
    shadow.rotation.z = group.rotation.z;
    // Seen from the side a card throws a narrow shadow
    shadow.scale.set(height * Math.max(0.12, Math.abs(Math.cos(group.rotation.y))), height, 1);
    shadow.material.uniforms.uStrength.value = 0.95 * card.deal * Math.max(0, 1 - card.burn.value * 1.6);

    group.visible = shadow.visible = card.deal > 0.001 && card.burn.value < 1;
  }

  function render(dt) {
    watchSpeed(dt);
    shared.time.value += dt;
    const ease = 1 - Math.exp(-6 * dt);
    candle.x += (pointer.x - candle.x) * ease;
    candle.y += (pointer.y - candle.y) * ease;
    shared.candle.value.set(candle.x, candle.y, size.height * 0.34);
    fire.material.uniforms.uCandle.value.set(candle.x + size.width / 2, size.height / 2 - candle.y);
    fire.material.uniforms.uLook.value.set((candle.x / size.width) * 2, (candle.y / size.height) * 2);
    for (const card of cards) placeCard(card, dt);
    renderer.render(scene, camera);
  }

  // Upload and compile everything now, so the first click on the burger does not stutter
  renderer.initTexture(atlas);
  renderer.initTexture(damask);
  await renderer.compileAsync(scene, camera);

  return {
    cards,
    burn: shared.burn,
    BURNT,
    resize,
    render,
    point(x, y) {
      pointer.x = x - size.width / 2;
      pointer.y = size.height / 2 - y;
    },
    reset() {
      for (const card of cards) {
        card.burn.value = 0;
        card.active = false;
        card.flip = card.flipSpeed = card.hover.value = 0;
      }
    },
  };
}
