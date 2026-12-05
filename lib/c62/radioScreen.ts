// The C62's main screen, drawn as the radio draws it: 160 x 128 pixels, its
// own bitmap fonts (radioFonts.ts), the positions and colours of Super62's
// ui_main.c and ui_modes.c. Fed from the PC link's status, info and settings
// packets (pclink_c62.c); what the link doesn't carry is left out.

import { RADIO_FONTS } from "./radioFonts";

export const SCREEN_W = 160;
export const SCREEN_H = 128;

type Color = readonly [number, number, number];
type FontKey = keyof typeof RADIO_FONTS;
type Align = "left" | "center" | "right";
type Fields = Record<string, string>;

/* The firmware's colours */
const WHITE: Color = [255, 255, 255];
const BLACK: Color = [0, 0, 0];
const YELLOW: Color = [250, 180, 19]; // yellow_fab413
const GROUP: Color = [90, 200, 255];
const PLACE: Color = [110, 220, 110];
const VOICE: Color = [60, 255, 120];
const TALK: Color = [255, 191, 0];
const MUTED: Color = [150, 150, 150];
const WARN: Color = [255, 150, 30];
const SDS_TEXT: Color = [255, 230, 140];
const TX: Color = [240, 60, 50];
const TRACK: Color = [45, 45, 45];
const ALARM_TRACK: Color = [120, 0, 0];
const ALARM_RED: Color = [170, 0, 0];
const GOOD: Color = [60, 230, 90];
const FAIR: Color = [250, 200, 40];
const POOR: Color = [240, 60, 50];

/* The layout of the 128-line screens (ui.c _ui_calculateLayout()) */
const PAD = 4;
const TOP_H = 16;
const TOP_Y = 13;
const LINE1 = 37;
const LINE2 = 57;
const LINE3 = 77;
const LINE4 = 97;
const METER_X = PAD;
const METER_W = SCREEN_W - 2 * PAD;
const METER_H = 23;
const METER_Y = SCREEN_H - METER_H - 4;

/* Font sizes, as fontSize_t orders them */
const SIZE: Record<FontKey, number> = { tomThumb: 5, u6: 6, u8: 8, u9: 9, u10: 10, u12: 12, u16: 16, sym5: 5, sym6: 6, sym8: 8 };
const BIG_FONTS: FontKey[] = ["u16", "u12", "u10", "u8"];

const SYMBOL_CALL_MADE = 35;
const SYMBOL_CALL_RECEIVED = 36;
const SYMBOL_LOCK = 40;

const bitmaps = new Map<FontKey, Uint8Array>();
function bitmapOf(f: FontKey) {
  let b = bitmaps.get(f);
  if (!b) {
    const s = atob(RADIO_FONTS[f].bitmap);
    b = Uint8Array.from(s, (c) => c.charCodeAt(0));
    bitmaps.set(f, b);
  }
  return b;
}

/** bitmapOffset, width, height, xAdvance, xOffset, yOffset, or null */
function glyph(f: FontKey, code: number) {
  const font = RADIO_FONTS[f];
  if (code < font.first || code > font.last) return null;
  const i = (code - font.first) * 6;
  return font.glyphs.slice(i, i + 6);
}

/** Pixels, and the drawing calls of graphics.c */
export class Gfx {
  readonly data = new Uint8ClampedArray(SCREEN_W * SCREEN_H * 4);

  clear(c: Color = BLACK) {
    for (let i = 0; i < SCREEN_W * SCREEN_H; i++) {
      this.data[i * 4] = c[0];
      this.data[i * 4 + 1] = c[1];
      this.data[i * 4 + 2] = c[2];
      this.data[i * 4 + 3] = 255;
    }
  }

  px(x: number, y: number, c: Color) {
    if (x < 0 || y < 0 || x >= SCREEN_W || y >= SCREEN_H) return;
    const i = ((y | 0) * SCREEN_W + (x | 0)) * 4;
    this.data[i] = c[0];
    this.data[i + 1] = c[1];
    this.data[i + 2] = c[2];
  }

  rect(x: number, y: number, w: number, h: number, c: Color, fill = true) {
    if (w <= 0 || h <= 0) return;
    const xMax = Math.min(x + w - 1, SCREEN_W - 1);
    const yMax = Math.min(y + h - 1, SCREEN_H - 1);
    for (let yy = y; yy <= yMax; yy++)
      for (let xx = x; xx <= xMax; xx++)
        if (fill || yy === y || yy === yMax || xx === x || xx === xMax) this.px(xx, yy, c);
  }

  /** gfx_drawLine(): Bresenham, as the firmware steps it */
  line(x0: number, y0: number, x1: number, y1: number, c: Color) {
    const steep = Math.abs(y1 - y0) > Math.abs(x1 - x0);
    if (steep) [x0, y0, x1, y1] = [y0, x0, y1, x1];
    if (x0 > x1) [x0, x1, y0, y1] = [x1, x0, y1, y0];
    const dx = x1 - x0;
    const dy = Math.abs(y1 - y0);
    let err = dx >> 1;
    const ystep = y0 < y1 ? 1 : -1;
    for (; x0 <= x1; x0++) {
      if (steep) this.px(y0, x0, c);
      else this.px(x0, y0, c);
      err -= dy;
      if (err < 0) {
        y0 += ystep;
        err += dx;
      }
    }
  }

