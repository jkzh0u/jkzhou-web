// The C62's main screen, drawn as the radio draws it: 160 x 128 pixels, its
// own bitmap fonts (radioFonts.ts), the positions and colours of Super62's
// ui_main.c and ui_modes.c. Fed from the PC link's status, info and settings
// packets (pclink_c62.c); what the link doesn't carry is left out.

import { DPMR_CALLED_DEFAULT, DPMR_OWN_DEFAULT, dpmrIdText, dpmrIsGroup, dpmrTxCode } from "./dpmrId";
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
// Not all in blue: blue is a group call; the last caller and a private call
// lavender, the talkgroup itself white, details (tones, M17 destination) yellow
const HEARD: Color = [200, 150, 255];
const DETAIL: Color = [255, 230, 140];
const PLACE: Color = [110, 220, 110];
const VOICE: Color = [60, 255, 120];
const TALK: Color = [255, 191, 0];
const MUTED: Color = [150, 150, 150];
const WARN: Color = [255, 150, 30];
const SDS_TEXT: Color = [255, 230, 140];
const TX: Color = [240, 60, 50];
const ALARM_RED: Color = [170, 0, 0];

/* The layout of the 128-line screens (ui.c _ui_calculateLayout()) */
const PAD = 4;
const TOP_H = 16;
// The lines sit 4 px lower than on the other radios: the meter went to the
// status bar (CONFIG_UI_STATUS_BAR, top_pad 8)
const LINE1 = 41;
const LINE3 = 81;
const LINE4 = 101;
const FOOTER_H = 12;
const FOOTER_Y = SCREEN_H - FOOTER_H;

/* Font sizes, as fontSize_t orders them */
const SIZE: Record<FontKey, number> = { tomThumb: 5, u6: 6, u8: 8, u9: 9, u10: 10, u12: 12, u16: 16, sym5: 5, sym6: 6, sym8: 8 };
const BIG_FONTS: FontKey[] = ["u16", "u12", "u10", "u8"];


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

