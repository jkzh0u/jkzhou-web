// The RT-950 Pro's screen over the PC link: 240 x 320 pixels, sent as the
// pieces of its display list that changed (Super62
// platform/targets/rt950/pclink_rt950.c, PCLINK_PATCH) and drawn here as the
// radio draws it (openrtx/src/core/graphics_scaled.c), with its own fonts.

import type { Rgba } from "./radioDraw";
import { SCALED_FONTS } from "./scaledFonts";

export const SCALED_W = 240;
export const SCALED_H = 320;
/** Behind everything the radio draws */
const BACK = 8;

/** What the radio works out as it draws and doesn't send */
export type ScaledExtras = { rssi?: number; squelch?: number };

type Item = {
  type: number;
  x: number;
  y: number;
  x1: number;
  y1: number;
  w: number;
  h: number;
  fill: boolean;
  c: Rgba;
  font: number;
  align: number;
  clipTop: number;
  clipBottom: number;
  maxX: number;
  text: Uint8Array;
};

const RECT = 1, LINE = 2, CIRCLE = 3, PIXELS = 4, TEXT = 5, FULL_RECT = 6, FULL_TEXT = 7, FULL_PAINT = 8;
const NO_TEXT = new Uint8Array(0);

/** A frame's list, or null if it doesn't read */
export function parseScaledList(b: Uint8Array): Item[] | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const items: Item[] = [];
  const i16 = (at: number) => v.getInt16(at, true);
  const u16 = (at: number) => v.getUint16(at, true);
  const rgba = (at: number): Rgba => [b[at], b[at + 1], b[at + 2], b[at + 3]];
  let at = 0;
  while (at < b.length) {
    const type = b[at];
    const size = { [RECT]: 14, [LINE]: 13, [CIRCLE]: 11, [PIXELS]: 11, [TEXT]: 20, [FULL_RECT]: 13, [FULL_TEXT]: 11, [FULL_PAINT]: 11 }[type];
    if (size === undefined || at + size > b.length) return null;
    const it: Item = {
      type, x: i16(at + 1), y: i16(at + 3), x1: 0, y1: 0, w: 0, h: 0, fill: true, c: [0, 0, 0, 0],
      font: 0, align: 0, clipTop: 0, clipBottom: SCALED_H, maxX: SCALED_W, text: NO_TEXT,
    };
    let n = 0;
    if (type === RECT) Object.assign(it, { w: u16(at + 5), h: u16(at + 7), fill: b[at + 9] !== 0, c: rgba(at + 10) });
    else if (type === LINE) Object.assign(it, { x1: i16(at + 5), y1: i16(at + 7), c: rgba(at + 9) });
    else if (type === CIRCLE) Object.assign(it, { h: u16(at + 5), c: rgba(at + 7) });
    else if (type === PIXELS) Object.assign(it, { w: u16(at + 5), h: 1, c: rgba(at + 7) });
    else if (type === FULL_RECT) Object.assign(it, { w: u16(at + 5), h: u16(at + 7), c: rgba(at + 9) });
    else if (type === FULL_PAINT) it.h = u16(at + 5);
    else if (type === FULL_TEXT) {
      n = b[at + 10];
      Object.assign(it, { c: rgba(at + 5), font: b[at + 9] });
    } else {
      n = b[at + 19];
      Object.assign(it, {
        font: b[at + 1], align: b[at + 2], x: i16(at + 3), y: i16(at + 5), w: u16(at + 7),
        clipTop: i16(at + 9), clipBottom: i16(at + 11), maxX: u16(at + 13), c: rgba(at + 15),
      });
    }
    if (at + size + n > b.length || it.font >= SCALED_FONTS.length) return null;
    if (n) it.text = b.slice(at + size, at + size + n);
    items.push(it);
    at += size + n;
  }
  return items;
}

/* ---------- the pieces, put together ---------- */

/** The page's copy of the list */
export class ScaledScreen {
  private bytes = new Uint8Array(0);
  /** CRC of the frame the last piece was from */
  crc = -1;
  /** The copy is that frame, all of it */
  whole = false;

  /** A PCLINK_PATCH payload. @return whether it was one */
  apply(p: Uint8Array, crc16: (data: Uint8Array, start: number, end: number) => number): boolean {
    if (p.length < 7) return false;
    const u16 = (at: number) => p[at] | (p[at + 1] << 8);
    const total = u16(2), at = u16(4);
    const piece = p.subarray(6);
    if (at + piece.length > total) return false;
    if (total !== this.bytes.length) {
      const next = new Uint8Array(total);
      next.set(this.bytes.subarray(0, total));
      this.bytes = next;
    }
    this.bytes.set(piece, at);
    this.crc = u16(0);
    this.whole = crc16(this.bytes, 0, total) === this.crc;
    return true;
  }