  /** Text width: the glyphs' advances */
  width(f: FontKey, text: string) {
    let w = 0;
    for (const ch of text) w += glyph(f, ch.charCodeAt(0))?.[3] ?? 0;
    return w;
  }

  /** gfx_getFontHeight(): the height of '|' */
  height(f: FontKey) {
    return glyph(f, 124)?.[2] ?? 0;
  }

  /** gfx_print(): from the baseline at y; centred and right on the screen width */
  print(x: number, y: number, f: FontKey, align: Align, c: Color, text: string) {
    const font = RADIO_FONTS[f];
    let line = 0;
    for (const ch of text) {
      const adv = glyph(f, ch.charCodeAt(0))?.[3] ?? 0;
      if (line + adv <= SCREEN_W) line += adv;
      else break;
    }
    const reset = align === "left" ? x : align === "center" ? Math.floor((SCREEN_W - line) / 2) : SCREEN_W - line - x;
    let cx = reset;
    let cy = y;
    const bm = bitmapOf(f);
    for (const ch of text) {
      const g = glyph(f, ch.charCodeAt(0));
      if (!g) continue;
      const [bo0, w, h, xa, xo, yo] = g;
      if (cx + xa > SCREEN_W) {
        cx = reset;
        cy += font.yAdvance;
      }
      let bo = bo0;
      let bits = 0;
      let bit = 0;
      for (let yy = 0; yy < h; yy++)
        for (let xx = 0; xx < w; xx++) {
          if (!(bit++ & 7)) bits = bm[bo++];
          if (bits & 0x80) this.px(cx + xo + xx, cy + yo + yy, c);
          bits = (bits << 1) & 0xff;
        }
      cx += xa;
    }
  }

  symbol(x: number, y: number, code: number, c: Color) {
    this.print(x, y, "sym8", "left", c, String.fromCharCode(code));
  }
}

/* ---------- helpers of the firmware ---------- */

const n = (v: string | undefined) => (v === undefined || v === "" ? 0 : Number(v));
const pad = (v: number, w: number) => String(v).padStart(w, "0");

/** rssiToSlevel() */
export function rssiToSlevel(rssi: number) {
  if (rssi >= -53) return 11;
  if (rssi < -121) return 0;
  if (rssi >= -73) return Math.floor((163 + rssi) / 10);
  return Math.floor((127 + rssi) / 6);
}

const traffic = (v: number, good: number, fair: number) => (v >= good ? GOOD : v >= fair ? FAIR : POOR);
const mhz5 = (hz: number) => `${Math.floor(hz / 1e6)}.${pad(Math.floor((hz % 1e6) / 10), 5)}`;
const duration = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${pad(s % 60, 2)}`;
};
const age = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m` : `${Math.floor(s / 3600)}h`;
};

/** _ui_tetraFit(): prefix name suffix, the name shortened until it fits */
function fit(g: Gfx, f: FontKey, width: number, prefix: string, name: string, suffix: string) {
  let k = name.length;
  for (;;) {
    const out = prefix + name.slice(0, k) + suffix;
    if (k === 0 || g.width(f, out) <= width) return out;
    k--;
    while (k > 0 && name[k - 1] === " ") k--;
  }
}

/** _ui_mdFit(): cut letters off the end until it fits */
function cut(g: Gfx, f: FontKey, text: string, width: number) {
  let t = text;
  while (t.length > 0 && g.width(f, t) > width) t = t.slice(0, -1);
  return t;
}

/** scrollTextPeek() at a position that moves every tickMs */
function scroll(text: string, window: number, now: number, tickMs: number) {
  if (text.length <= window) return text;
  const maxPos = text.length - window;
  const total = 5 + maxPos + 1 + 5;
  const p = Math.floor(now / tickMs) % total;
  const at = p < 5 ? 0 : p <= 5 + maxPos ? p - 5 : maxPos;
  return text.slice(at, at + window);
}

/* ---------- the top bar ---------- */

function batteryIcon(g: Gfx, right: number, charge: number) {
  const w = 20, h = 10;
  const x = right - 2 - w, y = (TOP_H - h) >> 1;
  g.rect(x, y, w, h, WHITE, false);
  g.rect(x + w, y + 3, 2, 4, WHITE);
  let fw = Math.floor(((w - 4) * charge + 50) / 100);
  if (charge > 0 && fw === 0) fw = 1;
  g.rect(x + 2, y + 2, fw, h - 4, charge < 20 ? TX : WHITE);
  return x;
}

/** The percentage, in the small font of the filter beside it, on its line */
function batteryPercent(g: Gfx, right: number, charge: number) {
  const text = `${charge}%`;
  const x = right - g.width("u6", text);
  g.print(x, TOP_Y - 2, "u6", "left", charge < 20 ? TX : WHITE, text);
  return x;
}

