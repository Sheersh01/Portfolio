import {
  BufferAttribute,
  BufferGeometry,
  GLSL3,
  Group,
  LinearFilter,
  Mesh,
  RawShaderMaterial,
  TextureLoader,
  Vector3,
} from "three";
import font from "../../msdf/font.json";
import atlasUrl from "../../msdf/atlas.png";
import vertexShader from "../../shaders/text.vert";
import fragmentShader from "../../shaders/text.frag";
import { isTouch } from "./device.js";

// Must match PRELOADER_TEXT in scripts/build-msdf.mjs
const PRELOADER_TEXT = "Looks Doesn't Matter";
const PRELOADER_COLOURED = [6, 10]; // the glyphs of "Does"

const REVEAL_SECONDS = 2;
const VIEW_MARGIN = 0.1; // of the viewport height

export const loadAtlas = () =>
  new TextureLoader().loadAsync(atlasUrl).then((texture) => {
    texture.flipY = false;
    texture.generateMipmaps = false;
    texture.minFilter = texture.magFilter = LinearFilter;
    return texture;
  });

/* --------------------------------- layout --------------------------------- */

/** Glyphs of one line as [id, advance, x offset, y offset, ...] in font units. */
function shape(face, line) {
  if (face.lines[line]) return face.lines[line];
  if (import.meta.env.DEV) console.info(`Not in the MSDF atlas data, run "npm run msdf": ${line}`);
  return [...line].flatMap((char) => {
    const [id, advance] = face.cmap[char] ?? face.cmap["?"];
    return [id, advance, 0, 0];
  });
}

/** Greedy line breaking at spaces. */
function wrap(run, space, maxWidth) {
  const rows = [];
  let start = 0;
  let width = 0;
  let lastSpace = -1;
  let widthAtSpace = 0;
  for (let i = 0; i < run.length; i += 4) {
    if (run[i] === space) {
      lastSpace = i;
      widthAtSpace = width;
    }
    width += run[i + 1];
    if (width > maxWidth && lastSpace > start && run[i] !== space) {
      rows.push({ from: start, to: lastSpace, width: widthAtSpace });
      start = lastSpace + 4;
      width -= widthAtSpace + run[lastSpace + 1];
      lastSpace = -1;
    }
  }
  rows.push({ from: start, to: run.length, width });
  return rows;
}

/**
 * Lays text out the way CSS would: `x`, `y` is the top left of the box,
 * every length is in css px.
 */
export function buildGeometry(face, { lines, x, y, width, fontSize, lineHeight, align, coloured }) {
  const scale = fontSize / face.upem;
  const space = face.cmap[" "]?.[0];
  const baseline = (lineHeight - (face.ascent - face.descent) * fontSize) / 2 + face.ascent * fontSize;
  const position = [];
  const uv = [];
  const center = [];
  const tone = [];
  const index = [];
  let row = 0;

  for (const line of lines) {
    const run = shape(face, line);
    for (const { from, to, width: units } of wrap(run, space, (width + 1) / scale)) {
      const free = width - units * scale;
      let pen = x + (align === "right" ? free : align === "center" ? free / 2 : 0);
      const base = y + row * lineHeight + baseline;
      for (let i = from; i < to; i += 4) {
        const glyph = face.glyphs[run[i]];
        if (glyph) {
          const [gx, gy, gw, gh, left, bottom] = glyph;
          const x0 = pen + run[i + 2] * scale + left * fontSize;
          const x1 = x0 + (gw / font.size) * fontSize;
          const y1 = base - run[i + 3] * scale - bottom * fontSize;
          const y0 = y1 - (gh / font.size) * fontSize;
          const u0 = gx / font.width;
          const u1 = (gx + gw) / font.width;
          const v0 = gy / font.height;
          const v1 = (gy + gh) / font.height;
          const at = position.length / 2;
          const n = i / 4;
          const isColoured = coloured && n >= coloured[0] && n < coloured[1] ? 1 : 0;
          position.push(x0, y0, x1, y0, x0, y1, x1, y1);
          uv.push(u0, v0, u1, v0, u0, v1, u1, v1);
          for (let k = 0; k < 4; k++) {
            center.push((x0 + x1) / 2, (y0 + y1) / 2);
            tone.push(isColoured);
          }
          index.push(at, at + 2, at + 1, at + 1, at + 2, at + 3);
        }
        pen += run[i + 1] * scale;
      }
      row++;
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(position), 2));
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(uv), 2));
  geometry.setAttribute("center", new BufferAttribute(new Float32Array(center), 2));
  geometry.setAttribute("tone", new BufferAttribute(new Float32Array(tone), 1));
  geometry.setIndex(index);
  return geometry;
}

/* ---------------------------------- meshes --------------------------------- */

/** Text split at <br>. innerText would do, but is empty while the page is hidden. */
function readLines(element) {
  const lines = [""];
  for (const node of element.childNodes) {
    if (node.nodeName === "BR") lines.push("");
    else lines[lines.length - 1] += node.textContent;
  }
  return lines.map((line) => line.replace(/\s+/g, " ").trim()).filter(Boolean);
}

