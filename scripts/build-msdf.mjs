/**
 * Builds everything the WebGL text needs. Run with: npm run msdf
 *
 *   src/msdf/atlas.png                 multi-channel distance field atlas
 *   src/msdf/font.json                 glyph metrics + pre-shaped lines
 *   src/fonts/gabriola-latin.woff2     Latin subset of Gabriola for the DOM text
 *
 * The copy inside every `.text-canvas` element and on the menu cards (data-name,
 * data-joke) of index.html is shaped with
 * HarfBuzz, so kerning, ligatures and Gabriola's contextual alternates look
 * the way the browser would draw them. Text that was not baked still renders
 * (glyph by glyph, without kerning), so re-run this after editing the copy.
 */
import { readFile, writeFile } from "node:fs/promises";
import { deflateSync, crc32 } from "node:zlib";
import { createRequire } from "node:module";
import * as hb from "harfbuzzjs";
import subsetFont from "subset-font";

const require = createRequire(import.meta.url);
const { Msdfgen } = require("msdfgen-wasm");
const root = new URL("../", import.meta.url);

const GLYPH_SIZE = 64; // atlas pixels per em
const RANGE = 8; // distance field width in atlas pixels
const ATLAS_WIDTH = 1024;
const PADDING = 1;

const ASCII = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join("");
const PUNCTUATION = "\u00a0\u00a9\u00b7\u2013\u2014\u2018\u2019\u201c\u201d\u2022\u2026";
const LATIN_1 = Array.from({ length: 64 }, (_, i) => String.fromCharCode(0xc0 + i)).join("");

// Must match PRELOADER_TEXT in src/JS/gl/text.js
const PRELOADER_TEXT = "Looks Doesn't Matter";

/* ------------------------------ source text ------------------------------ */