/** _ui_drawBatteryPercent(): the percentage inside a wide battery */
function batteryPercentIcon(g: Gfx, right: number, charge: number) {
  const w = 32, h = 12;
  const x = right - 2 - w, y = (TOP_H - h) >> 1;
  g.rect(x, y, w, h, WHITE, false);
  for (const [cx, cy] of [[x, y], [x + w - 1, y], [x + w - 1, y + h - 1], [x, y + h - 1]]) g.px(cx, cy, BLACK);
  g.rect(x + w, y + 4, 2, 4, WHITE);
  const fill: Color = charge < 20 ? [240, 60, 50] : charge < 50 ? [250, 190, 30] : [60, 220, 90];
  let fw = Math.floor(((w - 4) * charge + 50) / 100);
  if (charge > 0 && fw === 0) fw = 1;
  g.rect(x + 2, y + 2, fw, h - 4, fill);
  const text = String(charge);
  const tx = x + ((w - g.width("u6", text)) >> 1) + 1;
  const ty = y + h - 3;
  for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) g.print(tx + dx, ty + dy, "u6", "left", BLACK, text);
  g.print(tx, ty, "u6", "left", WHITE, text);
  return x;
}

/** _ui_drawMainTop(): the battery, and the T mode's filter or hold */
function drawTop(g: Gfx, d: ScreenData) {
  const charge = Math.min(100, n(d.inf.bat));
  let right = SCREEN_W - PAD;
  switch (n(d.set?.bat)) {
    case 1:
      right = batteryIcon(g, right, charge);
      break;
    case 2:
      right = batteryPercent(g, right, charge);
      break;
    case 3:
      right = batteryPercentIcon(g, right, charge);
      break;
    default:
      right = batteryPercent(g, right, charge);
      right = batteryIcon(g, right - 3, charge);
  }
  if (d.st.m !== "T") return;
  let prefix: string | null = null;
  let name = "";
  let color = YELLOW;
  if (d.inf.hold) {
    prefix = "Hold ";
    name = d.inf.holdn || d.inf.hold;
  } else if (d.inf.flt !== undefined) {
    prefix = "TG ";
    name = d.inf.flt;
    if (d.inf.flti === "0") color = WHITE;
  }
  if (prefix === null) return;
  // _ui_tetraTopText(): centred, moved only as far as the battery needs
  const left = PAD;
  const room = right > left + 4 ? right - left - 4 : 0;
  let text = fit(g, "u6", room, prefix, name, "");
  if (text.length < prefix.length + name.length) text = fit(g, "u6", room, "", name, "");
  const w = g.width("u6", text);
  let x = Math.floor((SCREEN_W - w) / 2);
  if (x + w > right - 5) x = right - 5 - w;
  if (x < left + 2) x = left + 2;
  g.print(x, TOP_Y - 2, "u6", "left", color, text);
}

/* ---------- meters ---------- */

function meterBar(g: Gfx, x: number, y: number, w: number, h: number, labelW: number, label: string, value: number, max: number, c: Color, track = TRACK, labelColor = MUTED) {
  g.print(x, y + h, "tomThumb", "left", labelColor, label);
  g.rect(x + labelW, y, w - labelW, h, track);
  const v = Math.max(0, Math.min(value, max));
  if (v) g.rect(x + labelW, y, Math.floor(((w - labelW) * v) / max), h, c);
}

/** _ui_mdMeter() without the volume bar (the C62 doesn't read its knob) */
function meter(g: Gfx, l1: string, v1: number, m1: number, c1: Color, mark: number, l2: string, v2: number, m2: number, c2: Color, alarm = false) {
  const labelW = g.width("tomThumb", "VOL") + 4;
  const bar = (METER_H - 3) >> 1;
  const track = alarm ? ALARM_TRACK : TRACK;
  const label = alarm ? WHITE : MUTED;
  let y = METER_Y;
  meterBar(g, METER_X, y, METER_W, bar, labelW, l1, v1, m1, c1, track, label);
  if (mark > 0 && mark <= m1) {
    const x = METER_X + labelW + Math.floor(((METER_W - labelW - 1) * mark) / m1);
    g.line(x, y - 1, x, y + bar, YELLOW);
    g.line(x + 1, y - 1, x + 1, y + bar, YELLOW);
  }
  y += bar + 3;
  meterBar(g, METER_X, y, METER_W, bar, labelW, l2, v2, m2, c2, track, label);
}

/* ---------- lines of the FM, M17, DMR and NXDN screens (ui_modes.c) ---------- */

const BIG_Y = LINE3 - 6;
const SMALL_Y = LINE4 - 3;

/** _ui_mdBigLine(): the largest font that fits, a smaller one made bold */
function bigLine(g: Gfx, y: number, largest: FontKey, margin: number, prefix: string | null, cp: Color, text: string, ct: Color) {
  const room = SCREEN_W - 2 * (PAD + margin);
  let font: FontKey = "u8";
  let wp = 0, wt = 0, bold = 0;
  let fitted = text;
  for (const f of BIG_FONTS) {
    if (SIZE[f] > SIZE[largest]) continue;
    font = f;
    bold = SIZE[f] < SIZE[largest] ? 1 : 0;
    wp = prefix !== null ? g.width(f, prefix) : 0;
    wt = g.width(f, fitted) + bold;
    if (wp + wt <= room) break;
  }
  if (wp + wt > room) {
    fitted = cut(g, font, fitted, room - wp - bold);
    wt = g.width(font, fitted) + bold;
  }
  const x = Math.max(0, Math.floor((SCREEN_W - wp - wt) / 2));
  if (prefix !== null) g.print(x, y, font, "left", cp, prefix);
  const tx = x + wp;
  g.print(tx, y, font, "left", ct, fitted);
  if (bold)
    for (let dy = 0; dy <= 1; dy++)
      for (let dx = 0; dx < 2; dx++) if (dx || dy) g.print(tx + dx, y + dy, font, "left", ct, fitted);
}

