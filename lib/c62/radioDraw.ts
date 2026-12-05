// The C62's screen as its drawing calls (Super62 openrtx/src/core/graphics.c,
// display list), sent over the PC link: drawn here sharp at any size, the
// text in the radio's own typeface, and exactly as the radio does for tests.

import { RADIO_FONTS, type GfxFont } from "./radioFonts";

export const DRAW_W = 160;
export const DRAW_H = 128;

/** The radio's fonts in its order (graphics.c fonts[]): text, then symbols */
const FONT_KEYS = ["tomThumb", "u6", "u8", "u9", "u10", "u12", "u16", "sym5", "sym6", "sym8"] as const;
/** Fonts drawn from their glyphs (icons, the tiny one); the others as text */
const BITMAP_FONTS = new Set([0, 7, 8, 9]);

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
        text: String.fromCharCode(...b.subarray(at + 19, at + 19 + n)),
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

/** Each set pixel of a glyph, as the radio draws it (graphics.c) */
function glyphPixels(f: Font, ch: number, x: number, y: number, put: (px: number, py: number) => void) {
  if (ch < f.first || ch > f.last) return 0;
  const g = (ch - f.first) * 6;
  let bo = f.glyphs[g];
  const w = f.glyphs[g + 1], h = f.glyphs[g + 2], adv = f.glyphs[g + 3];
  const xo = f.glyphs[g + 4], yo = f.glyphs[g + 5];
  let bits = 0, bit = 0;
  for (let yy = 0; yy < h; yy++)
    for (let xx = 0; xx < w; xx++) {
      if (!(bit++ & 7)) bits = f.bits[bo++];
      if (bits & 0x80) put(x + xo + xx, y + yo + yy);
      bits = (bits << 1) & 0xff;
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
      for (const ch of it.text)
        x += glyphPixels(f, ch.charCodeAt(0), x, it.y, (px, py) => {
          if (py >= it.clipTop && py <= it.clipBot && py >= 0 && px >= 0 && px < it.maxX) set(px, py, it.c);
        });
    }
  }
  return fb;
}

/* ---------- sharp, for the page ---------- */

const css = (c: Rgba) => `rgba(${c[0]},${c[1]},${c[2]},${c[3] / 255})`;

/**
 * The list drawn on a canvas `scale` times the radio's size: shapes on the
 * radio's pixel grid, its text in `family` with the radio's cap height,
 * placed and fitted as the radio placed it; icons from the radio's glyphs.
 */
export function drawSharp(ctx: CanvasRenderingContext2D, items: DrawItem[], scale: number, family: string) {
  const S = scale;
  ctx.save();
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, DRAW_W * S, DRAW_H * S);
  // Measured each time: the typeface may still be loading at first
  ctx.font = `100px ${family}`;
  const ratio = ctx.measureText("H").actualBoundingBoxAscent / 100 || 0.7;
  for (const it of items) {
    ctx.fillStyle = ctx.strokeStyle = css(it.c);
    if (it.k === "rect") {
      if (it.w <= 0 || it.h <= 0) continue;
      if (it.fill || it.w <= 2 || it.h <= 2) ctx.fillRect(it.x * S, it.y * S, it.w * S, it.h * S);
      else {
        ctx.lineWidth = S;
        ctx.strokeRect((it.x + 0.5) * S, (it.y + 0.5) * S, (it.w - 1) * S, (it.h - 1) * S);
      }
    } else if (it.k === "pixels") {
      ctx.fillRect(it.x * S, it.y * S, it.n * S, S);
    } else if (it.k === "line") {
      ctx.lineWidth = S;
      ctx.lineCap = "square";
      ctx.beginPath();
      ctx.moveTo((it.x0 + 0.5) * S, (it.y0 + 0.5) * S);
      ctx.lineTo((it.x1 + 0.5) * S, (it.y1 + 0.5) * S);
      ctx.stroke();
    } else if (it.k === "circle") {
      ctx.lineWidth = S;
      ctx.beginPath();
      ctx.arc((it.x + 0.5) * S, (it.y + 0.5) * S, it.r * S, 0, 2 * Math.PI);
      ctx.stroke();
    } else {
      ctx.save();
      const top = Math.max(it.clipTop, 0), bot = Math.min(it.clipBot, DRAW_H - 1);
      ctx.beginPath();
      ctx.rect(0, top * S, Math.min(it.maxX, DRAW_W) * S, (bot - top + 1) * S);
      ctx.clip();
      const f = font(it.font);
      if (BITMAP_FONTS.has(it.font)) {
        let x = it.x;
        for (const ch of it.text) x += glyphPixels(f, ch.charCodeAt(0), x, it.y, (px, py) => ctx.fillRect(px * S, py * S, S, S));
      } else {
        // The radio's cap height: its "H"
        const g = ("H".charCodeAt(0) - f.first) * 6;
        const cap = f.glyphs[g + 2];
        ctx.font = `${(cap * S) / ratio}px ${family}`;
        ctx.textBaseline = "alphabetic";
        const room = it.w * S;
        const width = Math.min(ctx.measureText(it.text).width, room);
        const x = it.align === 1 ? it.x * S + (room - width) / 2 : it.align === 2 ? it.x * S + room - width : it.x * S;
        ctx.fillText(it.text, x, it.y * S, room);
      }
      ctx.restore();
    }
  }
  ctx.restore();
}