/** _ui_scrollFit(): still at the start, a letter every 300 ms, still at the end, again */
function scrollFit(g: Gfx, f: FontKey, text: string, width: number, now: number) {
  const fitted = cut(g, f, text, width);
  const hidden = text.length - fitted.length;
  if (hidden <= 0 || fitted.length === 0) return fitted;
  const period = 2 * 1500 + hidden * 300;
  const t = (now % period) - 1500;
  const start = t <= 0 ? 0 : Math.min(hidden, Math.floor(t / 300));
  return cut(g, f, text.slice(start), width);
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

/* ---------- the status bar and the soft key footer (ui_main.c) ---------- */

type Pill = 0 | 1 | 2 | 3 | 4 | 5 | 6; // idle, RX, call, scan, TX, no TX, busy
type Decode = 0 | 1 | 2 | 3 | 4; // no sync, good, fair, poor, plain (FM)

/** What the body tells the frame while it is drawn, forgotten after each screen */
type Frame = {
  signal: boolean;
  slevel: number;
  decode: Decode;
  pill: Pill;
  note: string;
  noteActive: boolean;
  noteZone?: boolean;
  lock?: boolean;
  green: string | null;
  red: string | null;
  keysSet: boolean;
  centre: string;
  mic: number; // -1: none
};

const newFrame = (): Frame => ({ signal: false, slevel: 0, decode: 0, pill: 0, note: "", noteActive: false, green: null, red: null, keysSet: false, centre: "", mic: -1 });

const BAR_BG: Color = [52, 52, 58];
const BAR_TEXT: Color = [235, 235, 240];
const BAR_EMPTY: Color = [88, 88, 96];
const FOOT_BG: Color = [36, 36, 40];
const FOOT_TEXT: Color = [180, 180, 186];
const KEY_GREEN: Color = [61, 220, 95];
const KEY_RED: Color = [255, 90, 82];
const PILL_BG: Color[] = [[200, 200, 206], [61, 220, 95], [90, 200, 250], [245, 181, 36], [229, 72, 77], [110, 36, 40], [200, 30, 36]];
const PILL_TEXT = ["IDLE", "RX", "CALL", "SCAN", "TX", "NO TX", "BUSY"];
const DECODE_COLOR: Color[] = [[150, 150, 158], [61, 220, 95], [245, 181, 36], [255, 90, 82], [235, 235, 240]];
const BAR_TEXT_Y = 12;

const raise = (f: Frame, p: Pill) => {
  if (p > f.pill) f.pill = p;
};

/** _ui_frameDecode(): the colour of a quality of 0 to 255, as the old DEC bar */
const decodeOf = (q: number): Decode => (q === 0 ? 0 : q >= 170 ? 1 : q >= 90 ? 2 : 3);

/** _ui_frameHeldDecode(): a new colour shows once it has stayed 2 s */
const heldDecode = { shown: 0 as Decode, want: 0 as Decode, since: 0, drawn: -Infinity };
function holdDecode(now: Decode, t: number): Decode {
  const h = heldDecode;
  if (t - h.drawn > 1000) h.shown = h.want = now;
  h.drawn = t;
  if (now === h.shown) h.want = h.shown;
  else if (now !== h.want) {
    h.want = now;
    h.since = t;
  } else if (t - h.since >= 2000) h.shown = h.want;
  return h.shown;
}

/** _ui_frameLock(): a small padlock, 5 x 6, from its bottom left corner */
function lock(g: Gfx, x: number, y: number, c: Color) {
  g.rect(x, y - 3, 5, 4, c);
  g.line(x + 1, y - 4, x + 1, y - 5, c);
  g.line(x + 3, y - 4, x + 3, y - 5, c);
  g.px(x + 2, y - 5, c);
}

/** _ui_drawStatusBar(): the tag, the mode and its note; bars, battery, charge */
function statusBar(g: Gfx, f: Frame, mode: string, charge: number, now: number, style = 0) {
  g.rect(0, 0, SCREEN_W, TOP_H, BAR_BG);
  const pt = PILL_TEXT[f.pill];
  const pw = g.width("u6", pt) + 9;
  g.rect(0, 0, pw, TOP_H, PILL_BG[f.pill]);
  g.px(pw - 1, 0, BAR_BG);
  g.px(pw - 1, TOP_H - 1, BAR_BG);
  const pf = f.pill >= 4 ? WHITE : BLACK;
  g.print(4, BAR_TEXT_Y, "u6", "left", pf, pt);
  g.print(5, BAR_TEXT_Y, "u6", "left", pf, pt);

  // Right: the battery as set (0 icon and %, 1 icon, 2 %, 3 % in the icon),
  // the bars
  let right = SCREEN_W - 3;
  if (style === 3) {
    const bw = 26, bh = 14, top = 1;
    const bx = right + 1 - 2 - bw;
    g.rect(bx, top, bw, bh, BAR_TEXT, false);
    [[bx, top], [bx + bw - 1, top], [bx + bw - 1, top + bh - 1], [bx, top + bh - 1]].forEach(([x, y]) => g.px(x, y, BAR_BG));
    g.rect(bx + bw, top + 3, 2, bh - 6, BAR_TEXT);
    let fw = Math.floor(((bw - 4) * charge + 50) / 100);
    if (charge > 0 && fw === 0) fw = 1;
    const fill: Color = charge < 20 ? [255, 90, 82] : charge < 50 ? [245, 181, 36] : [61, 220, 95];
    if (fw > 0) g.rect(bx + 2, top + 2, fw, bh - 4, fill);
    const text = String(charge);
    const tx = bx + Math.floor((bw - g.width("u6", text)) / 2) + 1;
    const ty = top + bh - 3;
    [[-1, 0], [1, 0], [0, -1], [0, 1]].forEach(([dx, dy]) => g.print(tx + dx, ty + dy, "u6", "left", [20, 20, 24], text));
    g.print(tx, ty, "u6", "left", WHITE, text);
    right = bx;
  } else {
    if (style !== 1) {
      const pct = `${charge}%`;
      const px = right - g.width("u6", pct);
      g.print(px, BAR_TEXT_Y, "u6", "left", BAR_TEXT, pct);
      right = px - 3;
    }
    if (style !== 2) {
      const bw = 13, bh = 7;
      const bx = right - 1 - bw;
      g.rect(bx, 4, bw, bh, BAR_TEXT, false);
      g.rect(bx + bw, 6, 1, 3, BAR_TEXT);
      let fw = Math.floor(((bw - 4) * charge + 50) / 100);
      if (charge > 0 && fw === 0) fw = 1;
      if (fw > 0) g.rect(bx + 2, 6, fw, bh - 4, charge < 20 ? [255, 90, 82] : BAR_TEXT);
      right = bx;
    }
  }
  if (f.signal) {
    const bars = f.slevel >= 8 ? 5 : f.slevel > 3 ? f.slevel - 3 : 0;
    const fill = DECODE_COLOR[holdDecode(f.decode, now)];
    const x = right - 5 - 15 + 1;
    [2, 4, 6, 8, 10].forEach((h, i) => g.rect(x + i * 3, 12 - h + 1, 2, h, i < bars ? fill : BAR_EMPTY));
    right = x;
  }

  // Middle: the mode always, then the note in what is left
  let x = pw + 4;
  let room = right - 4 - x;
  let wm = g.width("u6", mode);
  // Next to a wide tag (NO TX), the battery at 100%
  if (mode === "NXDN96" && wm > room + 3) {
    mode = "N96";
    wm = g.width("u6", mode);
  }
  if (mode) {
    g.print(x, BAR_TEXT_Y, "u6", "left", BAR_TEXT, mode);
    x += wm + 5;
    room -= wm + 5;
  }
  if (f.lock && room > 12) {
    // _ui_frameKeyed(): a padlock, 9 x 10, amber
    const a: Color = [255, 191, 0];
    const y = BAR_TEXT_Y;
    g.rect(x + 2, y - 10, 5, 5, a, false);
    g.rect(x + 3, y - 9, 3, 4, a, false);
    g.rect(x, y - 5, 9, 6, a);
    x += 14;
    room -= 14;
  }
  if (f.note) {
    let note = f.note;
    const space = note.indexOf(" ");
    if (g.width("u6", note) > room && space >= 0) note = note.slice(space + 1);
    note = scrollFit(g, "u6", note, room, now);
    if (note) g.print(x, BAR_TEXT_Y, "u6", "left", f.noteZone ? [90, 200, 255] : f.noteActive ? [245, 181, 36] : [160, 160, 168], note);
  }
}

/** _ui_drawFooter(): green on the left, red on the right, as the keys */
function footer(g: Gfx, green: string | null, red: string | null) {
  g.rect(0, FOOTER_Y, SCREEN_W, FOOTER_H, FOOT_BG);
  const y = SCREEN_H - 3;
  if (green !== null) {
    g.rect(4, FOOTER_Y + 4, 4, 4, KEY_GREEN);
    g.print(11, y, "u6", "left", FOOT_TEXT, green);
  }
  if (red !== null) {
    const x = SCREEN_W - 4 - g.width("u6", red);
    g.print(x, y, "u6", "left", FOOT_TEXT, red);
    g.rect(x - 7, FOOTER_Y + 4, 4, 4, KEY_RED);
  }
}

/** _ui_mdMeter(): no meter; the signal to the bars, the squelch to the footer */
function meter(f: Frame, l1: string, v1: number, l2: string, v2: number, tx: boolean) {
  if (l1 === "SIG") {
    f.signal = true;
    f.slevel = v1;
    f.decode = l2 === "DEC" ? decodeOf(v2) : 4;
  }
  if (l2 === "SQL") f.centre = `SQL ${v2}`;
  if (l2 === "MIC" && tx) f.mic = v2;
}

/** The kind of call, on the first line of its card */
const cardLabel = (emergency: boolean, ids: boolean, group: boolean) => (emergency ? "EMERGENCY" : !ids ? "VOICE" : group ? "GROUP CALL" : "PRIVATE CALL");

type Card = {
  label: string;
  labelColor: Color;
  state: string | null;
  stateColor: Color;
  speaker?: boolean;
  lock?: boolean;
  dst: string;
  dstColor: Color;
  name?: string;
  src: string | null;
  place: string | null;
  /** A small line under who talks (DMR: Tier II) */
  info?: string;
  plain?: boolean;
};

/** _ui_cardSpeaker(): a small loudspeaker, 9 x 7 */
function cardSpeaker(g: Gfx, x: number, y: number, c: Color) {
  g.rect(x, y - 4, 2, 3, c);
  for (let i = 0; i < 3; i++) g.line(x + 2 + i, y - 4 - i, x + 2 + i, y - 2 + i, c);
  g.line(x + 7, y - 5, x + 7, y - 1, c);
  g.line(x + 9, y - 6, x + 9, y, c);
}

const CARD_TOWER = ["#.......#", "#.#...#.#", "#.#.#.#.#", ".#..#..#.", "....#....", "...#.#...", "...###...", "..#...#..", "..#...#.."];

/** _ui_freqTailLine(): from x (0: centred), a frequency's last 2 digits a size smaller */
function freqTail(g: Gfx, x: number, y: number, f: FontKey, c: Color, text: string): number {
  const tail: FontKey = f === "u8" ? "u6" : f === "u6" ? "tomThumb" : f;
  const len = text.length;
  const isFreq = len >= 9 && text[len - 6] === "." && /^\d{5}$/.test(text.slice(len - 5));
  if (x === 0) x = PAD;
  if (!isFreq) {
    g.print(x, y, f, "left", c, text);
    return x + g.width(f, text);
  }
  const head = text.slice(0, len - 2);
  const wh = g.width(f, head);
  g.print(x, y, f, "left", c, head);
  g.print(x + wh + 1, y, tail, "left", c, text.slice(len - 2));
  return x + wh + 1 + g.width(tail, text.slice(len - 2));
}

/** _ui_drawCallCard(): a call read from the left, where it is heard at the bottom */
function callCard(g: Gfx, c: Card) {
  const muted = c.plain ? WHITE : MUTED;
  const left = 5;
  const width = SCREEN_W - 2 * left;
  let y = TOP_H + 10;
  let ws = 0;
  if (c.state !== null) {
    ws = g.width("u6", c.state);
    const sx = SCREEN_W - left - ws;
    g.print(sx, y, "u6", "left", c.stateColor, c.state);
    if (c.speaker) {
      cardSpeaker(g, sx - 13, y, c.stateColor);
      ws += 13;
    } else if (c.lock) {
      lock(g, sx - 8, y, c.stateColor);
      ws += 8;
    }
  }
  g.print(left, y, "u6", "left", c.labelColor, cut(g, "u6", c.label, width - ws - 4));
  // Who is called, large: the name from the contacts when there is one, as
  // the number tells nothing more
  const dst = c.name || c.dst;
  let big: FontKey = "u8";
  // A name starts a size down: it is words, not a number to read at once
  for (const f of c.name ? BIG_FONTS.slice(1) : BIG_FONTS) {
    big = f;
    if (g.width(f, dst) <= width) break;
  }
  y += g.height("u16") + 3;
  g.print(left - 1, y, big, "left", c.dstColor, cut(g, big, dst, width));
  y += g.height("u8") + 4;
  g.print(left, y, "u6", "left", muted, "from ");
  const fx = left + g.width("u6", "from ");
  if (c.src !== null) g.print(fx, y, "u8", "left", WHITE, cut(g, "u8", c.src, width - (fx - left)));
  else g.print(fx, y, "u8", "left", muted, "unknown");
  if (c.info) {
    y += g.height("u8") + 1;
    g.print(left, y, "u6", "left", muted, cut(g, "u6", c.info, width));
  }
  if (c.place !== null) {
    g.rect(left, FOOTER_Y - 15, width, 1, c.plain ? WHITE : [46, 46, 51]);
    const place = cut(g, "u6", c.place, width - 12);
    const tx = left;
    const ty = FOOTER_Y - 3;
    const mast = c.plain ? WHITE : KEY_GREEN;
    CARD_TOWER.forEach((row, r) => [...row].forEach((ch, col) => ch === "#" && g.px(tx + col, ty - 8 + r, mast)));
    freqTail(g, tx + 12, ty, "u6", muted, place);
  }
}

/* ---------- lines of the FM, M17, DMR and NXDN screens (ui_modes.c) ---------- */

const BIG_Y = LINE3 - 6;
const SMALL_Y = LINE4 - 3;

/** _ui_mdBigLine(): the largest font that fits, a smaller one made bold */
/** The channel number drawn small by the next big line (ui_bigNum) */
let bigNum: string | null = null;
/** The header under the status bar had something in it (ui_headerShown) */
let hdr = false;
/** The body's offset: lower under a header, a little higher without */
/** The mode screens sit higher, top aligned (UI_BODY_UP); TETRA's do not */
let upShift = 0;
const bodyOff = () => (hdr ? BODY_DOWN : -4) - upShift;
const line1Y = () => LINE1 + 2 + (hdr ? 10 : 0) - upShift;

function numChip(g: Gfx, y: number): number {
  const num = bigNum;
  bigNum = null;
  if (!num) return 0;
  g.print(PAD, y, "u6", "left", [115, 115, 120], num);
  return g.width("u6", num) + 4;
}

function bigLine(g: Gfx, y: number, largest: FontKey, margin: number, prefix: string | null, cp: Color, text: string, ct: Color) {
  const chip = numChip(g, y);
  const room = SCREEN_W - 2 * (PAD + margin) - chip;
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
  const x = PAD + margin + chip;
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
  void total;
  let x = PAD;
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
  void ws;
  const x = PAD;
  g.print(x, y, "u16", "left", c, big);
  g.print(x + wb + 2, y, "u10", "left", c, small);
}

/** _ui_mdSmallLine(): a frequency at its end has its last 2 digits smaller */
function smallLine(g: Gfx, y: number, c: Color, text: string) {
  const len = text.length;
  const isFreq = len >= 9 && text[len - 6] === "." && /^\d{5}$/.test(text.slice(len - 5));
  if (!isFreq) {
    g.print(PAD, y, "u8", "left", c, text);
    return;
  }
  const head = text.slice(0, len - 2);
  const wh = g.width("u8", head);
  const x = PAD;
  g.print(x, y, "u8", "left", c, head);
  g.print(x + wh + 1, y, "u6", "left", c, text.slice(len - 2));
}

function power(st: Fields) {
  const mw = n(st.pw);
  if (st.ro === "1") return "RX only";
  return mw % 1000 === 0 ? `${mw / 1000}W` : `${Math.floor(mw / 1000)}.${Math.floor((mw % 1000) / 100)}W`;
}

// airBand_watchAm() in the firmware: B is AM in the air band, else as A
function watchAm(hz: number, aHz: number, aAm: boolean) {
  const air = (f: number) => f >= 118000000 && f < 137000000;
  return air(hz) || (aAm && !air(aHz));
}

function stepText(st: Fields) {
  const step = n(st.st);
  if (step % 1000 === 0) return `Step ${step / 1000}k`;
  // freq_stepKhz() in the firmware: 6.25, 7.50, 3.125, and 8.33 for 8333 Hz
  if (step === 8333) return "Step 8.33k";
  const frac = step % 10 === 0 ? pad(Math.floor((step % 1000) / 10), 2) : pad(step % 1000, 3);
  return `Step ${Math.floor(step / 1000)}.${frac}k`;
}

/** _ui_mdIdleSmall(): under the name its frequency, under the VFO the step */
function idleSmall(g: Gfx, y: number, d: ScreenData) {
  const line = d.st.vm === "1" ? mhz5(n(d.st.f)) : stepText(d.st);
  smallLine(g, y, MUTED, line);
  // In memory mode a DMR channel's colour code goes beside the frequency
  if (d.st.vm === "1" && d.st.m === "D") {
    const cc = n(d.set?.dtxcc);
    const x = PAD + g.width("u8", line.slice(0, line.length - 2)) + 1 + g.width("u6", line.slice(-2)) + 5;
    g.print(x, y, "u6", "left", MUTED, `CC${cc ? (cc - 1) & 15 : 1}`);
  }
}

/** _ui_mdDetail(): what the channel sends and how, under the frequency */
function detail(g: Gfx, y: number, d: ScreenData) {
  const st = d.st, set = d.set;
  const ro = st.ro === "1";
  let t = "";
  if (st.m === "F") {
    const rx = n(st.f), tx = n(st.txf) || rx;
    t = st.am === "1" ? "" : ro ? "RX only" : tx !== rx ? `TX ${mhz5(tx)}` : "Simplex";
  } else if (st.m === "D") {
    const ts = n(set?.dtxts) ? 2 : 1;
    t = ro ? "RX only" : `TX TS${ts}  TG ${n(set?.dtxtg) || 1}  ID ${n(set?.dtxid) || 1}`;
  } else if (st.m === "N") {
    const ran = n(set?.ntxran);
    t = ro ? "RX only" : `RAN ${ran ? ran - 1 : 1}  TG ${n(set?.ntxtg) || 1}  ID ${n(set?.ntxid) || 1}`;
  } else if (st.m === "R") {
    // Radios that can't transmit dPMR send no ro
    const p = dpmrTx(d);
    t = ro || st.ro === undefined ? "RX only" : `CC ${p.code}  ${p.dst}`;
  } else if (st.m === "P") {
    t = ro ? "RX only" : `TG ${n(set?.ptxtg) || 1}  ID ${n(set?.ptxid) || 1}`;
  }
  if (t) g.print(PAD, y + 13, "u6", "left", MUTED, t);
}

/** _ui_drawFmMain() */
function drawFm(g: Gfx, d: ScreenData, f: Frame) {
  const st = d.st;
  const tx = st.tx === "1";
  const rx = !tx && st.rx === "1";
  const color = tx ? TX : rx ? VOICE : WHITE;
  const memory = st.vm === "1";
  const rxHz = n(st.f);
  const txHz = n(st.txf) || rxHz;

  const tte = st.tte === "1", rte = st.rte === "1";
  // Transmitting: the call card, as in DMR
  if (tx) {
    const tone = tte ? `  CTC ${st.tt}` : "";
    callCard(g, {
      label: "TRANSMITTING",
      labelColor: TX,
      state: null,
      stateColor: TX,
      dst: mhz5(txHz),
      dstColor: TX,
      name: memory ? st.ch || undefined : undefined,
      src: d.set?.call || "this radio",
      place: memory ? `${mhz5(txHz)}${tone}` : `${st.bw === "125" ? "12.5k" : "25k"}${tone}`,
    });
    meter(f, "PWR", 0, "MIC", 0, true);
    return;
  }
  // Line 1: width, tones, shift, power
  const p: [string, Color][] = [[st.am === "1" ? "AM" : st.bw === "125" ? "12.5k" : "25k", MUTED]];
  const same = st.tt === st.rt;
  const tone = tte && rte && same ? `${st.tdcs === "1" ? "" : "TSQ "}${st.tt}` : tte && rte ? `T${st.tt} R${st.rt}` : tte ? `T ${st.tt}` : rte ? `R ${st.rt}` : "";
  if (tone) p.push([tone, DETAIL]);
  const shift = txHz - rxHz;
  if (shift !== 0) {
    const a = Math.abs(shift);
    const sign = shift < 0 ? "-" : "+";
    p.push([a >= 1e6 ? `${sign}${Math.floor(a / 1e6)}.${Math.floor((a % 1e6) / 1e5)}M` : `${sign}${Math.floor(a / 1000)}k`, YELLOW]);
  }
  p.push([st.am === "1" ? "RX only" : power(st), MUTED]);
  if (!(n(d.set?.dw) !== 0 && n(d.set?.dwf) !== 0 && !st.scan)) {
    header(g, d, f, "");
    pieces(g, line1Y(), "u6", p);
  }
  if (n(d.set?.vox) !== 0) {
    f.note = "VOX";
    f.noteActive = true;
  }
  // Dual-Watch on (settings dw, dwf)
  if (n(d.set?.dw) !== 0 && n(d.set?.dwf) !== 0) {
    f.note = n(d.set?.vox) !== 0 ? "VOX DW" : "DW";
    f.noteActive = true;
  }
  if (rx) raise(f, 1);

  // Dual-Watch on: A (the channel) on top, B (Watch freq) below; the side
  // tuned now lit, the main side's letter in yellow (st dwb: 1 B main, 2
  // B main and tuned)
  const dwf = n(d.set?.dwf);
  if (n(d.set?.dw) !== 0 && dwf !== 0 && !st.scan) {
    const onB = n(st.wf) !== 0 || st.dwb === "2";
    const mainB = st.dwb !== undefined && st.dwb !== "0";
    const live = tx ? TX : rx ? VOICE : WHITE;
    // Two blocks, a line between: a small info line (letter, width, tone,
    // name), MAIN on the side that transmits, the frequency large
    const info: Color = [120, 150, 210];
    const top = TOP_H; // layout.top_pos.y + 6
    const half = Math.floor((SMALL_Y + 14 - top) / 2);
    for (let side = 0; side < 2; side++) {
      const isB = side === 1;
      const main = isB === mainB;
      const tuned = isB === onB;
      const y0 = top + side * half;
      g.print(PAD + 2, y0 + 9, "u6", "left", main ? YELLOW : info, isB ? "B" : "A");
      const t = !isB && tte ? `CTC ${st.tt}` : "";
      g.print(PAD + 14, y0 + 9, "u6", "left", info, `${(isB ? watchAm(dwf, rxHz, st.am === "1") : st.am === "1") ? "AM" : st.bw === "125" ? "N" : "W"} ${t} ${!isB && memory ? st.ch || "" : ""}`);
      if (main) {
        const w = g.width("u6", "MAIN") + 6;
        const bx = SCREEN_W - PAD - w - 2;
        g.rect(bx, y0 + 1, w, 10, YELLOW);
        g.print(bx + 3, y0 + 9, "u6", "left", BLACK, "MAIN");
      }
      const fy = y0 + half - 8;
      g.print(PAD + 10, fy, "u12", "left", tuned ? live : WHITE, mhz5(isB ? dwf : rxHz));
      if (tuned && (rx || tx)) g.rect(PAD + 1, fy - 10, 4, 10, live);
    }
    g.line(PAD, top + half - 1, SCREEN_W - PAD, top + half - 1, [60, 60, 60]);
    const slevel = rssiToSlevel(n(st.r));
    if (tx) meter(f, "SIG", slevel, "MIC", 0, true);
    else meter(f, "SIG", slevel, "SQL", n(d.set?.sql), false);
    return;
  }

  const freq = mhz5(tx ? txHz : rxHz);
  let text: string;
  if (memory) {
    bigLine(g, BIG_Y + bodyOff(), "u16", 0, null, color, st.ch || "", color);
    text = freq;
  } else {
    bigFreq(g, BIG_Y + bodyOff(), tx ? txHz : rxHz, color);
    text = txHz !== rxHz ? `${tx ? "RX" : "TX"} ${mhz5(tx ? rxHz : txHz)}` : stepText(st);
  }
  const slevel = rssiToSlevel(n(st.r));
  if (tx && memory) text = `TX ${freq}`;
  else if (tx) text = "Transmitting";
  else if (rx) text = `Receiving  S${slevel}`;
  // Dual-Watch stopped on its frequency: heard, or answered, there
  if (n(st.wf) !== 0) text = `Watch ${mhz5(n(st.wf))}`;
  smallLine(g, SMALL_Y + bodyOff(), tx ? TX : rx || n(st.wf) !== 0 ? VOICE : MUTED, text);
  if (!tx && !rx) detail(g, SMALL_Y + bodyOff(), d);

  const sql = n(d.set?.sql);
  if (tx) meter(f, "SIG", slevel, "MIC", 0, true);
  else meter(f, "SIG", slevel, "SQL", sql, false);
}

/** _ui_drawM17Main() */
function drawM17(g: Gfx, d: ScreenData, f: Frame) {
  const st = d.st;
  const tx = st.tx === "1";
  const call = !!st.src;
  const memory = st.vm === "1";
  const dst = st.m17d || "ALL";
  if (tx) {
    // Transmitting: the other modes' card
    callCard(g, {
      label: "TRANSMITTING",
      labelColor: TX,
      state: null,
      stateColor: TX,
      dst,
      dstColor: TX,
      src: d.set?.call || "no callsign",
      place: `CAN ${n(d.set?.can)}  ${memory ? (st.ch || "").slice(0, 16) : mhz5(n(st.txf) || n(st.f))}`,
    });
    meter(f, "PWR", 0, "MIC", 0, true);
    return;
  }
  // The mode is on the status bar
  pieces(g, LINE1 + 2, "u6", [
    [`CAN ${n(d.set?.can)}`, MUTED],
    [`to ${dst}`, DETAIL],
    [power(st), MUTED],
  ]);
  const hz = n(st.f);
  const freq = mhz5(hz);
  const slevel = rssiToSlevel(n(st.r));
  let text: string;
  let smallColor = MUTED;
  if (call) {
    raise(f, 2);
    bigLine(g, BIG_Y, "u16", 0, null, VOICE, st.src, VOICE);
    smallColor = VOICE;
    if (st.mt) {
      text = scroll(st.mt, 21, d.now, 150);
      smallColor = DETAIL;
    } else if (st.lk) text = `to ${st.dst ?? ""} via ${st.lk}`;
    else if (st.rf) text = `to ${st.dst ?? ""}  ${st.rf}`;
    else text = `to ${st.dst ?? ""}  S${slevel}`;
  } else {
    if (memory) {
      bigLine(g, BIG_Y, "u16", 0, null, WHITE, st.ch || "", WHITE);
      text = `Ch ${st.cn ?? ""}  ${freq}`;
    } else {
      bigFreq(g, BIG_Y, hz, WHITE);
      text = stepText(st);
    }
  }
  smallLine(g, SMALL_Y, smallColor, cut(g, "u8", text, SCREEN_W - 2 * PAD));
  if (!call && st.rx === "1") raise(f, 1);
  meter(f, "SIG", slevel, "MIC", 0, false);
}

/** _ui_mdHeader(): under the status bar, the channel number or VFO and the
 *  filter (amber) on the left, the zone on the right (st zn; "-": none) */
function header(g: Gfx, d: ScreenData, f: Frame, filter: string) {
  const st = d.st;
  const y = TOP_H + 10;
  hdr = false;
  let x = PAD;
  const memory = st.vm === "1";
  if (memory && st.zn && st.zn !== "-") {
    g.print(x, y, "u6", "left", [90, 200, 255], st.zn);
    x += g.width("u6", st.zn) + 4;
    if (st.zp) {
      g.print(x, y, "u6", "left", MUTED, st.zp);
      x += g.width("u6", st.zp);
    }
    x += 2;
    hdr = true;
  }
  if (memory && st.key === "1") f.lock = true;
  if (memory) bigNum = st.cn ?? null;
  if (filter) {
    const right = SCREEN_W - PAD;
    if (x < right) g.print(x, y, "u6", "left", filter.startsWith("Hold") ? [255, 80, 170] : [245, 181, 36], cut(g, "u6", filter, right - x));
    hdr = true;
  }
}

/** Under the header, the body of an idle screen sits lower (px) */
const BODY_DOWN = 6;

/** The line 1 of the DMR and NXDN screens with no call: what was heard last */
function heardLine(g: Gfx, d: ScreenData, mode: string, extra: [string, Color][]) {
  const p: [string, Color][] = mode ? [[mode, MUTED]] : [];
  if (d.lastHeard) {
    p.push([d.lastHeard.name, HEARD]);
    p.push([`${age(d.now - d.lastHeard.at)} ago`, MUTED]);
  }
  p.push(...extra);
  // Too wide: "ago" goes, then the mode, then the colour code
  for (let step = 0; step < 3; step++) {
    const gap = g.width("u6", "  ");
    const total = p.reduce((s, [t], i) => s + g.width("u6", t) + (i > 0 ? gap : 0), 0);
    if (total <= SCREEN_W - 2 * PAD) break;
    if (step === 0) p.forEach((piece) => (piece[0] = piece[0].replace(" ago", "")));
    else if (step === 1 && p.length > 1 && mode) p.shift();
    else if (step === 2 && p.length > 1 && /^(CC|Tier|RAN)/.test(p[p.length - 1][0])) p.pop();
  }
  pieces(g, line1Y(), "u6", p);
}

/** _ui_mdCardState(): the privacy with a lock, else how long it talks, else ended */
function cardState(c: Card, privacy: string | null, active: boolean, ms: number) {
  if (privacy !== null) {
    c.state = privacy;
    c.stateColor = WARN;
    c.lock = true;
  } else if (active) {
    c.state = duration(ms);
    c.stateColor = TALK;
    c.speaker = true;
  } else {
    c.state = "Ended";
    c.stateColor = MUTED;
  }
}

/** The call taking over the DMR or NXDN screen, on its card */
function drawDigitalCall(g: Gfx, d: ScreenData, f: Frame, place: string) {
  const st = d.st;
  const ids = !!st.dst;
  const emergency = ids && st.emg === "1";
  raise(f, 2);
  const c: Card = {
    label: cardLabel(emergency, ids, st.g !== "0"),
    labelColor: emergency ? TX : st.g === "0" ? HEARD : GROUP,
    state: null,
    stateColor: MUTED,
    dst: ids ? `${st.g === "0" ? "To" : "TG"} ${st.dst}` : "Voice",
    dstColor: emergency ? TX : WHITE,
    name: st.dstn,
    // the talker alias the radio sent, else the list name, else the id
    src: st.src ? st.ta || st.srcn || `ID ${st.src}` : null,
    place,
    info: st.bs !== "1" ? "Tier I  direct" : st.t3 === "1" ? "Tier III  trunked" : "Tier II  repeater",
  };
  cardState(c, st.enc === "1" ? "Encrypted" : null, st.call === "1", n(st.ca) + d.stAge);
  callCard(g, c);
}

function digitalMeter(f: Frame, st: Fields) {
  meter(f, "SIG", n(st.sl), "DEC", n(st.dec), false);
}

/** _ui_drawDmrMain() */
function drawDmr(g: Gfx, d: ScreenData, f: Frame) {
  const st = d.st;
  const memory = st.vm === "1";
  if (st.tx === "1") {
    // _ui_drawDmrTx(): as a call heard, who is called, as whom, on what
    const tg = n(d.set?.dtxtg);
    const cc = n(d.set?.dtxcc);
    callCard(g, {
      label: "TRANSMITTING",
      labelColor: TX,
      state: null,
      stateColor: TX,
      dst: `TG ${tg || "-"}`,
      dstColor: TX,
      src: `${n(d.set?.dtxid) || "-"}`,
      place: `${memory ? (st.ch || "").slice(0, 16) : mhz5(n(st.f))}  CC ${cc ? (cc - 1) & 15 : 1}`,
    });
    meter(f, "PWR", 0, "MIC", 0, true);
    return;
  }
  if (st.shw === "1") {
    const slot = st.slot === "1" ? "TS1" : st.slot === "2" ? "TS2" : "Simplex";
    drawDigitalCall(g, d, f, `${slot}  CC ${st.ccc ?? st.cc ?? ""}${st.late === "1" ? "  late" : ""}`);
    digitalMeter(f, st);
    return;
  }
  // the receive filters, in the header: "RX TS1", "RX TS1 CC3", "CC3"
  const slots = n(d.set?.slot), cc = n(d.set?.cc);
  const filt = [slots ? `RX TS${slots}` : "", cc ? `CC${cc - 1}` : ""].filter(Boolean).join(" ");
  const locked = st.lock === "1";
  const extra: [string, Color][] = [];
  if (!d.lastHeard) extra.push([locked ? (st.bs === "1" ? "Repeater idle" : "Simplex") : "No calls yet", MUTED]);
  if (locked && st.cc !== undefined) extra.push([`CC ${st.cc}`, PLACE]);
  // Tier I direct, II a conventional repeater, III trunked
  if (locked) extra.push([st.bs !== "1" ? "Tier I" : st.t3 === "1" ? "Tier III" : "Tier II", MUTED]);
  header(g, d, f, filt);
  heardLine(g, d, "", extra);
  const hz = n(st.f);
  if (memory) bigLine(g, BIG_Y + bodyOff(), "u16", 0, null, WHITE, st.ch || "", WHITE);
  else bigFreq(g, BIG_Y + bodyOff(), hz, WHITE);
  if (!locked) { idleSmall(g, SMALL_Y + bodyOff(), d); detail(g, SMALL_Y + bodyOff(), d); }
  else if (st.bs === "1")
    pieces(g, SMALL_Y + bodyOff(), "u8", [1, 2].map((t): [string, Color] => {
      const on = st[`ts${t}`] === "1";
      return [`TS${t} ${on ? "call" : "idle"}`, on ? TALK : MUTED];
    }));
  digitalMeter(f, st);
}

/** nxdnStatus_locationText(): a Location ID (hex in "loc") as "Sys 16  Site 714", "Cat 1" first if not 0 */
function nxdnSite(g: Gfx, y: number, st: Fields): boolean {
  const loc = parseInt(st.loc ?? "0", 16) || 0;
  if (st.cch !== "1" || loc === 0) return false;
  const cat = (loc >> 22) & 3;
  const text = `${cat ? `Cat ${cat}  ` : ""}Sys ${(loc >> 12) & 0x3ff}  Site ${loc & 0xfff}`;
  g.print(PAD, y + 13, "u6", "left", PLACE, text);
  return true;
}

/** _ui_drawNxdnMain() */
function drawNxdn(g: Gfx, d: ScreenData, f: Frame) {
  const st = d.st;
  const memory = st.vm === "1";
  if (st.shw === "1") {
    const ran = st.cran !== undefined ? `RAN ${st.cran}` : "NXDN";
    // Followed from a control channel: the traffic channel
    if (st.fol) drawDigitalCall(g, d, f, `RAN ${st.cran ?? 0}  ${mhz5(n(st.fol))}`);
    else drawDigitalCall(g, d, f, `${ran}${st.late === "1" ? "  late" : ""}`);
    digitalMeter(f, st);
    return;
  }
  const locked = st.lock === "1";
  const extra: [string, Color][] = [];
  if (!d.lastHeard) extra.push([locked ? "Carrier" : "No calls yet", MUTED]);
  if (locked && st.ran !== undefined) extra.push([`RAN ${st.ran}`, PLACE]);
  header(g, d, f, d.inf.flt && d.inf.flti !== "0" ? `TG ${d.inf.flt}` : "");
  heardLine(g, d, st.cch === "1" ? "Control" : "", extra);
  const hz = n(st.f);
  if (memory) bigLine(g, BIG_Y + bodyOff(), "u16", 0, null, WHITE, st.ch || "", WHITE);
  else bigFreq(g, BIG_Y + bodyOff(), hz, WHITE);
  // Roaming: looking for the strongest site, or on another site's channel (no cn)
  if (st.srch === "1") raise(f, 3);
  if (st.srch === "1") smallLine(g, SMALL_Y + bodyOff(), YELLOW, "Searching sites");
  else if (memory && st.cch === "1" && st.cn === undefined) {
    smallLine(g, SMALL_Y + bodyOff(), MUTED, `Roamed  ${mhz5(hz)}`);
    nxdnSite(g, SMALL_Y + bodyOff(), st);
  } else if (!locked) {
    idleSmall(g, SMALL_Y + bodyOff(), d);
    // A control channel heard: its system and site, instead of "RX only"
    if (!nxdnSite(g, SMALL_Y + bodyOff(), st)) detail(g, SMALL_Y + bodyOff(), d);
  }
  digitalMeter(f, st);
}

/** _ui_p25Alg() */
function p25Alg(alg: string | undefined) {
  return ({ "81": "DES", "83": "3DES", "84": "AES", aa: "ADP" } as Record<string, string>)[alg ?? ""] ?? "Encrypted";
}

/** _ui_drawP25Main(): as NXDN's; the call followed shows its voice channel (and slot on Phase 2) */
function drawP25(g: Gfx, d: ScreenData, f: Frame) {
  const st = d.st;
  const memory = st.vm === "1";
  if (st.shw === "1") {
    const ids = st.dst !== undefined;
    const emergency = st.emg === "1";
    const color = emergency ? TX : WHITE;
    const nac = (st.cnac ?? "").toUpperCase();
    let place: string;
    if (st.fol && st.fts) place = `Ph2 TS${st.fts}  ${mhz5(n(st.fol))}`;
    else if (st.fol) place = `NAC ${nac}  ${mhz5(n(st.fol))}`;
    else place = `NAC ${nac}${st.late === "1" ? "  late" : ""}`;
    raise(f, 2);
    const c: Card = {
      label: cardLabel(emergency, ids, st.g !== "0"),
      labelColor: emergency ? TX : st.g === "0" ? HEARD : GROUP,
      state: null,
      stateColor: MUTED,
      dst: ids ? `${st.g === "0" ? "To" : "TG"} ${st.dst}` : "Voice",
      dstColor: color,
      name: st.dstn,
      src: st.src && st.src !== "0" ? `ID ${st.src}` : null,
      place,
    };
    cardState(c, st.enc === "1" ? p25Alg(st.alg) : null, st.call === "1", n(st.ca) + d.stAge);
    callCard(g, c);
    digitalMeter(f, st);
    return;
  }
  // No call. Line 1: the last call heard, else what the radio hears
  const locked = st.lock === "1";
  const slevel = n(st.sl);
  header(g, d, f, d.inf.flt && d.inf.flti !== "0" ? `TG ${d.inf.flt}` : "");
  const p: [string, Color][] = [];
  if (d.lastHeard) {
    p.push([d.lastHeard.name, HEARD], [`${age(d.now - d.lastHeard.at)} ago`, MUTED]);
  } else if (locked) {
    p.push([st.cch === "1" ? "Control channel" : "Carrier", PLACE], ["no calls yet", MUTED]);
  } else p.push(["No calls yet", MUTED]);
  void slevel;
  // Too wide: "ago" goes, then "Last"
  for (let step = 0; step < 2; step++) {
    const gap = g.width("u6", "  ");
    const total = p.reduce((s, [t], i) => s + g.width("u6", t) + (i > 0 ? gap : 0), 0);
    if (total <= SCREEN_W - 2 * PAD) break;
    if (step === 0) p.forEach((piece) => (piece[0] = piece[0].replace(" ago", "")));
    else if (p.length > 2) p.splice(2, 1);
  }
  pieces(g, line1Y(), "u6", p);
  const hz = n(st.f);
  if (memory) bigLine(g, BIG_Y + bodyOff(), "u16", 0, null, WHITE, st.ch || "", WHITE);
  else bigFreq(g, BIG_Y + bodyOff(), hz, WHITE);
  // Below it: a Phase 2 call not followed, the channel, the site, the NAC
  const site = st.site?.split("-");
  if (st.srch === "1") raise(f, 3);
  if (st.srch === "1") smallLine(g, SMALL_Y + bodyOff(), YELLOW, "Searching sites");
  else if (st.p2dst !== undefined) {
    const dst = st.p2n || `${st.p2g === "0" ? "To" : "TG"} ${st.p2dst}`;
    smallLine(g, SMALL_Y + bodyOff(), WARN, cut(g, "u8", `Ph2 ${dst}  TS${st.p2s ?? ""}`, SCREEN_W - 2 * PAD));
  } else if (memory && st.cch === "1" && st.cn === undefined) smallLine(g, SMALL_Y + bodyOff(), MUTED, `Roamed  ${mhz5(hz)}`);
  else if (st.cch === "1" && site && site.length === 3)
    smallLine(g, SMALL_Y + bodyOff(), MUTED, `Trunked  site ${site[2]}${st.ph2 === "1" ? "  Ph2" : ""}`);
  else if (locked && st.nac !== undefined && !memory) smallLine(g, SMALL_Y + bodyOff(), MUTED, `NAC ${st.nac.toUpperCase()}`);
  else if (!locked) { idleSmall(g, SMALL_Y + bodyOff(), d); detail(g, SMALL_Y + bodyOff(), d); }
  digitalMeter(f, st);
}

/** _ui_drawDvMain(): D-STAR (S) and YSF (Y) calls, as P25's card; callsigns, not IDs */
function drawDv(g: Gfx, d: ScreenData, f: Frame) {
  const st = d.st;
  const memory = st.vm === "1";
  const dstar = st.m === "S";
  const name = dstar ? "D-STAR" : "YSF";
  const late = st.late === "1" ? "  late" : "";
  if (st.tx === "1") {
    // _ui_drawDvTx(): to whom (CQCQCQ, ALL), from the M17 callsign
    callCard(g, {
      label: "TRANSMITTING",
      labelColor: TX,
      state: null,
      stateColor: TX,
      dst: dstar ? st.tur || "CQCQCQ" : "ALL",
      dstColor: TX,
      src: (d.set?.call || "N0CALL").slice(0, 10),
      place: dstar && st.trpt ? `via ${st.trpt}  ${mhz5(n(st.f))}` : `${name}  ${memory ? (st.ch || "").slice(0, 16) : mhz5(n(st.f))}`,
    });
    meter(f, "PWR", 0, "MIC", 0, true);
    return;
  }
  if (st.shw === "1") {
    const place = dstar && st.via ? `via ${st.via}${late}` : dstar ? `D-STAR${late}` : `YSF  DG-ID ${st.dg ?? 0}${late}`;
    raise(f, 2);
    const c: Card = {
      label: st.msg || "VOICE",
      labelColor: GROUP,
      state: null,
      stateColor: MUTED,
      dst: st.dstn || "Voice",
      dstColor: WHITE,
      name: undefined,
      src: st.ta || null,
      place,
    };
    cardState(c, null, st.call === "1", n(st.ca) + d.stAge);
    callCard(g, c);
    digitalMeter(f, st);
    return;
  }
  const locked = st.lock === "1";
  void name;
  header(g, d, f, "");
  heardLine(g, d, "", !d.lastHeard && locked ? [["Carrier", MUTED]] : []);
  const hz = n(st.f);
  if (memory) bigLine(g, BIG_Y + bodyOff(), "u16", 0, null, WHITE, st.ch || "", WHITE);
  else bigFreq(g, BIG_Y + bodyOff(), hz, WHITE);
  if (!locked) { idleSmall(g, SMALL_Y + bodyOff(), d); detail(g, SMALL_Y + bodyOff(), d); }
  digitalMeter(f, st);
}

/** Who dPMR calls, as whom and with which channel code: the settings', or their defaults */
function dpmrTx(d: ScreenData) {
  const to = n(d.set?.rtxto) || DPMR_CALLED_DEFAULT;
  return {
    dst: `${dpmrIsGroup(to) ? "TG" : "To"} ${dpmrIdText(to)}`,
    own: "ID " + dpmrIdText(n(d.set?.rtxid) || DPMR_OWN_DEFAULT),
    code: dpmrTxCode(n(d.set?.rtxcc), n(d.st.txf) || n(d.st.f), to),
  };
}

/** _ui_drawDpmrMain(): dPMR (R) calls, as NXDN's; the IDs come as the screen shows them ("TG 12345**") */
function drawDpmr(g: Gfx, d: ScreenData, f: Frame) {
  const st = d.st;
  const memory = st.vm === "1";
  if (st.tx === "1") {
    // _ui_drawDpmrTx()
    const p = dpmrTx(d);
    callCard(g, {
      // Its key is only for receiving
      label: memory && st.key === "1" ? "TX NOT SCRAMBLED" : "TRANSMITTING",
      labelColor: memory && st.key === "1" ? WARN : TX,
      state: null,
      stateColor: TX,
      dst: p.dst,
      dstColor: TX,
      src: p.own,
      place: `${memory ? (st.ch || "").slice(0, 16) : mhz5(n(st.txf) || n(st.f))}  CC ${p.code}`,
    });
    meter(f, "PWR", 0, "MIC", 0, true);
    return;
  }
  if (st.shw === "1") {
    const late = st.late === "1" ? "  late" : "";
    const emergency = st.emg === "1";
    const group = st.g === "1";
    raise(f, 2);
    const c: Card = {
      label: cardLabel(emergency, st.dstn !== undefined, group),
      labelColor: emergency ? TX : group ? GROUP : HEARD,
      state: null,
      stateColor: MUTED,
      dst: st.dstn || "Voice",
      dstColor: emergency ? TX : WHITE,
      name: undefined,
      src: st.ta || null,
      place: st.pcc !== undefined ? `CC ${st.pcc}${late}` : `dPMR${late}`,
    };
    // Why it is not heard: "Scrambled", "Wrong key", "No codec", "Data"
    cardState(c, st.msg || null, st.call === "1", n(st.ca) + d.stAge);
    c.lock = st.enc === "1";
    callCard(g, c);
    digitalMeter(f, st);
    return;
  }
  const locked = st.lock === "1";
  const cc = n(d.set?.rcc);
  header(g, d, f, cc ? `CC ${cc - 1}` : "");
  heardLine(g, d, "", d.lastHeard ? [] : [[locked ? "Carrier" : "No calls yet", MUTED]]);
  const hz = n(st.f);
  if (memory) bigLine(g, BIG_Y + bodyOff(), "u16", 0, null, WHITE, st.ch || "", WHITE);
  else bigFreq(g, BIG_Y + bodyOff(), hz, WHITE);
  idleSmall(g, SMALL_Y + bodyOff(), d);
  detail(g, SMALL_Y + bodyOff(), d);
  digitalMeter(f, st);
}

/* ---------- TETRA (ui_main.c) ---------- */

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
  const chip = numChip(g, y);
  const room = SCREEN_W - 2 * PAD - chip;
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
  const x = PAD + chip;
  if (prefix !== null) g.print(x, y, font, "left", cp, prefix);
  else arrow(g, x, y, height, cp);
  g.print(x + wp, y, font, "left", ct, text);
}