/** _ui_mdPieces(): pieces centred, two spaces apart */
function pieces(g: Gfx, y: number, f: FontKey, p: [string, Color][]) {
  const gap = g.width(f, "  ");
  const total = p.reduce((s, [t], i) => s + g.width(f, t) + (i > 0 ? gap : 0), 0);
  let x = Math.max(0, Math.floor((SCREEN_W - total) / 2));
  p.forEach(([t, c], i) => {
    if (i > 0) x += gap;
    g.print(x, y, f, "left", c, t);
    x += g.width(f, t);
  });
}

/** _ui_mdBigFreq(): MHz with 3 decimals large, the 10 Hz digits smaller */
function bigFreq(g: Gfx, y: number, hz: number, c: Color) {
  const big = `${Math.floor(hz / 1e6)}.${pad(Math.floor((hz % 1e6) / 1000), 3)}`;
  const small = pad(Math.floor((hz % 1000) / 10), 2);
  const wb = g.width("u16", big);
  const ws = g.width("u10", small);
  const x = Math.max(0, Math.floor((SCREEN_W - wb - ws - 2) / 2));
  g.print(x, y, "u16", "left", c, big);
  g.print(x + wb + 2, y, "u10", "left", c, small);
}

/** _ui_mdSmallLine(): a frequency at its end has its last 2 digits smaller */
function smallLine(g: Gfx, y: number, c: Color, text: string) {
  const len = text.length;
  const isFreq = len >= 9 && text[len - 6] === "." && /^\d{5}$/.test(text.slice(len - 5));
  if (!isFreq) {
    g.print(0, y, "u8", "center", c, text);
    return;
  }
  const head = text.slice(0, len - 2);
  const wh = g.width("u8", head);
  const wt = g.width("u6", text.slice(len - 2));
  const x = Math.max(0, Math.floor((SCREEN_W - wh - wt - 1) / 2));
  g.print(x, y, "u8", "left", c, head);
  g.print(x + wh + 1, y, "u6", "left", c, text.slice(len - 2));
}

function power(st: Fields) {
  const mw = n(st.pw);
  if (st.ro === "1") return "RX only";
  return mw % 1000 === 0 ? `${mw / 1000}W` : `${Math.floor(mw / 1000)}.${Math.floor((mw % 1000) / 100)}W`;
}

function stepText(st: Fields) {
  const step = n(st.st);
  return step % 1000 === 0 ? `VFO  step ${step / 1000}k` : `VFO  step ${Math.floor(step / 1000)}.${pad(Math.floor((step % 1000) / 10), 2)}k`;
}

/** _ui_drawFmMain() */
function drawFm(g: Gfx, d: ScreenData) {
  const st = d.st;
  const tx = st.tx === "1";
  const rx = !tx && st.rx === "1";
  const color = tx ? TX : rx ? VOICE : WHITE;
  const memory = st.vm === "1";
  const rxHz = n(st.f);
  const txHz = n(st.txf) || rxHz;

  // Line 1: width, tones, shift, power
  const p: [string, Color][] = [[st.bw === "125" ? "12.5k" : "25k", MUTED]];
  const tte = st.tte === "1", rte = st.rte === "1";
  const same = st.tt === st.rt;
  const tone = tte && rte && same ? `${st.tdcs === "1" ? "" : "TSQ "}${st.tt}` : tte && rte ? `T${st.tt} R${st.rt}` : tte ? `T ${st.tt}` : rte ? `R ${st.rt}` : "";
  if (tone) p.push([tone, GROUP]);
  const shift = txHz - rxHz;
  if (shift !== 0) {
    const a = Math.abs(shift);
    const sign = shift < 0 ? "-" : "+";
    p.push([a >= 1e6 ? `${sign}${Math.floor(a / 1e6)}.${Math.floor((a % 1e6) / 1e5)}M` : `${sign}${Math.floor(a / 1000)}k`, YELLOW]);
  }
  p.push([power(st), MUTED]);
  pieces(g, LINE1 + 2, "u6", p);
  if (n(d.set?.vox) !== 0) g.print(PAD, TOP_Y, "u8", "left", YELLOW, "VOX ");

  const freq = mhz5(tx ? txHz : rxHz);
  let text: string;
  if (memory) {
    bigLine(g, BIG_Y, "u16", 0, null, color, st.ch || "", color);
    text = `Ch ${st.cn ?? ""}  ${freq}`;
  } else {
    bigFreq(g, BIG_Y, tx ? txHz : rxHz, color);
    text = txHz !== rxHz ? `${tx ? "RX" : "TX"} ${mhz5(tx ? rxHz : txHz)}` : stepText(st);
  }
  const slevel = rssiToSlevel(n(st.r));
  if (tx && memory) text = `TX ${freq}`;
  else if (tx) text = "Transmitting";
  else if (rx) text = `Receiving  S${slevel}`;
  smallLine(g, SMALL_Y, tx ? TX : rx ? VOICE : MUTED, text);

  const sql = n(d.set?.sql);
  const mark = sql === 0 ? 0 : rssiToSlevel(-127 + Math.floor((sql * 66) / 15));
  if (tx) meter(g, "SIG", slevel, 11, traffic(slevel, 7, 4), mark, "MIC", 0, 255, TX);
  else meter(g, "SIG", slevel, 11, rx ? VOICE : traffic(slevel, 7, 4), mark, "SQL", sql, 15, YELLOW);
}

