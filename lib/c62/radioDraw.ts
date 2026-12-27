// The C62's screen as its drawing calls (Super62 openrtx/src/core/graphics.c,
// display list), sent over the PC link: drawn here exactly as the radio
// draws it, with its own fonts.

import { RADIO_FONTS, type GfxFont } from "./radioFonts";
import { GLYPHS_CN, GLYPHS_TW } from "./radioGlyphs";

export const DRAW_W = 160;
export const DRAW_H = 128;

/** The radio's fonts in its order (graphics.c fonts[]): text, then symbols */
const FONT_KEYS = ["tomThumb", "u6", "u8", "u9", "u10", "u12", "u16", "sym5", "sym6", "sym8"] as const;

export type Rgba = [number, number, number, number];
export type DrawItem =
  | { k: "rect"; x: number; y: number; w: number; h: number; fill: boolean; c: Rgba }
  | { k: "line"; x0: number; y0: number; x1: number; y1: number; c: Rgba }
  | { k: "circle"; x: number; y: number; r: number; c: Rgba }
  | { k: "pixels"; x: number; y: number; n: number; c: Rgba }
  | {
      k: "text";
      font: number;
      align: number;
      x: number;
      y: number;
      w: number;
      clipTop: number;
      clipBot: number;
      maxX: number;
      c: Rgba;
      text: string;
    };

const utf8 = new TextDecoder();

/** A frame's list, or null if it doesn't read */
export function parseDisplayList(b: Uint8Array): DrawItem[] | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const items: DrawItem[] = [];
  const i16 = (at: number) => v.getInt16(at, true);
  const u16 = (at: number) => v.getUint16(at, true);
  const rgba = (at: number): Rgba => [b[at], b[at + 1], b[at + 2], b[at + 3]];
  let at = 0;
  while (at < b.length) {
    const type = b[at++];
    const need = { 1: 13, 2: 12, 3: 10, 4: 10, 5: 19 }[type];
    if (need === undefined || at + need > b.length) return null;
    if (type === 1) {
      items.push({ k: "rect", x: i16(at), y: i16(at + 2), w: i16(at + 4), h: i16(at + 6), fill: b[at + 8] !== 0, c: rgba(at + 9) });
      at += 13;
    } else if (type === 2) {
      items.push({ k: "line", x0: i16(at), y0: i16(at + 2), x1: i16(at + 4), y1: i16(at + 6), c: rgba(at + 8) });
      at += 12;
    } else if (type === 3) {
      items.push({ k: "circle", x: i16(at), y: i16(at + 2), r: u16(at + 4), c: rgba(at + 6) });
      at += 10;
    } else if (type === 4) {
      items.push({ k: "pixels", x: i16(at), y: i16(at + 2), n: u16(at + 4), c: rgba(at + 6) });
      at += 10;
    } else {
      const n = b[at + 18];
      if (at + 19 + n > b.length || b[at] >= FONT_KEYS.length) return null;
      items.push({
        k: "text",
        font: b[at],
        align: b[at + 1],
        x: i16(at + 2),
        y: i16(at + 4),
        w: u16(at + 6),
        clipTop: i16(at + 8),
        clipBot: i16(at + 10),
        maxX: u16(at + 12),
        c: rgba(at + 14),
        text: utf8.decode(b.subarray(at + 19, at + 19 + n)),
      });
      at += 19 + n;
    }
  }
  return items;
}

/* ---------- the radio's glyphs ---------- */

type Font = GfxFont & { bits: Uint8Array };
const fontCache = new Map<number, Font>();
function font(i: number): Font {
  let f = fontCache.get(i);
  if (!f) {
    const src = RADIO_FONTS[FONT_KEYS[i]];
    const bin = atob(src.bitmap);
    const bits = new Uint8Array(bin.length);
    for (let k = 0; k < bin.length; k++) bits[k] = bin.charCodeAt(k);
    f = { ...src, bits };
    fontCache.set(i, f);
  }
  return f;
}

type Put = (px: number, py: number, scale: number) => void;

