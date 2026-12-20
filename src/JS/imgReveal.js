import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
gsap.registerPlugin(ScrollTrigger);

// Mobile detection
const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) ||
                 window.innerWidth <= 768;
const isLowEndDevice = navigator.hardwareConcurrency <= 4 || navigator.deviceMemory <= 4;

const mobileConfig = {
  scaleChange: isMobile ? 1.08 : 1.15,
  filterIntensity: isMobile ? "110%" : "120%",
  scrubSpeed: isMobile ? 2 : 1.2,
  textMovement: isMobile ? 15 : 25,
  useFilters: !isLowEndDevice,
  useTransforms: true,
};

/** Uncovers images with a circle that grows from one corner, once. */
function revealFromCorner(selector, corner) {
  gsap.utils.toArray(selector).forEach((img) => {
    const boost = `contrast(${mobileConfig.filterIntensity}) brightness(${mobileConfig.filterIntensity})`;
    gsap.fromTo(
      img,
      {
        clipPath: `circle(5% at ${corner})`,
        scale: mobileConfig.scaleChange,
        ...(mobileConfig.useFilters && { filter: boost }),
      },
      {
        clipPath: `circle(141.2% at ${corner})`,
        scale: 1,
        ...(mobileConfig.useFilters && { filter: "contrast(100%) brightness(100%)" }),
        ease: "power2.out",
        duration: 1.2,
        scrollTrigger: { trigger: img, start: "top 70%", once: true },
      }
    );
  });
}

function initializeScrollAnimations() {
  ScrollTrigger.getAll().forEach(trigger => trigger.kill());

  // Configure ScrollTrigger to work with Lenis
  ScrollTrigger.config({
    invalidateOnRefresh: true,
    autoRefreshEvents: "visibilitychange,DOMContentLoaded,load",
    limitCallbacks: true,
    syncInterval: isMobile ? 17 : 8,
  });

  gsap.config({
    force3D: true,
    nullTargetWarn: false,
  });

  // WebGL reveals the images (gl/projects.js). This is for browsers without it.
  if (document.documentElement.classList.contains("no-webgl")) {
    revealFromCorner(".img-container.right img", "100% 0");
    revealFromCorner(".img-container.left img", "0 0");
  }

  // Text animations - ONE WAY ONLY
  gsap.utils.toArray(".col p").forEach((p) => {
    // Set initial hidden state immediately
    gsap.set(p, {
      force3D: true,
      willChange: "transform, opacity",
      y: mobileConfig.textMovement,
      opacity: 0,
    });

    gsap.to(
      p,
      {
        y: 0,
        opacity: 1,
        ease: "power2.out",
        duration: 0.8,
        scrollTrigger: {
          trigger: p,
          start: "top 90%",
          toggleActions: "play none none none",
          once: true, // Only trigger once
          fastScrollEnd: true,
          refreshPriority: -1,
          onEnter: () => {
            // Mark as revealed when animation starts
            p.setAttribute('data-revealed', 'true');
          }
        },
      }
    );
  });

  // Batch processing for mobile
  if (isMobile) {
    ScrollTrigger.batch(".img-container", {
      onEnter: (elements) => elements.forEach(el => el.classList.add('in-view')),
      // Removed onLeave to prevent reverting
      refreshPriority: -2,
      interval: 0.1,
    });
  }

  // Single refresh call
  ScrollTrigger.refresh();
}

// Preloader listener
let preloaderCompleted = false;

window.addEventListener('preloaderComplete', () => {
  preloaderCompleted = true;
  
  // Delay initialization to allow Lenis to settle
  setTimeout(initializeScrollAnimations, 100);
});

// Resize handler - simplified to avoid conflicts
let resizeTimer;
const handleResize = () => {
  clearTimeout(resizeTimer);
  const delay = isMobile ? 300 : 150;

  resizeTimer = setTimeout(() => {
    if (preloaderCompleted) {
      ScrollTrigger.refresh();
    }
  }, delay);
};

window.addEventListener('resize', handleResize, { passive: true });

// Orientation change handler for mobile
if (isMobile) {
  window.addEventListener('orientationchange', () => {
    setTimeout(() => {
      if (preloaderCompleted) ScrollTrigger.refresh();
    }, 500);
  }, { passive: true });

  // Visibility change handler
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      ScrollTrigger.getAll().forEach(trigger => trigger.disable());
    } else {
      ScrollTrigger.getAll().forEach(trigger => trigger.enable());
    }
  });
}

// There is no hover on a touch screen, so the middle of the screen is the cursor
if (window.matchMedia("(hover: none)").matches) {
  const middle = new IntersectionObserver(
    (entries) => entries.forEach(({ target, isIntersecting }) => target.classList.toggle("is-lit", isIntersecting)),
    { rootMargin: "-46% 0px -46% 0px" }
  );
  document.querySelectorAll(".img-container").forEach((element) => middle.observe(element));
}