/** _ui_drawM17Main() */
function drawM17(g: Gfx, d: ScreenData) {
  const st = d.st;
  const tx = st.tx === "1";
  const call = !tx && !!st.src;
  const memory = st.vm === "1";
  const dst = st.m17d || "ALL";
  pieces(g, LINE1 + 2, "u6", [
    ["M17", WHITE],
    [`CAN ${n(d.set?.can)}`, MUTED],
    [`to ${dst}`, GROUP],
    [power(st), MUTED],
  ]);
  const hz = tx ? n(st.txf) || n(st.f) : n(st.f);
  const freq = mhz5(hz);
  const slevel = rssiToSlevel(n(st.r));
  let text: string;
  let smallColor = MUTED;
  if (call) {
    bigLine(g, BIG_Y, "u16", 0, null, VOICE, st.src, VOICE);
    smallColor = VOICE;
    if (st.mt) {
      text = scroll(st.mt, 21, d.now, 150);
      smallColor = GROUP;
    } else if (st.lk) text = `to ${st.dst ?? ""} via ${st.lk}`;
    else if (st.rf) text = `to ${st.dst ?? ""}  ${st.rf}`;
    else text = `to ${st.dst ?? ""}  S${slevel}`;
  } else {
    const color = tx ? TX : WHITE;
    if (memory) {
      bigLine(g, BIG_Y, "u16", 0, null, color, st.ch || "", color);
      text = `Ch ${st.cn ?? ""}  ${freq}`;
    } else {
      bigFreq(g, BIG_Y, hz, color);
      text = stepText(st);
    }
    if (tx) {
      text = `TX to ${dst}`;
      smallColor = TX;
    }
  }
  smallLine(g, SMALL_Y, smallColor, cut(g, "u8", text, SCREEN_W - 2 * PAD));
  meter(g, "SIG", slevel, 11, call ? VOICE : traffic(slevel, 7, 4), 0, "MIC", 0, 255, tx ? TX : MUTED);
}

/** The four call lines, a little apart on a 128-line screen */
const CALL_L1 = LINE1 + 3;
const CALL_L2 = LINE2 + 1;
const CALL_L3 = LINE3 - 1;
const CALL_L4 = LINE4 - 3;

/** The line 1 of the DMR and NXDN screens with no call: what was heard last */
function heardLine(g: Gfx, d: ScreenData, mode: string, extra: [string, Color][]) {
  const p: [string, Color][] = [[mode, MUTED]];
  if (d.lastHeard) {
    p.push([d.lastHeard.name, GROUP]);
    p.push([`${age(d.now - d.lastHeard.at)} ago`, MUTED]);
  }
  p.push(...extra);
  // Too wide: "ago" goes, then the mode, then the colour code
  for (let step = 0; step < 3; step++) {
    const gap = g.width("u6", "  ");
    const total = p.reduce((s, [t], i) => s + g.width("u6", t) + (i > 0 ? gap : 0), 0);
    if (total <= SCREEN_W - 2 * PAD) break;
    if (step === 0) p.forEach((piece) => (piece[0] = piece[0].replace(" ago", "")));
    else if (step === 1 && p.length > 1) p.shift();
    else if (step === 2 && p.length > 1 && /^(CC|RAN)/.test(p[p.length - 1][0])) p.pop();
  }
  pieces(g, LINE1 + 2, "u6", p);
}

/** The call taking over the DMR or NXDN screen */
function drawDigitalCall(g: Gfx, d: ScreenData, line3: string) {
  const st = d.st;
  const ids = !!st.dst;
  const emergency = ids && st.emg === "1";
  const dstColor = emergency ? TX : GROUP;
  g.symbol(PAD, CALL_L1 - ((g.height("u12") - g.height("u8")) >> 1), SYMBOL_CALL_RECEIVED, dstColor);
  const dst = ids ? `${st.g === "0" ? "To" : "TG"} ${st.dstn || st.dst}` : "Voice";
  bigLine(g, CALL_L1, "u12", g.height("u8") + 2, null, dstColor, dst, dstColor);
  g.symbol(PAD, CALL_L2, SYMBOL_CALL_MADE, WHITE);
  if (st.src) g.print(0, CALL_L2, "u8", "center", WHITE, st.srcn || (st.m === "N" ? `ID ${st.src}` : st.src));
  else g.print(0, CALL_L2, "u8", "center", MUTED, "unknown");
  g.print(0, CALL_L3, "u8", "center", PLACE, line3);
  if (emergency) g.print(0, CALL_L4, "u8", "center", TX, "Emergency");
  else if (st.enc === "1") {
    g.symbol(PAD, CALL_L4, SYMBOL_LOCK, WARN);
    g.print(0, CALL_L4, "u8", "center", WARN, "Encrypted");
  } else if (st.call === "1") g.print(0, CALL_L4, "u8", "center", TALK, `Voice ${duration(n(st.ca) + d.stAge)}`);
  else g.print(0, CALL_L4, "u8", "center", MUTED, "Ended");
}

