import Lenis from "lenis";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);

export const lenis = new Lenis({
  autoRaf: false,
  duration: 2.0,
  easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
  smoothWheel: true,
  wheelMultiplier: 0.8,
  touchMultiplier: 1.5,
  infinite: false,
});

lenis.on("scroll", ScrollTrigger.update);

// Scrolling, GSAP and WebGL all run from this one ticker. Scrolling is added
// first, so the canvas always draws at the scroll position of the same frame.
gsap.ticker.add((time) => lenis.raf(time * 1000));
gsap.ticker.lagSmoothing(0);

document.querySelectorAll('a[href^="#"]:not(.card)').forEach((anchor) => {
  anchor.addEventListener("click", (event) => {
    event.preventDefault();
    const { hash } = anchor;
    const target = hash.length > 1 && document.querySelector(hash);
    if (target) lenis.scrollTo(target);
  });
});