function extractLines(html) {
  const decode = (s) =>
    s
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&nbsp;/g, " ")
      .replace(/&#39;|&apos;/g, "'")
      .replace(/&quot;/g, '"')
      .replace(/&amp;/g, "&");
  const blocks = html
    .replace(/<!--[\s\S]*?-->/g, "")
    .matchAll(/<(\w+)[^>]*class="[^"]*\btext-canvas\b[^"]*"[^>]*>([\s\S]*?)<\/\1>/g);
  const lines = new Set();
  for (const [, , inner] of blocks) {
    for (const part of inner.split(/<br\s*\/?>/i)) {
      const line = decode(part.replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();
      if (line) lines.add(line);
    }
  }
  // Names and jokes on the menu cards, and the S of the monogram on their backs
  for (const [, text] of html.matchAll(/\bdata-(?:name|joke)="([^"]+)"/g)) lines.add(decode(text));
  return [...lines, "S"];
}

/* -------------------------------- shaping -------------------------------- */

function shapeFont(sfnt, charset, lines) {
  const bytes = new Uint8Array(sfnt);
  const face = new hb.Face(new hb.Blob(bytes.buffer));
  const font = new hb.Font(face);

  const shape = (text) => {
    const buffer = new hb.Buffer();
    buffer.addText(text);
    buffer.guessSegmentProperties();
    hb.shape(font, buffer);
    const positions = buffer.getGlyphPositions();
    return buffer.getGlyphInfos().map(({ codepoint }, i) => {
      const { xAdvance, xOffset, yOffset } = positions[i];
      return [codepoint, xAdvance, xOffset, yOffset];
    });
  };

  const cmap = {};
  for (const char of charset) {
    const [glyph] = shape(char);
    if (glyph?.[0]) cmap[char] = [glyph[0], glyph[1]];
  }
  const shaped = {};
  for (const line of lines) shaped[line] = shape(line).flat();

  const ids = new Set(Object.values(cmap).map(([id]) => id));
  for (const run of Object.values(shaped)) {
    for (let i = 0; i < run.length; i += 4) ids.add(run[i]);
  }
  return { bytes, upem: face.upem, cmap, lines: shaped, ids: [...ids] };
}

/* ------------------------------ rasterising ------------------------------ */

async function rasterise(font, wasm) {
  const generator = await Msdfgen.create(wasm);
  generator.loadFont(font.bytes);
  // The library only looks glyphs up by codepoint. Contextual alternates have
  // none, so make the lookup an identity function and hand it glyph ids.
  generator._module._getGlyphIndex = (id) => id;
  generator.loadGlyphs(font.ids);

  const rects = generator.glyphs.map((glyph) => {
    const data = generator.computeGlpyhMsdfData(glyph, { size: GLYPH_SIZE, range: RANGE });
    return {
      id: glyph.unicode,
      width: data.width,
      height: data.height,
      left: -data.xTranslate,
      bottom: -data.yTranslate,
      pixels: data.width ? new Uint8Array(generator.generateBitmap(glyph, data).buffer) : null,
    };
  });
  return { rects, metrics: generator.metrics };
}

function pack(rects) {
  let x = PADDING;
  let y = PADDING;
  let shelf = 0;
  for (const rect of [...rects].sort((a, b) => b.height - a.height)) {
    if (x + rect.width + PADDING > ATLAS_WIDTH) {
      x = PADDING;
      y += shelf + PADDING;
      shelf = 0;
    }
    rect.x = x;
    rect.y = y;
    x += rect.width + PADDING;
    shelf = Math.max(shelf, rect.height);
  }
  return Math.ceil((y + shelf + PADDING) / 4) * 4;
}

function encodePng(width, height, rgb) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8); // 8 bit RGB

  // "Up" filter: distance fields change slowly, so this compresses well
  const stride = width * 3;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let row = 0; row < height; row++) {
    const at = row * (stride + 1);
    raw[at] = 2;
    for (let i = 0; i < stride; i++) {
      raw[at + 1 + i] = rgb[row * stride + i] - (row ? rgb[(row - 1) * stride + i] : 0);
    }
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/* ---------------------------------- run ---------------------------------- */

const [html, gabriola, arimo, wasm] = await Promise.all([
  readFile(new URL("index.html", root), "utf8"),
  readFile(new URL("src/fonts/gabriola.woff2", root)),
  readFile(require.resolve("@fontsource/arimo/files/arimo-latin-700-normal.woff2")),
  readFile(require.resolve("msdfgen-wasm/wasm")),
]);

const lines = extractLines(html);
const sources = {
  gabriola: {
    data: await subsetFont(gabriola, undefined, { keepAllGlyphs: true, targetFormat: "sfnt" }),
    charset: ASCII + PUNCTUATION,
    lines,
  },
  // Metric-compatible, openly licensed stand-in for Arial Bold (preloader)
  arimo: {
    data: await subsetFont(arimo, ASCII, { targetFormat: "sfnt" }),
    charset: "",
    lines: [PRELOADER_TEXT],
  },
};

const fonts = {};
const allRects = [];
for (const [name, source] of Object.entries(sources)) {
  const shaped = shapeFont(source.data, source.charset, source.lines);
  const { rects, metrics } = await rasterise(shaped, wasm);
  allRects.push(...rects);
  fonts[name] = { shaped, rects, metrics };
}

const height = pack(allRects);
const rgb = Buffer.alloc(ATLAS_WIDTH * height * 3);
for (const { pixels, width, height: h, x, y } of allRects) {
  if (!pixels) continue;
  for (let row = 0; row < h; row++) {
    for (let col = 0; col < width; col++) {
      const from = (row * width + col) * 4;
      const to = ((y + row) * ATLAS_WIDTH + x + col) * 3;
      rgb[to] = pixels[from];
      rgb[to + 1] = pixels[from + 1];
      rgb[to + 2] = pixels[from + 2];
    }
  }
}

const round = (n) => Math.round(n * 1e4) / 1e4;
const json = { width: ATLAS_WIDTH, height, size: GLYPH_SIZE, range: RANGE, fonts: {} };
for (const [name, { shaped, rects, metrics }] of Object.entries(fonts)) {
  json.fonts[name] = {
    upem: shaped.upem,
    ascent: round(metrics.ascenderY),
    descent: round(metrics.descenderY),
    // id: [x, y, width, height] in atlas px, then [left, bottom] in em
    glyphs: Object.fromEntries(
      rects
        .filter((r) => r.pixels)
        .map((r) => [r.id, [r.x, r.y, r.width, r.height, round(r.left), round(r.bottom)]])
    ),
    // char: [glyph id, advance]
    cmap: shaped.cmap,
    // text: [glyph id, advance, x offset, y offset, ...] in font units
    lines: shaped.lines,
  };
}

const png = encodePng(ATLAS_WIDTH, height, rgb);
const jsonText = JSON.stringify(json);
const webFont = await subsetFont(gabriola, ASCII + PUNCTUATION + LATIN_1, {
  targetFormat: "woff2",
  noHinting: true,
  // What browsers apply by default. Drops the unused swash and stylistic sets.
  keepFeatures: ["calt", "ccmp", "clig", "kern", "liga", "locl", "mark", "mkmk", "rlig"],
});
await Promise.all([
  writeFile(new URL("src/msdf/atlas.png", root), png),
  writeFile(new URL("src/msdf/font.json", root), jsonText),
  writeFile(new URL("src/fonts/gabriola-latin.woff2", root), webFont),
]);

const kb = (n) => `${(n / 1024).toFixed(1)} KB`;
console.log(`${lines.length} lines, ${allRects.length} glyphs`);
console.log(`atlas.png ${ATLAS_WIDTH}x${height} ${kb(png.length)}`);
console.log(`font.json ${kb(jsonText.length)}`);
console.log(`gabriola-latin.woff2 ${kb(webFont.length)} (full font: ${kb(gabriola.length)})`);