/** The country of a TETRA network code (MCC), as tetraHunt_country() in the firmware */
const TETRA_COUNTRIES: [number, number, string][] = [
  [202, 0, "Greece"],
  [204, 0, "Netherlands"],
  [206, 0, "Belgium"],
  [208, 0, "France"],
  [214, 0, "Spain"],
  [216, 0, "Hungary"],
  [219, 0, "Croatia"],
  [220, 0, "Serbia"],
  [222, 0, "Italy"],
  [226, 0, "Romania"],
  [228, 0, "Switzerland"],
  [230, 0, "Czechia"],
  [231, 0, "Slovakia"],
  [232, 0, "Austria"],
  [234, 1, "UK"],
  [238, 0, "Denmark"],
  [240, 0, "Sweden"],
  [242, 0, "Norway"],
  [244, 0, "Finland"],
  [246, 0, "Lithuania"],
  [247, 0, "Latvia"],
  [248, 0, "Estonia"],
  [250, 0, "Russia"],
  [255, 0, "Ukraine"],
  [257, 0, "Belarus"],
  [260, 0, "Poland"],
  [262, 0, "Germany"],
  [268, 0, "Portugal"],
  [270, 0, "Luxembourg"],
  [272, 0, "Ireland"],
  [274, 0, "Iceland"],
  [278, 0, "Malta"],
  [280, 0, "Cyprus"],
  [284, 0, "Bulgaria"],
  [286, 0, "Turkey"],
  [293, 0, "Slovenia"],
  [302, 0, "Canada"],
  [310, 6, "USA"],
  [334, 0, "Mexico"],
  [404, 1, "India"],
  [420, 0, "S. Arabia"],
  [424, 0, "UAE"],
  [425, 0, "Israel"],
  [427, 0, "Qatar"],
  [440, 1, "Japan"],
  [450, 0, "S. Korea"],
  [454, 0, "Hong Kong"],
  [460, 0, "China"],
  [466, 0, "Taiwan"],
  [502, 0, "Malaysia"],
  [505, 0, "Australia"],
  [510, 0, "Indonesia"],
  [515, 0, "Philippines"],
  [520, 0, "Thailand"],
  [525, 0, "Singapore"],
  [530, 0, "N. Zealand"],
  [602, 0, "Egypt"],
  [655, 0, "S. Africa"],
  [722, 0, "Argentina"],
  [724, 0, "Brazil"],
  [730, 0, "Chile"],
  [732, 0, "Colombia"],
];
function tetraCountry(mcc: number): string | undefined {
  return TETRA_COUNTRIES.find(([m, more]) => mcc >= m && mcc <= m + more)?.[2];
}

