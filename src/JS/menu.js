import { gsap } from "gsap";
import { lenis } from "./scroll.js";
import { reducedMotion } from "./gl/device.js";

/* --------------------------------- overlay --------------------------------- */

const overlay = document.getElementById("menu");
const overlayNav = overlay.querySelector(".overlay-nav");
const note = overlay.querySelector(".menu-note");
const openButton = document.querySelector(".burger");
const closeButton = overlay.querySelector(".burger1");
const links = [...overlay.querySelectorAll(".card")];
const behind = [document.getElementById("main-content"), document.querySelector("body > nav")];

const CLOSE_SPEED = 1.7;
const COVERED = 1.06; // from this uBurn on nothing of the page is left

let scenePromise;
let scene = null; // stays null without WebGL
let timeline = null;
let isOpen = false;
let isCovered = false;
let isDrawing = false;
let leaving = false; // a chosen card is burning

/** The menu has its own small WebGL scene, loaded once the hero has settled. */
function loadScene() {
  scenePromise ??= (async () => {
    try {
      const { createMenuScene } = await import("./gl/menu.js");
      scene = await createMenuScene(overlay);
      overlay.querySelector(".menu-canvas").addEventListener("webglcontextlost", usePlainMenu);
    } catch (error) {
      console.warn("The menu runs without WebGL:", error);
      usePlainMenu();
    }
    timeline = createTimeline();
  })();
  return scenePromise;
}

function usePlainMenu() {
  overlay.classList.add("is-plain");
}

window.addEventListener("preloaderComplete", () => {
  const idle = window.requestIdleCallback ?? ((run) => run());
  setTimeout(() => idle(loadScene), 3500);
});

/** The background can rest while nothing of it can be seen. */
function setCovered(covered) {
  if (covered === isCovered) return;
  isCovered = covered;
  window.dispatchEvent(new CustomEvent(covered ? "menu:opened" : "menu:closing"));
}

// One timeline for both ways: closing is the same fire running backwards
function createTimeline() {
  const tl = gsap.timeline({
    paused: true,
    onUpdate: () => setCovered(scene && !reducedMotion ? scene.burn.value > COVERED : tl.progress() === 1),
    onReverseComplete: finishClosing,
  });

  if (!scene || reducedMotion) {
    if (scene) {
      tl.set(scene.burn, { value: scene.BURNT }, 0);
      tl.set(scene.cards, { deal: 1, turn: 1 }, 0);
    }
    gsap.set([overlayNav, note], { opacity: 1 });
    return tl.fromTo(overlay, { opacity: 0 }, { opacity: 1, duration: 0.4, ease: "none" }, 0);
  }

  gsap.set(note, { opacity: 0 });
  // The fire comes from the right, so that is where the first card lands
  return tl
    .fromTo(scene.burn, { value: -0.02 }, { value: scene.BURNT, duration: 2.5, ease: "power1.in" }, 0)
    .to(overlayNav, { opacity: 1, duration: 0.5, ease: "none" }, 0.55)
    .to(scene.cards, { deal: 1, duration: 1.25, stagger: { each: 0.13, from: "end" }, ease: "power3.out" }, 1.2)
    .to(scene.cards, { turn: 1, duration: 0.95, stagger: { each: 0.13, from: "end" }, ease: "power2.inOut" }, 1.8)
    .to(note, { opacity: 1, duration: 0.7, ease: "power2.out" }, 2.5);
}

function frame(time, deltaMs) {
  scene.render(Math.min(deltaMs / 1000, 0.05));
}

function setActive(link) {
  scene?.cards.forEach((card) => (card.active = card.link === link));
}

async function open() {
  if (isOpen) return;
  isOpen = true;
  openButton.classList.add("active");
  openButton.setAttribute("aria-expanded", "true");
  closeButton.classList.remove("active");
  lenis.stop();
  await loadScene();
  if (!isOpen) return;

  overlay.classList.add("is-open");
  behind.forEach((element) => (element.inert = true));
  closeButton.focus({ preventScroll: true });
  if (scene && !isDrawing) {
    const { left, top, width, height } = closeButton.getBoundingClientRect();
    scene.reset();
    scene.resize(closeButton);
    scene.point(left + width / 2, top + height / 2);
    gsap.ticker.add(frame);
    isDrawing = true;
  }
  timeline.timeScale(1).play();
}

function close() {
  if (!isOpen) return;
  isOpen = false;
  leaving = false;
  setActive(null);
  openButton.classList.remove("active");
  openButton.setAttribute("aria-expanded", "false");
  closeButton.classList.add("active");
  lenis.start();
  if (!timeline || !overlay.classList.contains("is-open")) return;
  behind.forEach((element) => (element.inert = false));
  openButton.focus({ preventScroll: true });
  timeline.timeScale(CLOSE_SPEED).reverse();
}