/** A packed 1-bit bitmap, its top left at (x, y); rows above minY left out */
function bitmapPixels(
  bits: Uint8Array, at: number, w: number, h: number, x: number, y: number,
  scale: number, put: Put, minY = -Infinity, turned = false,
) {
  for (let yy = 0, bit = 0; yy < h; yy++)
    for (let xx = 0; xx < w; xx++, bit++) {
      if (!(bits[at + (bit >> 3)] & (0x80 >> (bit & 7)))) continue;
      const py = y + (turned ? h - 1 - yy : yy) * scale;
      if (py >= minY) put(x + (turned ? w - 1 - xx : xx) * scale, py, scale);
    }
}

/* Accented Latin letters are the ASCII glyph with an accent drawn on it
 * (graphics.c latin[]): the letter, and the accent's number */
const ACUTE = 0, GRAVE = 1, CIRC = 2, TILDE = 3, DIAER = 4, CEDILLA = 5, TURNED = 6;
const ACCENT_ROWS = [[0x04, 0x08], [0x08, 0x04], [0x04, 0x0a], [0x0d, 0x16], [0x00, 0x0a], [0x04, 0x08]];
const LATIN: Record<string, [string, number]> = Object.fromEntries(
  (
    [
      ["¡!", TURNED], ["¿?", TURNED], ["ÀAÈEàaèeùu", GRAVE], ["ÁAÉEÍIÓOÚUáaéeíióoúu", ACUTE],
      ["ÂAÊEÎIÔOâaêeîiôoûu", CIRC], ["ÑNñn", TILDE], ["ÜUëeïiüu", DIAER], ["ÇCçc", CEDILLA],
    ] as [string, number][]
  ).flatMap(([pairs, accent]) =>
    Array.from({ length: pairs.length / 2 }, (_, i) => [pairs[2 * i], [pairs[2 * i + 1], accent]]),
  ),
);

/* The language pack's 12x12 glyphs (i18n.h) */
function readGlyphs(packed: string) {
  const map = new Map<number, Uint8Array>();
  for (let at = 0; at < packed.length; at += 40) {
    const bits = new Uint8Array(18);
    for (let k = 0; k < 18; k++) bits[k] = parseInt(packed.substr(at + 4 + 2 * k, 2), 16);
    map.set(parseInt(packed.substr(at, 4), 16), bits);
  }
  return map;
}
let cnGlyphs: Map<number, Uint8Array> | undefined;
let twGlyphs: Map<number, Uint8Array> | undefined;

/** Whether a frame is in Traditional Chinese: it has a character only that uses */
function isTraditional(items: DrawItem[]) {
  cnGlyphs ??= readGlyphs(GLYPHS_CN);
  twGlyphs ??= readGlyphs(GLYPHS_TW);
  return items.some(
    (it) => it.k === "text" && [...it.text].some((ch) => {
      const cp = ch.codePointAt(0)!;
      return twGlyphs!.has(cp) && !cnGlyphs!.has(cp);
    }),
  );
}

/**
 * Each set pixel of a character with its origin on the baseline at (x, y), as
 * the radio draws it (graphics.c draw_char). @return how far it advances.
 */
function charPixels(f: Font, cp: number, x: number, y: number, tw: boolean, put: Put): number {
  let accent: number | undefined;
  if (cp < f.first || cp > f.last) {
    const latin = LATIN[String.fromCodePoint(cp)];
    if (!latin) {
      const bits = (tw ? twGlyphs!.get(cp) : undefined) ?? cnGlyphs!.get(cp) ?? twGlyphs!.get(cp);
      if (!bits) return 0;
      const s = f.yAdvance >= 28 ? 2 : 1;
      bitmapPixels(bits, 0, 12, 12, x, y - 10 * s, s, put);
      return 12 * s;
    }
    cp = latin[0].charCodeAt(0);
    accent = latin[1];
  }
  const g = (cp - f.first) * 6;
  const [bo, w, h, adv, xo, yo] = f.glyphs.slice(g, g + 6);
  let top = y + yo;
  let minY = -Infinity;
  // An accented i loses its dot
  if (accent !== undefined && cp === 0x69) top = minY = y + f.glyphs[(0x78 - f.first) * 6 + 5];
  bitmapPixels(f.bits, bo, w, h, x + xo, y + yo, 1, put, minY, accent === TURNED);
  if (accent !== undefined && accent !== TURNED) {
    const s = f.yAdvance >= 28 ? 2 : 1;
    const ax = x + xo + Math.trunc((w - 5 * s) / 2);
    const ay = accent === CEDILLA ? y + yo + h : top - 3 * s;
    for (let row = 0; row < 2; row++)
      for (let col = 0; col < 5; col++)
        if (ACCENT_ROWS[accent][row] & (0x10 >> col)) put(ax + col * s, ay + row * s, s);
  }
  return adv;
}