/** Names longer than 7 letters, by four letters (tetraHunt_countryShort() in the firmware) */
const TETRA_COUNTRY_ABBR: Record<string, string> = {
  "Netherlands": "NETH",
  "Switzerland": "SWIZ",
  "Luxembourg": "LUXB",
  "Lithuania": "LITH",
  "Portugal": "PORT",
  "Bulgaria": "BULG",
  "Slovenia": "SLVN",
  "Slovakia": "SLVK",
  "S. Arabia": "SAUD",
  "S. Korea": "SKOR",
  "Hong Kong": "HKNG",
  "Malaysia": "MALY",
  "Indonesia": "INDO",
  "Philippines": "PHIL",
  "Thailand": "THAI",
  "Singapore": "SING",
  "N. Zealand": "NZLD",
  "S. Africa": "SAFR",
  "Argentina": "ARGE",
  "Colombia": "COLO",
  "Australia": "AUST",
};
/** The network: its name if the list names it, else its country (short when long) and network code, else the two codes (_ui_tetraNetText() in the firmware) */
function tetraNetText(mcc: number, mnc: number, hide = 0, network?: string): string {
  if (network) return network;
  if (hide & 8) return String(mnc);
  const c = tetraCountryShort(mcc);
  return c ? `${c} ${mnc}` : `${mcc}-${mnc}`;
}