function finishClosing() {
  overlay.classList.remove("is-open");
  setCovered(false);
  if (!scene) return;
  gsap.ticker.remove(frame);
  isDrawing = false;
  scene.reset();
}

/** Burns the chosen card, then heals the page at the section it stands for. */
function follow(link) {
  if (leaving) return;
  leaving = true;
  const go = () => {
    if (!isOpen) return;
    lenis.start();
    lenis.scrollTo(link.hash, { immediate: true, force: true });
    close();
  };
  const card = scene?.cards.find((candidate) => candidate.link === link);
  if (!card || reducedMotion) return go();
  gsap.to(card.burn, { value: 1, duration: 0.95, ease: "power1.in", onComplete: go });
}

openButton.addEventListener("click", open);
closeButton.addEventListener("click", close);
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") close();
});
overlay.addEventListener("pointermove", (event) => scene?.point(event.clientX, event.clientY));
overlay.addEventListener("pointerdown", (event) => scene?.point(event.clientX, event.clientY));
window.addEventListener("resize", () => {
  if (isOpen) scene?.resize(closeButton);
});

links.forEach((link) => {
  let touched = false;
  link.addEventListener("pointerdown", (event) => (touched = event.pointerType === "touch"));
  link.addEventListener("pointerenter", (event) => {
    if (event.pointerType !== "touch" && !leaving) setActive(link);
  });
  link.addEventListener("pointerleave", (event) => {
    if (event.pointerType !== "touch" && !leaving) setActive(null);
  });
  link.addEventListener("focus", () => {
    if (!link.matches(":focus-visible") || leaving) return;
    setActive(link);
    const { left, top, width, height } = link.getBoundingClientRect();
    scene?.point(left + width * 0.6, top + height * 0.35);
  });
  link.addEventListener("blur", () => {
    if (!leaving) setActive(null);
  });
  link.addEventListener("click", (event) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey) return; // new tab or window
    event.preventDefault();
    // There is no hover on a touch screen: the first tap turns the card over
    const card = scene?.cards.find((candidate) => candidate.link === link);
    if (touched && card && !card.active) setActive(link);
    else follow(link);
  });
});

/* ------------------------- the button that does nothing ------------------------ */

const trigger = document.querySelector("#trigger-button");
const message = document.getElementById("funny-message");

const messages = [
  "Look at this idiot, still clicking a button",
  "Wow, again?",
  "You're really committed huh?",
  "It still does nothing...",
  "Okay now I'm impressed 😑",
  "Button addiction is real",
  "You're not giving up, are you?",
  "Seriously... stop.",
  "Nothing will happen. Ever.",
  "Bro. Chill."
];

let clickCount = 0;

trigger.addEventListener("click", (e) => {
  e.preventDefault();

  // Get message based on click count, looping back to 0 after end
  const msg = messages[clickCount % messages.length];
  message.textContent = msg;
  message.classList.remove("invisible");

  setTimeout(() => {
    message.classList.add("invisible");
  }, 3500);

  clickCount++;
});

/* ------------------------------- letter rollover ------------------------------- */

let elements = document.querySelectorAll(".text");

elements.forEach((element) => {
  let originalText = element.dataset.textOriginal || element.innerText;
  let hoverText = element.dataset.textHover || element.innerText; // fallback to same

  element.innerHTML = "";

  let textContainer1 = document.createElement("div");
  textContainer1.classList.add("block");

  let textContainer2 = document.createElement("div");
  textContainer2.classList.add("block");
  
  // ✅ Use max length of both strings to avoid cutoff
  const maxLength = Math.max(originalText.length, hoverText.length);
  for (let i = 0; i < maxLength; i++) {
    let char1 = originalText[i] || " ";
    let char2 = hoverText[i] || " ";

    let span1 = document.createElement("span");
    let span2 = document.createElement("span");

    span1.innerText = char1.trim() === "" ? "\xa0" : char1;
    span2.innerText = char2.trim() === "" ? "\xa0" : char2;

    span1.classList.add("letter");
    span2.classList.add("letter");

    textContainer1.appendChild(span1);
    textContainer2.appendChild(span2);
  }

  element.appendChild(textContainer1);
  element.appendChild(textContainer2);
});

elements.forEach((element) => {
  element.addEventListener("mouseover", () => {
    element.classList.add("play");
  });

  element.addEventListener("mouseout", () => {
    element.classList.remove("play");
  });
});