/* ---------- exactly as the radio (tests) ---------- */

/** The list drawn as the radio's framebuffer: RGB565, row by row */
export function rasterize(items: DrawItem[]): Uint16Array {
  const fb = new Uint16Array(DRAW_W * DRAW_H);
  const set = (x: number, y: number, c: Rgba) => {
    if (x < 0 || y < 0 || x >= DRAW_W || y >= DRAW_H) return;
    const r = c[0] >> 3, g = c[1] >> 2, b = c[2] >> 3, a = c[3];
    if (a < 255) {
      const o = fb[x + y * DRAW_W];
      const or = o >> 11, og = (o >> 5) & 63, ob = o & 31;
      fb[x + y * DRAW_W] =
        ((((255 - a) * or + a * r) / 255) << 11) | ((((255 - a) * og + a * g) / 255) << 5) | (((255 - a) * ob + a * b) / 255);
    } else fb[x + y * DRAW_W] = (r << 11) | (g << 5) | b;
  };
  const tw = isTraditional(items);
  for (const it of items) {
    if (it.k === "rect") {
      for (let y = it.y; y < it.y + it.h; y++)
        for (let x = it.x; x < it.x + it.w; x++)
          if (it.fill || y === it.y || y === it.y + it.h - 1 || x === it.x || x === it.x + it.w - 1) set(x, y, it.c);
    } else if (it.k === "pixels") {
      for (let k = 0; k < it.n; k++) set(it.x + k, it.y, it.c);
    } else if (it.k === "line") {
      let { x0, y0, x1, y1 } = it;
      const steep = Math.abs(y1 - y0) > Math.abs(x1 - x0);
      if (steep) [x0, y0, x1, y1] = [y0, x0, y1, x1];
      if (x0 > x1) [x0, y0, x1, y1] = [x1, y1, x0, y0];
      const dx = x1 - x0, dy = Math.abs(y1 - y0), ystep = y0 < y1 ? 1 : -1;
      let err = dx >> 1;
      for (; x0 <= x1; x0++) {
        if (steep) set(y0, x0, it.c);
        else set(x0, y0, it.c);
        err -= dy;
        if (err < 0) {
          y0 += ystep;
          err += dx;
        }
      }
    } else if (it.k === "circle") {
      const { x: cx, y: cy, r, c } = it;
      let f = 1 - r, ddx = 1, ddy = -2 * r, x = 0, y = r;
      set(cx, cy + r, c);
      set(cx, cy - r, c);
      set(cx + r, cy, c);
      set(cx - r, cy, c);
      while (x < y) {
        if (f >= 0) {
          y--;
          ddy += 2;
          f += ddy;
        }
        x++;
        ddx += 2;
        f += ddx;
        for (const [px, py] of [[x, y], [-x, y], [x, -y], [-x, -y], [y, x], [-y, x], [y, -x], [-y, -x]]) set(cx + px, cy + py, c);
      }
    } else {
      const f = font(it.font);
      let x = it.x;
      const put: Put = (px, py, scale) => {
        for (let dy = 0; dy < scale; dy++)
          for (let dx = 0; dx < scale; dx++)
            if (py + dy >= it.clipTop && py + dy <= it.clipBot && py + dy >= 0 && px + dx >= 0 && px + dx < it.maxX)
              set(px + dx, py + dy, it.c);
      };
      for (const ch of it.text) x += charPixels(f, ch.codePointAt(0)!, x, it.y, tw, put);
    }
  }
  return fb;
}

/** The list drawn as the radio's screen, as RGBA for a canvas */
export function rasterizeRgba(items: DrawItem[]): Uint8ClampedArray {
  const fb = rasterize(items);
  const out = new Uint8ClampedArray(fb.length * 4);
  for (let i = 0; i < fb.length; i++) {
    const r = (fb[i] >> 11) & 31, g = (fb[i] >> 5) & 63, b = fb[i] & 31;
    out[4 * i] = (r << 3) | (r >> 2);
    out[4 * i + 1] = (g << 2) | (g >> 4);
    out[4 * i + 2] = (b << 3) | (b >> 2);
    out[4 * i + 3] = 255;
  }
  return out;
}