/** The cell line text (tetraHunt_cellText() in the firmware, or the list's network name ahead of it, as _ui_tetraLaText() prefers it): country, network, location area, each left out by its hide bit (1 country, 2 network, 4 LA); bit 8: the network as its code alone, no country; all hidden shows the LA */
function tetraCellText(mcc: number, mnc: number, la: number | string, hide: number, network?: string): string {
  if (network && !(hide & 2)) return hide & 4 ? network : `${network} LA ${la}`;
  const h = (hide & 7) === 7 ? 3 : hide & 7;
  const country = tetraCountryShort(mcc);
  const mncOnly = (hide & 8) !== 0 && !(h & 2);
  const showCountry = !(h & 1) && country !== undefined && !mncOnly;
  const parts: string[] = [];
  if (showCountry) parts.push(country);
  if (!(h & 2)) parts.push(showCountry || mncOnly ? String(mnc) : `${mcc}-${mnc}`);
  if (!(h & 4)) parts.push(`LA ${la}`);
  return parts.join(" ");
}

function tetraCountryShort(mcc: number): string | undefined {
  const name = tetraCountry(mcc);
  if (name === undefined || name.length <= 7) return name;
  return TETRA_COUNTRY_ABBR[name] ?? name;
}

function drawTetra(g: Gfx, d: ScreenData, alarm: boolean, f: Frame) {
  const st = d.st, inf = d.inf;
  const col = (c: Color) => (alarm ? WHITE : c);
  const sync = st.sync === "1";
  const callShown = sync && st.call === "1";
  const where = inf.dl ? inf.dln || tetraCellText(n(st.mcc), n(st.mnc), inf.la ?? "", n(st.tch), st.netn) : tetraNetText(n(st.mcc), n(st.mnc), n(st.tch), st.netn);

  if (callShown) {
    // Read from the left: the kind of call and how long it talks, the group
    // large, its name and who talks; the cell and the carrier at the bottom
    raise(f, 2);
    const group = st.g === "1";
    const prefix = group ? "G " : "";
    const hz = n(inf.fol) || n(st.f);
    const c: Card = {
      // Joined mid-call, the called party not heard yet: not claimed to be a
      // group or a private call
      label: st.emg === "1" ? "EMERGENCY" : st.alarm === "1" ? "ALARM CALL" : !st.dst || (!group && st.gk === "0") ? "CALL" : group ? "GROUP CALL" : "PRIVATE CALL",
      labelColor: col(!st.dst ? MUTED : group ? GROUP : HEARD),
      state: "Idle",
      stateColor: col(MUTED),
      dst: st.dst ? `${prefix}${st.dst}` : `${prefix}-`,
      dstColor: col(WHITE),
      name: st.dst ? st.dstn : undefined,
      src: st.src ? st.srcn || st.src : null,
      place: `${where.slice(0, 24)}  ${mhz5(hz)}`,
      plain: alarm,
    };
    c.lock = st.enc === "1";
    if (st.enc === "1" && st.dec !== "1") {
      c.state = "Encrypted";
      c.stateColor = col(WARN);
    } else if (st.voice === "1") {
      c.state = duration(n(st.va) + d.stAge);
      c.stateColor = col(TALK);
      c.speaker = true;
    }
    callCard(g, c);
    return;
  }

  // _ui_drawTetraIdle(): the header (channel, filter, zone), the body lower
  // line 1 is the filter's; the small line the last call's unless it says
  // something else (scanning, the cell just left)
  let call = true;
  const freq = mhz5(n(st.f));
  const channel = "";
  const width = SCREEN_W - 2 * PAD;
  const searching = inf.srch === "1";
  // The mode is on the status bar: no T before the station, no mast beside it
  if (searching || !sync) raise(f, 3);
  const filt = d.inf.flt && d.inf.flti !== "0" ? `TG ${d.inf.flt}` : "";
  header(g, d, f, "");
  if (!sync || searching) bigNum = null;
  if (searching && inf.hunt !== undefined) {
    // hunting for a cell on frequencies nothing is known about
    tetraBigLine(g, BIG_Y + bodyOff(), "u16", "", MUTED, "hunting", WARN);
    call = false;
    g.print(PAD, SMALL_Y + bodyOff(), "u8", "left", WARN, `${inf.hunta === "2" ? "range" : inf.hunta === "1" ? "all bands" : "nearby"} ${inf.hunt}%`);
  } else if (!sync) {
    tetraBigLine(g, BIG_Y + bodyOff(), "u16", "", MUTED, searching ? "scanning" : "searching", searching ? WARN : MUTED);
    const text = st.ch ? fit(g, "u8", width, "", st.ch, "") : `${channel}${freq}`;
    // a frequency of no channel: the detail line has it, the filter stays
    if (searching && st.ch) {
      call = false;
      freqTail(g, 0, SMALL_Y + bodyOff(), "u8", MUTED, text);
    }
  } else {
    if (!inf.dl) {
      tetraBigLine(g, BIG_Y + bodyOff(), "u16", "", MUTED, `${tetraNetText(n(st.mcc), n(st.mnc), n(st.tch), st.netn)} CC ${inf.cc ?? 0}`, WHITE);
    } else {
      const moved = inf.mv !== undefined && n(inf.mv) + d.infAge < 5000;
      let text: string;
      if (moved) {
        tetraBigLine(g, BIG_Y + bodyOff(), "u16", null, VOICE, where, VOICE);
        text = inf.pdl ? fit(g, "u8", width, "from ", inf.pdln || "", "") : `${channel}${freq}`;
      } else {
        tetraBigLine(g, BIG_Y + bodyOff(), "u16", "", MUTED, where, WHITE);
        text = `${channel}${freq}`;
      }
      if (searching && !moved) {
        call = false;
        g.print(PAD, SMALL_Y + bodyOff(), "u8", "left", WARN, "scanning");
      } else if (moved) {
        call = false;
        freqTail(g, 0, SMALL_Y + bodyOff(), "u8", MUTED, text);
        if (inf.aenc === "1") g.print(PAD, SMALL_Y + bodyOff(), "u8", "right", WARN, "enc");
      }
    }
  }

  // below the cell, where the frequency was: the filter, unless that line
  // says something else
  if (call) g.print(PAD, SMALL_Y + bodyOff(), "u8", "left", filt ? [245, 181, 36] : MUTED, cut(g, "u8", filt || "All talkgroups", width));
  // The detail line: the frequency (VFO, or always with Show freq) or the
  // network, then colour code, load, neighbours as they fit; the frequency
  // correction on the right, green while it measures
  {
    const y = SMALL_Y + bodyOff() + 13;
    let room = width;
    let afc = "";
    if (st.afc !== undefined) afc = st.afc === "off" ? "AFC off" : `AFC ${n(st.afc) >= 0 ? "+" : ""}${n(st.afc)}`;
    if (afc) room -= g.width("u6", afc) + 8;
    const showFreq = st.vm !== "1" || st.tfa === "1";
    let left = showFreq ? freq : "";
    if (sync && inf.dl !== undefined) {
      const load = ["", "low", "med", "high"][n(st.load ?? inf.load)] ?? "";
      const nb = n(st.nb ?? inf.nb);
      const seg = [...(showFreq ? [] : [tetraNetText(n(st.mcc), n(st.mnc), n(st.tch), st.netn)]), `CC ${inf.cc ?? 0}`, ...(load ? [load] : []), ...(nb ? [`${nb} nb`] : [])];
      for (const s of seg) {
        const t = left ? `${left}  ${s}` : s;
        if (g.width("u6", t) > room) break;
        left = t;
      }
    }
    // the frequency's last 2 digits small, as in the other modes
    if (left && showFreq) {
      const x = freqTail(g, PAD, y, "u6", MUTED, freq);
      if (left.length > freq.length) g.print(x, y, "u6", "left", MUTED, left.slice(freq.length));
    } else if (left) g.print(PAD, y, "u6", "left", MUTED, left);
    if (afc) g.print(PAD, y, "u6", "right", st.afw === "1" ? [60, 255, 120] : MUTED, afc);
  }
  const L1 = LINE1 + 2 + (hdr ? 10 : 0);

  // _ui_drawTetraLine1(): the last SDS, else the last call heard, else the figures
  if (inf.sdss && n(inf.sdsa) + d.infAge < 30000) {
    const label = fit(g, "u8", width / 2, "", inf.sdsn || inf.sdss, ":");
    const wl = g.width("u8", label) + g.width("u8", " ");
    g.print(PAD, L1, "u8", "left", WHITE, label);
    const room = width - wl;
    const window = Math.max(1, Math.min(31, Math.floor(room / g.width("u8", "0"))));
    const msg = cut(g, "u8", scroll(`${inf.sds ?? ""}   `, window, d.now, 100), room);
    g.print(PAD + wl, L1, "u8", "left", SDS_TEXT, msg);
    return;
  }
  if (d.set?.tlast === "0") return;
  if (d.lastHeard) {
    const name = d.lastHeard.name;
    const suffix = ` ${age(d.now - d.lastHeard.at)} ago`;
    const ws = g.width("u8", suffix);
    const wn = g.width("u8", name);
    if (wn + ws <= width) {
      const x = PAD;
      g.print(x, L1, "u8", "left", HEARD, name);
      g.print(x + wn, L1, "u8", "left", MUTED, suffix);
    } else {
      const room = width - ws;
      const window = Math.max(1, Math.min(23, Math.floor((room * name.length) / wn)));
      g.print(PAD, L1, "u8", "left", HEARD, cut(g, "u8", scroll(name, window, d.now, 250), room));
      g.print(PAD + width - ws, L1, "u8", "left", MUTED, suffix);
    }
    return;
  }
  // Nothing heard yet
  g.print(PAD, L1, "u8", "left", MUTED, "No calls yet");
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


const MODE_NAMES: Record<string, string> = { T: "TETRA", D: "DMR", N: "NXDN", P: "P25", M: "M17", S: "D-STAR", Y: "YSF", R: "dPMR" };

/** _ui_drawMainTop(): the T mode's hold or filter, as the status bar's note */
function tetraNote(d: ScreenData, f: Frame) {
  if (d.inf.hold) {
    f.note = `Hold ${d.inf.holdn || d.inf.hold}`;
    f.noteActive = true;
  }
}

/** _ui_drawMainTop(): D, N and P mode's held talkgroup (inf hold) */
function heldNote(d: ScreenData, f: Frame) {
  if (d.inf.hold) {
    f.note = `Hold ${d.inf.hold}`;
    f.noteActive = true;
  }
}

/** _ui_drawMainTop(): memory mode in a zone (st zn), when no other note */
export function zoneNote(d: ScreenData, f: Frame) {
  if (!f.note && d.st.zn && d.st.vm === "1") {
    // "-": zones in the list, in none of them
    const none = d.st.zn === "-";
    f.note = none ? "No zone" : `Zone ${d.st.zn}`;
    f.noteActive = false;
    f.noteZone = !none;
  }
}

/** _ui_frameZoneLocked(): memory mode in a zone, no way to the VFO */
const zoneLocked = (d: ScreenData) => d.st.vm === "1" && !!d.st.zn && d.st.zn !== "-";

/** _ui_frameBusy(): PTT refused by the busy lockout, a red band over the body */
function busyBand(g: Gfx) {
  const h = 63, top = TOP_H + 21;
  g.rect(0, top, SCREEN_W, h, [200, 30, 36]);
  g.rect(0, top, SCREEN_W, 2, WHITE);
  g.rect(0, top + h - 2, SCREEN_W, 2, WHITE);
  const text = "CHANNEL BUSY";
  const big = (["u16", "u12", "u10", "u8"] as const).find((f) => g.width(f, text) <= SCREEN_W - 6) ?? "u8";
  g.print(0, top + 31, big, "center", WHITE, text);
  g.print(0, top + 50, "u8", "center", WHITE, "Release PTT");
}

/** _ui_frameRedLabel(): what red does on the main screen now */
function redLabel(d: ScreenData, f: Frame) {
  const st = d.st, inf = d.inf;
  if (st.m === "T") {
    if (st.call === "1") return "Stop";
    const sds = !!inf.sdss && n(inf.sdsa) + d.infAge < 30000;
    const moved = inf.mv !== undefined && n(inf.mv) + d.infAge < 5000;
    if (sds || moved) return "Close";
  }
  if (f.pill === 2 && st.m !== "M" && st.m !== "T") return "Stop";
  // red's own short action (enum p2Key); radios before 0.6.1 send none
  const place = zoneLocked(d) ? null : st.vm === "1" ? "VFO" : "Memory";
  if (st.rd === undefined) return st.m === "T" ? "Search" : place;
  const own: Record<string, string | null> = {
    "0": "Replay", "1": "Monitor", "2": "Reverse", "3": st.m === "T" ? "Search" : "Scan",
    "4": "D-Watch", "5": "Power", "6": "Lock", "7": zoneLocked(d) ? null : "Scope", "8": null, "9": "Torch",
    "10": "Hold", "11": "A/B", "12": "Step", "13": "Zones", "14": "Keep f", "16": "Finder", "17": "Tone", "18": "Skip",
  };
  if (st.rd in own) return own[st.rd];
  return place;
}

/** _ui_drawMainVFO() and _ui_drawMainMEM(): the body, then the status bar and footer over it */
export function drawScreen(g: Gfx, d: ScreenData) {
  bigNum = null;
  hdr = false;
  upShift = d.st.m === "T" || d.st.m === "M" ? 0 : 13;
  const alarm = d.st.m === "T" && d.st.sync === "1" && d.st.call === "1" && d.st.alarm === "1";
  const f = newFrame();
  g.clear(alarm ? ALARM_RED : BLACK);
  switch (d.st.m) {
    case "T": {
      tetraNote(d, f);
      drawTetra(g, d, alarm, f);
      // The bars coloured by the phase error: good under 15 %, fair under 30 %
      const pe = n(d.inf.pe);
      f.signal = true;
      f.slevel = n(d.st.sl);
      f.decode = d.st.sync !== "1" ? 0 : pe < 15 ? 1 : pe < 30 ? 2 : 3;
      break;
    }
    case "D":
      drawDmr(g, d, f);
      heldNote(d, f);
      break;
    case "N":
      drawNxdn(g, d, f);
      heldNote(d, f);
      break;
    case "P":
      drawP25(g, d, f);
      heldNote(d, f);
      break;
    case "S":
    case "Y":
      drawDv(g, d, f);
      break;
    case "R":
      drawDpmr(g, d, f);
      break;
    case "M":
      drawM17(g, d, f);
      break;
    default:
      drawFm(g, d, f);
  }
  if (d.st.tx === "1") f.pill = 4;
  else if (d.st.bsy === "1") f.pill = 6;
  else if (d.st.ntx === "1") f.pill = 5;
  if (f.pill === 6) busyBand(g);
  statusBar(g, f, d.st.m === "F" && d.st.am === "1" ? "AM" : d.st.m === "N" && d.st.n96 === "1" ? "NXDN96" : MODE_NAMES[d.st.m] ?? "FM", Math.min(100, n(d.inf.bat)), d.now, n(d.set?.bat ?? "0") & 3);
  footer(g, f.keysSet ? f.green : "Menu", f.keysSet ? f.red : redLabel(d, f));
  if (f.mic >= 0) {
    const w = 40, x = (SCREEN_W - w) >> 1;
    g.rect(x, FOOTER_Y + 4, w, 4, [70, 70, 76]);
    if (f.mic > 0) g.rect(x, FOOTER_Y + 4, Math.floor((w * f.mic) / 255), 4, [229, 72, 77]);
  } else if (f.centre) g.print(0, SCREEN_H - 3, "u6", "center", FOOT_TEXT, f.centre);
}