  list(): Uint8Array {
    return this.bytes.slice();
  }
}

/* ---------- drawing, as graphics_scaled.c ---------- */

const bitmaps = new Map<number, Uint8Array>();
function bitmap(font: number): Uint8Array {
  let bits = bitmaps.get(font);
  if (!bits) {
    bits = Uint8Array.from(atob(SCALED_FONTS[font].bitmap), (ch) => ch.charCodeAt(0));
    bitmaps.set(font, bits);
  }
  return bits;
}

const first = (v: number) => (v * 3) >> 1;
const after = (v: number) => ((v + 1) * 3 + 1) >> 1;
const div = (a: number, b: number) => Math.trunc(a / b);

function advanceOf(font: number, ch: number): number {
  const f = SCALED_FONTS[font];
  return ch < f.first || ch > f.last ? 0 : f.glyphs[(ch - f.first) * 6 + 3];
}

/** The row of dots that is the FM screen's signal meter (ui_tall.c) */
const DOTS = 19, DOT_PITCH = 10, DOT_LEFT = 8;
const UNLIT: Rgba = [48, 48, 48, 255];
const MARK: Rgba = [150, 150, 150, 255];

/** The list as the panel shows it: RGB565, row by row */
export function rasterizeScaled(items: Item[], extras: ScaledExtras = {}): Uint16Array {
  const W = SCALED_W, H = SCALED_H;
  const to565 = (c: Rgba) => ((c[0] >> 3) << 11) | ((c[1] >> 2) << 5) | (c[2] >> 3);
  const px = new Uint16Array(W * H).fill(to565([BACK, BACK, BACK, 255]));

  const fill = (x0: number, y0: number, x1: number, y1: number, c: Rgba) => {
    x0 = Math.max(x0, 0);
    y0 = Math.max(y0, 0);
    x1 = Math.min(x1, W);
    y1 = Math.min(y1, H);
    if (x0 >= x1) return;
    const v = to565(c), a = c[3], b = 255 - a;
    for (let y = y0; y < y1; y++) {
      if (a === 255) {
        px.fill(v, y * W + x0, y * W + x1);
        continue;
      }
      for (let i = y * W + x0; i < y * W + x1; i++) {
        const o = px[i];
        px[i] =
          (div(b * (o >> 11) + a * (v >> 11), 255) << 11) |
          (div(b * ((o >> 5) & 63) + a * ((v >> 5) & 63), 255) << 5) |
          div(b * (o & 31) + a * (v & 31), 255);
      }
    }
  };

  const glyph = (font: number, ch: number, x: number, baseline: number, c: Rgba, top: number, bottom: number, right: number) => {
    const f = SCALED_FONTS[font];
    if (ch < f.first || ch > f.last) return;
    const bits = bitmap(font);
    const [offset, w, h, , xo, yo] = f.glyphs.slice((ch - f.first) * 6, (ch - f.first) * 6 + 6);
    for (let r = 0, bit = 0; r < h; r++)
      for (let i = 0; i < w; i++, bit++) {
        const px0 = x + xo + i, y = baseline + yo + r;
        if (bits[offset + (bit >> 3)] & (0x80 >> (bit & 7)) && y >= top && y < bottom && px0 < right) fill(px0, y, px0 + 1, y + 1, c);
      }
  };

  const text = (it: Item) => {
    const n = it.text.length;
    if (!n) return;
    const room = (it.w * 3 + 1) >> 1;
    let width = 0;
    for (const ch of it.text) width += advanceOf(it.font, ch);
    const excess = Math.max(0, width - room);
    let x = first(it.x);
    if (it.align === 1) x += div(room - (width - excess), 2);
    else if (it.align === 2) x += room - (width - excess);
    let advance = 0;
    it.text.forEach((ch, i) => {
      glyph(it.font, ch, x + advance - div(excess * i, n), div(it.y * 3 + 1, 2), it.c, first(it.clipTop), after(it.clipBottom), after(it.maxX - 1));
      advance += advanceOf(it.font, ch);
    });
  };

  const line = (it: Item) => {
    if (it.x === it.x1 || it.y === it.y1) {
      fill(first(Math.min(it.x, it.x1)), first(Math.min(it.y, it.y1)), after(Math.max(it.x, it.x1)), after(Math.max(it.y, it.y1)), it.c);
      return;
    }
    let x = first(it.x), y = first(it.y);
    const x1 = first(it.x1), y1 = first(it.y1);
    const dx = Math.abs(x1 - x), dy = -Math.abs(y1 - y);
    const sx = x < x1 ? 1 : -1, sy = y < y1 ? 1 : -1;
    const tx = dx >= -dy ? 1 : 2, ty = dx >= -dy ? 2 : 1;
    let err = dx + dy;
    for (;;) {
      fill(x, y, x + tx, y + ty, it.c);
      if (x === x1 && y === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        x += sx;
      }
      if (e2 <= dx) {
        err += dx;
        y += sy;
      }
    }
  };

  const isqrt = (v: number) => (v < 0 ? 0 : Math.floor(Math.sqrt(v)));
  const circle = (it: Item) => {
    const cx = first(it.x) + 1, cy = first(it.y) + 1;
    const out = div(it.h * 3 + 1, 2), inner = out - 2;
    for (let y = cy - out; y <= cy + out; y++) {
      const d = y - cy;
      const a = isqrt(out * out + out - d * d);
      const b = Math.abs(d) <= inner ? isqrt(inner * inner + inner - d * d) : -1;
      fill(cx - a, y, cx - b, y + 1, it.c);
      fill(cx + b + 1, y, cx + a + 1, y + 1, it.c);
      if (b < 0) fill(cx, y, cx + 1, y + 1, it.c);
    }
  };

  const fullText = (x: number, baseline: number, font: number, chars: Iterable<number>, c: Rgba) => {
    for (const ch of chars) {
      glyph(font, ch, x, baseline - 1, c, 0, H, W);
      x += advanceOf(font, ch);
    }
  };

  /* Drawn by a function on the radio, which isn't sent */
  const paint = (it: Item, next: Item | undefined) => {
    if (it.h !== 13) {
      // The spectrum's waterfall, or a picture received: far too much for the link
      fill(0, it.y, W, it.y + it.h, [20, 20, 20, 255]);
      if (it.h > 20) fullText(12, it.y + (it.h >> 1) + 4, 10, Array.from("Shown on the radio only", (ch) => ch.charCodeAt(0)), MARK);
      return;
    }
    // The meter: the S-level after it has the dots' colour, "S0" for none lit
    const dotsOf = (dbm: number) => Math.min(Math.max(div(dbm + 128, 3), 0), DOTS);
    const y = it.y + 3;
    const level = next?.type === FULL_TEXT ? String.fromCharCode(...next.text) : "S0";
    const lit = level === "S0" || extras.rssi === undefined ? 0 : dotsOf(extras.rssi);
    for (let i = 0; i < DOTS; i++) {
      const c = i < lit ? next!.c : UNLIT;
      fill(DOT_LEFT + i * DOT_PITCH + 1, y, DOT_LEFT + i * DOT_PITCH + 6, y + 7, c);
      fill(DOT_LEFT + i * DOT_PITCH, y + 1, DOT_LEFT + i * DOT_PITCH + 7, y + 6, c);
    }
    const mark = extras.squelch ? dotsOf(-127 + div(extras.squelch * 66, 15)) : 0;
    if (mark) fill(DOT_LEFT + mark * DOT_PITCH - 2, y - 3, DOT_LEFT + mark * DOT_PITCH - 1, y + 10, MARK);
  };

  items.forEach((it, i) => {
    if (it.type === RECT || it.type === PIXELS) {
      const x0 = first(it.x), x1 = after(it.x + it.w - 1), y0 = first(it.y), y1 = after(it.y + it.h - 1);
      if (it.fill || it.w < 3 || it.h < 3) fill(x0, y0, x1, y1, it.c);
      else {
        fill(x0, y0, x1, y0 + 2, it.c);
        fill(x0, y1 - 2, x1, y1, it.c);
        fill(x0, y0 + 2, x0 + 2, y1 - 2, it.c);
        fill(x1 - 2, y0 + 2, x1, y1 - 2, it.c);
      }
    } else if (it.type === LINE) line(it);
    else if (it.type === CIRCLE) circle(it);
    else if (it.type === TEXT) text(it);
    else if (it.type === FULL_RECT) fill(it.x, it.y, it.x + it.w, it.y + it.h, it.c);
    else if (it.type === FULL_TEXT) fullText(it.x, it.y, it.font, it.text, it.c);
    else paint(it, items[i + 1]);
  });
  return px;
}

/** For a canvas; null if the list doesn't read */
export function rasterizeScaledRgba(list: Uint8Array, extras?: ScaledExtras): Uint8ClampedArray<ArrayBuffer> | null {
  const items = parseScaledList(list);
  if (!items) return null;
  const px = rasterizeScaled(items, extras);
  const out = new Uint8ClampedArray(px.length * 4);
  px.forEach((c, i) => {
    const r = c >> 11, g = (c >> 5) & 63, b = c & 31;
    out[4 * i] = (r << 3) | (r >> 2);
    out[4 * i + 1] = (g << 2) | (g >> 4);
    out[4 * i + 2] = (b << 3) | (b >> 2);
    out[4 * i + 3] = 255;
  });
  return out;
}