const parseColor = (css) => {
  const [r, g, b] = css.startsWith("rgb") ? css.match(/[\d.]+/g).map(Number) : [184, 172, 148];
  return new Vector3(r / 255, g / 255, b / 255);
};

export function createText(atlas, shared, fluid) {
  const group = new Group();

  const createMesh = (drifts = true) => {
    const mesh = new Mesh(
      new BufferGeometry(),
      new RawShaderMaterial({
        glslVersion: GLSL3,
        vertexShader,
        fragmentShader,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        uniforms: {
          uAtlas: { value: atlas },
          uVelocity: fluid.uniforms.velocity,
          uDrift: { value: drifts ? 1 : 0 },
          uResolution: shared.resolution,
          uScrollY: shared.scrollY,
          uFontSize: { value: 1 },
          uColor: { value: new Vector3(1, 1, 1) },
          uWeight: { value: 0 },
          uPixelRange: { value: 1 },
          uProgress: { value: 0 },
          uPreloader: { value: -1 },
        },
      })
    );
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    mesh.visible = false;
    group.add(mesh);
    return mesh;
  };

  const setSize = (mesh, fontSize, pixelRatio) => {
    mesh.material.uniforms.uFontSize.value = fontSize;
    mesh.material.uniforms.uPixelRange.value = Math.max(1, (font.range * fontSize * pixelRatio) / font.size);
  };

  const blocks = [...(isTouch ? [] : document.querySelectorAll(".text-canvas"))].map((element) => ({
    element,
    mesh: createMesh(!element.closest(".projects")), // no fluid on the wallpaper
    top: 0,
    bottom: 0,
    fontSize: 1,
    shownFor: 0,
    layoutKey: "",
  }));

  let preloader = createMesh();
  let preloaderSize = 1;

  return {
    group,

    resize(width, height, pixelRatio) {
      for (const { mesh, fontSize } of blocks) setSize(mesh, fontSize, pixelRatio);
      if (!preloader) return;

      preloaderSize = Math.min(height * 0.057, width * 0.08);
      preloader.geometry.dispose();
      preloader.geometry = buildGeometry(font.fonts.arimo, {
        lines: [PRELOADER_TEXT],
        x: 0,
        y: height / 2 - preloaderSize / 2,
        width,
        fontSize: preloaderSize,
        lineHeight: preloaderSize,
        align: "center",
        coloured: PRELOADER_COLOURED,
      });
      setSize(preloader, preloaderSize, pixelRatio);
    },

    /** Reads size and place of every block from the DOM. Not called per frame. */
    measure(scrollY, pixelRatio) {
      for (const block of blocks) {
        const rect = block.element.getBoundingClientRect();
        const style = getComputedStyle(block.element);
        const fontSize = parseFloat(style.fontSize);
        const left = parseFloat(style.paddingLeft);
        const top = rect.top + scrollY;
        block.top = top;
        block.bottom = top + rect.height;
        block.mesh.material.uniforms.uColor.value = parseColor(style.color);

        const key = [rect.left, top, rect.width, fontSize, block.element.textContent].join();
        if (key === block.layoutKey) continue;
        block.layoutKey = key;
        block.fontSize = fontSize;

        block.mesh.geometry.dispose();
        block.mesh.geometry = buildGeometry(font.fonts.gabriola, {
          lines: readLines(block.element),
          x: rect.left + left,
          y: top + parseFloat(style.paddingTop),
          width: rect.width - left - parseFloat(style.paddingRight),
          fontSize,
          lineHeight: parseFloat(style.lineHeight) || fontSize * 1.2,
          align: { right: "right", end: "right", center: "center" }[style.textAlign] ?? "left",
        });
        // Gabriola has no bold cut. Thicken it like the browser does.
        block.mesh.material.uniforms.uWeight.value =
          Number(style.fontWeight) >= 600 ? (font.size / font.range) * 0.0156 : 0;
        setSize(block.mesh, fontSize, pixelRatio);
      }
    },

    updatePreloader(seconds) {
      preloader.visible = true;
      preloader.material.uniforms.uPreloader.value = seconds;
      preloader.material.uniforms.uProgress.value = Math.min(1, seconds / 2.5);
    },

    removePreloader() {
      if (!preloader) return;
      group.remove(preloader);
      preloader.geometry.dispose();
      preloader.material.dispose();
      preloader = null;
    },

    update(dt, scrollY, height) {
      const margin = height * VIEW_MARGIN;
      for (const block of blocks) {
        const { mesh } = block;
        mesh.visible = block.bottom > scrollY - margin && block.top < scrollY + height + margin;
        block.shownFor = mesh.visible ? block.shownFor + dt : 0;
        mesh.material.uniforms.uProgress.value = Math.min(1, block.shownFor / REVEAL_SECONDS);
      }
    },
  };
}
