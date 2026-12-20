const ua = navigator.userAgent;

export const isMobile =
  /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua) || window.innerWidth < 768;

// deviceMemory is undefined outside Chromium, and undefined <= 4 is false
export const isLowEnd = navigator.hardwareConcurrency <= 4 || navigator.deviceMemory <= 4;

export const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Phones and tablets scroll the page apart from the main thread, so anything
 * drawn in WebGL trails the page by a frame. Their copy is plain DOM text.
 */
export const isTouch = window.matchMedia("(hover: none) and (pointer: coarse)").matches;

// Text edges are resolved by the distance field, so going past 2x buys nothing.
// Without text only soft things are left to draw, and 1.5x is plenty.
const limit = !isTouch ? 2 : isLowEnd ? 1.25 : 1.5;
export const maxPixelRatio = Math.min(window.devicePixelRatio || 1, limit);
