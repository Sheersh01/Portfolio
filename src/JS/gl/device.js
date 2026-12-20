const ua = navigator.userAgent;

export const isMobile =
  /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua) || window.innerWidth < 768;

// deviceMemory is undefined outside Chromium, and undefined <= 4 is false
export const isLowEnd = navigator.hardwareConcurrency <= 4 || navigator.deviceMemory <= 4;

export const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Text edges are resolved by the distance field, so going past 2x buys nothing
export const maxPixelRatio = Math.min(window.devicePixelRatio || 1, isMobile && isLowEnd ? 1.5 : 2);