function digitalMeter(g: Gfx, st: Fields) {
  const slevel = n(st.sl);
  const dec = n(st.dec);
  meter(g, "SIG", slevel, 11, traffic(slevel, 7, 4), 0, "DEC", dec, 255, traffic(dec, 170, 90));
}

/** _ui_drawDmrMain() */
function drawDmr(g: Gfx, d: ScreenData) {
  const st = d.st;
  const memory = st.vm === "1";
  if (st.tx === "1") {
    // _ui_drawDmrTx(): who is called, as whom, and for how long
    const tg = n(d.set?.dtxtg);
    g.symbol(PAD, CALL_L1 - ((g.height("u12") - g.height("u8")) >> 1), SYMBOL_CALL_MADE, TX);
    bigLine(g, CALL_L1, "u12", g.height("u8") + 2, null, TX, `TG ${tg || "-"}`, TX);
    g.print(0, CALL_L2, "u8", "center", WHITE, `from ${n(d.set?.dtxid) || "-"}`);
    const cc = n(d.set?.dtxcc);
    g.print(0, CALL_L3, "u8", "center", PLACE, `${memory ? st.ch || "" : mhz5(n(st.f))}  CC ${cc ? (cc - 1) & 15 : 1}`);
    g.print(0, CALL_L4, "u8", "center", TX, "Transmitting");
    meter(g, "PWR", 0, 50, TX, 0, "MIC", 0, 255, TX);
    return;
  }
  // The filters, top left, yellow while they hide calls
  const slots = n(d.set?.slot), cc = n(d.set?.cc);
  if (slots || cc) g.print(PAD, TOP_Y - 2, "u6", "left", YELLOW, [slots ? `TS${slots}` : "", cc ? `CC${cc - 1}` : ""].filter(Boolean).join(" "));

  if (st.shw === "1") {
    const slot = st.slot === "1" ? "TS1" : st.slot === "2" ? "TS2" : "Simplex";
    drawDigitalCall(g, d, `${slot}  CC ${st.ccc ?? st.cc ?? ""}${st.late === "1" ? "  late" : ""}`);
    digitalMeter(g, st);
    return;
  }
  const locked = st.lock === "1";
  const extra: [string, Color][] = [];
  if (!d.lastHeard && locked) extra.push([st.bs === "1" ? "Repeater idle" : "Simplex", MUTED]);
  if (locked && st.cc !== undefined) extra.push([`CC ${st.cc}`, PLACE]);
  heardLine(g, d, "DMR", extra);
  const hz = n(st.f);
  if (memory) bigLine(g, BIG_Y, "u16", 0, null, WHITE, st.ch || "", WHITE);
  else bigFreq(g, BIG_Y, hz, WHITE);
  if (memory) smallLine(g, SMALL_Y, MUTED, `Ch ${st.cn ?? ""}  ${mhz5(hz)}`);
  else if (!locked) g.print(0, SMALL_Y, "u8", "center", MUTED, "listening");
  else if (st.bs === "1")
    pieces(g, SMALL_Y, "u8", [1, 2].map((t): [string, Color] => {
      const on = st[`ts${t}`] === "1";
      return [`TS${t} ${on ? "call" : "idle"}`, on ? TALK : MUTED];
    }));
  digitalMeter(g, st);
}

/** _ui_drawNxdnMain() */
function drawNxdn(g: Gfx, d: ScreenData) {
  const st = d.st;
  const memory = st.vm === "1";
  if (st.shw === "1") {
    const ran = st.cran !== undefined ? `NXDN  RAN ${st.cran}` : "NXDN";
    // Followed from a control channel: the traffic channel
    if (st.fol) drawDigitalCall(g, d, `RAN ${st.cran ?? 0}  ${mhz5(n(st.fol))}`);
    else drawDigitalCall(g, d, `${ran}${st.late === "1" ? "  late" : ""}`);
    digitalMeter(g, st);
    return;
  }
  const locked = st.lock === "1";
  const extra: [string, Color][] = [];
  if (!d.lastHeard && locked) extra.push(["Carrier", MUTED]);
  if (locked && st.ran !== undefined) extra.push([`RAN ${st.ran}`, PLACE]);
  heardLine(g, d, st.cch === "1" ? "NXDN CC" : "NXDN", extra);
  const hz = n(st.f);
  if (memory) bigLine(g, BIG_Y, "u16", 0, null, WHITE, st.ch || "", WHITE);
  else bigFreq(g, BIG_Y, hz, WHITE);
  if (memory) smallLine(g, SMALL_Y, MUTED, `Ch ${st.cn ?? ""}  ${mhz5(hz)}`);
  else if (!locked) g.print(0, SMALL_Y, "u8", "center", MUTED, "listening");
  digitalMeter(g, st);
}

/* ---------- TETRA (ui_main.c) ---------- */

const TOWER = [
  ".#.........#.",
  "#..#.....#..#",
  "#.#..###..#.#",
  "#.#..###..#.#",
  "#..#..#..#..#",
  ".#....#....#.",
  ".....#.#.....",
  ".....#.#.....",
  "....#####....",
  "....#...#....",
  "...#.....#...",
  "...#.....#...",
  "..#.......#..",
];

function tower(g: Gfx, x: number, y: number, c: Color) {
  TOWER.forEach((row, r) => [...row].forEach((ch, col) => ch === "#" && g.px(x + col, y - TOWER.length + 1 + r, c)));
}

function speaker(g: Gfx, x: number, y: number, c: Color) {
  const cy = y - (g.height("u8") >> 1);
  g.rect(x, cy - 2, 3, 5, c);
  for (let i = 0; i < 4; i++) g.line(x + 3 + i, cy - 2 - i, x + 3 + i, cy + 2 + i, c);
  for (let w = 0; w < 2; w++) {
    const wx = x + 9 + 3 * w;
    const r = 2 + 2 * w;
    g.line(wx, cy - r, wx, cy + r, c);
    g.px(wx - 1, cy - r - 1, c);
    g.px(wx - 1, cy + r + 1, c);
  }
}

/** _ui_tetraDrawArrow(): a right arrow, as a letter of the given height */
function arrow(g: Gfx, x: number, y: number, height: number, c: Color) {
  const size = Math.floor((height * 2) / 3);
  const half = size >> 1;
  const mid = y - Math.floor((height * 2) / 5);
  for (let t = -1; t <= 1; t++) {
    g.line(x, mid + t, x + size, mid + t, c);
    g.line(x + size - half + t, mid - half, x + size + t, mid, c);
    g.line(x + size - half + t, mid + half, x + size + t, mid, c);
  }
}

/** _ui_tetraBigLine(): a prefix (or an arrow for null) and the text, largest font that fits */
function tetraBigLine(g: Gfx, y: number, largest: FontKey, prefix: string | null, cp: Color, text: string, ct: Color) {
  const room = SCREEN_W - 2 * (PAD + g.height("u8") + 2);
  let font: FontKey = "u8";
  let wp = 0, wt = 0, height = 0;
  for (const f of BIG_FONTS) {
    if (SIZE[f] > SIZE[largest]) continue;
    font = f;
    height = g.height(f);
    wp = prefix !== null ? g.width(f, prefix) : Math.floor((height * 2) / 3) + 2 + g.width(f, " ");
    wt = g.width(f, text);
    if (wp + wt <= room) break;
  }
  const x = Math.max(0, Math.floor((SCREEN_W - wp - wt) / 2));
  if (prefix !== null) g.print(x, y, font, "left", cp, prefix);
  else arrow(g, x, y, height, cp);
  g.print(x + wp, y, font, "left", ct, text);
}

function drawTetra(g: Gfx, d: ScreenData, alarm: boolean) {
  const st = d.st, inf = d.inf;
  const col = (c: Color) => (alarm ? WHITE : c);
  const sync = st.sync === "1";
  const callShown = sync && st.call === "1";
  const where = inf.dl ? inf.dln || `LA ${inf.la ?? ""}` : `${st.mcc ?? 0}-${st.mnc ?? 0}`;

  if (callShown) {
    g.symbol(PAD, CALL_L1 - ((g.height("u12") - g.height("u8")) >> 1), SYMBOL_CALL_RECEIVED, col(GROUP));
    const prefix = st.g === "1" ? "G " : "";
    const dst = st.dst ? st.dstn || `${prefix}${st.dst}` : `${prefix}-`;
    tetraBigLine(g, CALL_L1, "u12", "", col(GROUP), dst, col(GROUP));
    g.symbol(PAD, CALL_L2, SYMBOL_CALL_MADE, col(WHITE));
    if (st.src) g.print(0, CALL_L2, "u8", "center", col(WHITE), st.srcn || st.src);
    else g.print(0, CALL_L2, "u8", "center", col(MUTED), "unknown");
    tower(g, PAD, CALL_L3, col(PLACE));
    const fol = n(inf.fol);
    if (fol) {
      const carrier = ` ${Math.floor(fol / 1e6)}.${pad(Math.floor((fol % 1e6) / 100), 4)}`;
      const left = PAD + g.height("u8") + 4;
      const wc = g.width("u6", carrier);
      const text = fit(g, "u8", SCREEN_W - left - PAD - wc, "", where, "");
      const wt = g.width("u8", text);
      const x = Math.max(left, Math.floor((SCREEN_W - wt - wc) / 2));
      g.print(x, CALL_L3, "u8", "left", col(WHITE), text);
      g.print(x + wt, CALL_L3, "u6", "left", col(MUTED), carrier);
    } else g.print(0, CALL_L3, "u8", "center", col(WHITE), where);
    if (st.enc === "1") {
      g.symbol(PAD, CALL_L4, SYMBOL_LOCK, col(WARN));
      g.print(0, CALL_L4, "u8", "center", col(WARN), "Encrypted");
    } else if (st.voice === "1") {
      speaker(g, PAD, CALL_L4, col(TALK));
      g.print(0, CALL_L4, "u8", "center", col(TALK), duration(n(st.va) + d.stAge));
    } else g.print(0, CALL_L4, "u8", "center", col(MUTED), "Idle");
    return;
  }

  // _ui_drawTetraIdle()
  const memory = st.vm === "1";
  const freq = mhz5(n(st.f));
  const channel = memory && st.cn ? `Ch ${st.cn}  ` : "";
  const width = SCREEN_W - 2 * PAD;
  const searching = inf.srch === "1";
  if (!sync) {
    tetraBigLine(g, BIG_Y, "u16", "T ", MUTED, searching ? "scanning" : "searching", searching ? WARN : MUTED);
    const text = st.ch ? fit(g, "u8", width, "", st.ch, "") : `${channel}${freq}`;
    g.print(0, SMALL_Y, "u8", "center", MUTED, text);
  } else {
    tower(g, PAD, BIG_Y, PLACE);
    if (!inf.dl) {
      tetraBigLine(g, BIG_Y, "u16", "T ", MUTED, `${st.mcc ?? 0}-${st.mnc ?? 0} CC ${inf.cc ?? 0}`, WHITE);
      g.print(0, SMALL_Y, "u8", "center", MUTED, `${channel}${freq}`);
    } else {
      const moved = inf.mv !== undefined && n(inf.mv) + d.infAge < 5000;
      let text: string;
      if (moved) {
        tetraBigLine(g, BIG_Y, "u16", null, VOICE, where, VOICE);
        text = inf.pdl ? fit(g, "u8", width, "from ", inf.pdln || "", "") : `${channel}${freq}`;
      } else {
        tetraBigLine(g, BIG_Y, "u16", "T ", MUTED, where, WHITE);
        text = `${channel}${freq}`;
      }
      if (searching && !moved) g.print(0, SMALL_Y, "u8", "center", WARN, "scanning");
      else {
        g.print(0, SMALL_Y, "u8", "center", MUTED, text);
        if (inf.aenc === "1") g.print(PAD, SMALL_Y, "u8", "right", WARN, "enc");
      }
    }
  }

  // _ui_drawTetraLine1(): the last SDS, else the last call heard, else the figures
  if (inf.sdss && n(inf.sdsa) + d.infAge < 30000) {
    const label = fit(g, "u8", width / 2, "", inf.sdsn || inf.sdss, ":");
    const wl = g.width("u8", label) + g.width("u8", " ");
    g.print(PAD, LINE1, "u8", "left", WHITE, label);
    const room = width - wl;
    const window = Math.max(1, Math.min(31, Math.floor(room / g.width("u8", "0"))));
    const msg = cut(g, "u8", scroll(`${inf.sds ?? ""}   `, window, d.now, 100), room);
    g.print(PAD + wl, LINE1, "u8", "left", SDS_TEXT, msg);
    return;
  }
  if (d.set?.tlast === "0") return;
  if (d.lastHeard) {
    const name = d.lastHeard.name;
    const suffix = ` ${age(d.now - d.lastHeard.at)} ago`;
    const ws = g.width("u8", suffix);
    const wn = g.width("u8", name);
    if (wn + ws <= width) {
      const x = Math.max(0, Math.floor((SCREEN_W - wn - ws) / 2));
      g.print(x, LINE1, "u8", "left", GROUP, name);
      g.print(x + wn, LINE1, "u8", "left", MUTED, suffix);
    } else {
      const room = width - ws;
      const window = Math.max(1, Math.min(23, Math.floor((room * name.length) / wn)));
      g.print(PAD, LINE1, "u8", "left", GROUP, cut(g, "u8", scroll(name, window, d.now, 250), room));
      g.print(PAD + width - ws, LINE1, "u8", "left", MUTED, suffix);
    }
    return;
  }
  const pe = n(inf.pe), cfo = n(inf.cfo), ovr = n(inf.ovr), rsy = n(inf.rsy);
  const sign = cfo >= 0 ? "+" : "";
  const options = [`e${pe}% ${sign}${cfo}Hz o${ovr} r${rsy}`, `e${pe}% ${sign}${cfo} o${ovr} r${rsy}`, `e${pe}% ${sign}${cfo}Hz`, `e${pe}%`];
  const text = options.find((t) => g.width("u8", t) <= width) ?? options[3];
  g.print(0, LINE1, "u8", "center", MUTED, text);
}

/* ---------- the screen ---------- */

export type ScreenData = {
  /** The last status, info and settings packets */
  st: Fields;
  inf: Fields;
  set: Fields | null;
  /** How long ago the status and the info came, ms: their ages run on */
  stAge: number;
  infAge: number;
  now: number;
  /** The last call heard in this mode: who, and when it ended */
  lastHeard: { name: string; at: number } | null;
};

/** _ui_drawMainVFO() and _ui_drawMainMEM() */
export function drawScreen(g: Gfx, d: ScreenData) {
  const alarm = d.st.m === "T" && d.st.sync === "1" && d.st.call === "1" && d.st.alarm === "1";
  g.clear(alarm ? ALARM_RED : BLACK);
  drawTop(g, d);
  switch (d.st.m) {
    case "T": {
      drawTetra(g, d, alarm);
      const slevel = n(d.st.sl);
      const dec = n(d.st.dec);
      meter(g, "SIG", slevel, 11, alarm ? WHITE : traffic(slevel, 7, 4), 0, "DEC", dec, 255, alarm ? WHITE : traffic(dec, 170, 90), alarm);
      break;
    }
    case "D":
      drawDmr(g, d);
      break;
    case "N":
      drawNxdn(g, d);
      break;
    case "M":
      drawM17(g, d);
      break;
    default:
      drawFm(g, d);
  }
}
