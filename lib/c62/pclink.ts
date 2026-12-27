// The C62's PC link (Super62 platform/targets/c62/pclink_c62.h), read from
// the programming cable: the radio's log lines, with packets of speaker audio
// (8 kHz IMA ADPCM) and call status in between.

export const LINK_RATE = 8000;

// On the wire every byte of the link has its top bit set: the radio's log
// and the DSP's debug text are ASCII and can land anywhere in it. After the
// magic, the packet's bits come 7 to a byte, least significant first.
import { parseDisplayList, type DrawItem } from "./radioDraw";
import { ScaledScreen } from "./scaledDraw";
const MAGIC = [0xda, 0xa5, 0xbe, 0xc3];
const TYPE_AUDIO = 1;
const TYPE_STATUS = 2;
const TYPE_INFO = 3;
const TYPE_SETTINGS = 4;
const TYPE_SCREEN = 5;
const TYPE_DRAW = 6;
const TYPE_PATCH = 7;
const HEADER = 4;
const MAX_PAYLOAD = 1000;
const RESTART = 0x01;

export type LinkAudio = { kind: "audio"; seq: number; samples: Int16Array; restart: boolean };
export type LinkStatus = { kind: "status"; fields: Record<string, string> };
/** The slower facts, once a second: cell, neighbours, field test, SDS */
export type LinkInfo = { kind: "info"; fields: Record<string, string> };
export type LinkText = { kind: "text"; line: string };
/** The radio's settings, when asked for ("@g") and when they change */
export type LinkSettings = { kind: "settings"; fields: Record<string, string> };
/** Rows of the radio's screen that changed, as RGBA (pclink_c62.h) */
export type LinkScreen = { kind: "screen"; width: number; height: number; rows: { y: number; rgba: Uint8ClampedArray }[] };
/** The radio's screen as its drawing calls, a whole frame (radioDraw.ts) */
export type LinkDraw = { kind: "draw"; items: DrawItem[] };
/**
 * The RT-950 Pro's screen so far, as a list for scaledDraw.ts. Not whole:
 * pieces of the frame are still to come, or were lost.
 */
export type LinkScaled = { kind: "scaled"; list: Uint8Array; whole: boolean; crc: number };
export type LinkEvent = LinkAudio | LinkStatus | LinkInfo | LinkText | LinkSettings | LinkScreen | LinkDraw | LinkScaled;

/**
 * A screen packet: u8 flags (bit 0 wide runs), u8 width, u8 height, u8
 * palette size, the RGB565 palette, then rows: u8 row, then runs covering
 * it, narrow (index << 4 | length - 1) or wide (length - 1, index).
 */
export function decodeScreen(p: Uint8Array): LinkScreen | null {
  if (p.length < 4) return null;
  const wide = (p[0] & 1) !== 0;
  const width = p[1];
  const height = p[2];
  const n = p[3];
  if (!width || !height || p.length < 4 + 2 * n) return null;
  const pal = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) {
    const c = p[4 + 2 * i] | (p[5 + 2 * i] << 8);
    const r = (c >> 11) & 0x1f, g = (c >> 5) & 0x3f, b = c & 0x1f;
    pal[4 * i] = (r << 3) | (r >> 2);
    pal[4 * i + 1] = (g << 2) | (g >> 4);
    pal[4 * i + 2] = (b << 3) | (b >> 2);
    pal[4 * i + 3] = 255;
  }
  const rows: LinkScreen["rows"] = [];
  let at = 4 + 2 * n;
  while (at < p.length) {
    const y = p[at++];
    if (y >= height) return null;
    const rgba = new Uint8ClampedArray(width * 4);
    let x = 0;
    while (x < width) {
      let len: number, idx: number;
      if (wide) {
        if (at + 2 > p.length) return null;
        len = p[at] + 1;
        idx = p[at + 1];
        at += 2;
      } else {
        if (at >= p.length) return null;
        len = (p[at] & 0x0f) + 1;
        idx = p[at] >> 4;
        at++;
      }
      if (idx >= n || x + len > width) return null;
      for (let k = 0; k < len; k++, x++) rgba.set(pal.subarray(4 * idx, 4 * idx + 4), 4 * x);
    }
    rows.push({ y, rgba });
  }
  return { kind: "screen", width, height, rows };
}

/** CRC-16/CCITT-FALSE */
export function crc16(data: Uint8Array, start: number, end: number): number {
  let crc = 0xffff;
  for (let i = start; i < end; i++) {
    crc ^= data[i] << 8;
    for (let b = 0; b < 8; b++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc;
}

const STEPS = [
  7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118,
  130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060,
  1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484,
  7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767,
];
const INDEX_STEP = [-1, -1, -1, -1, 2, 4, 6, 8];

/** IMA ADPCM, two samples a byte, low nibble first, from the given state */
export function decodeAdpcm(data: Uint8Array, count: number, pred: number, index: number): Int16Array {
  const out = new Int16Array(count);
  for (let i = 0; i < count; i++) {
    const code = (data[i >> 1] >> ((i & 1) * 4)) & 15;
    const step = STEPS[index];
    let delta = step >> 3;
    if (code & 4) delta += step;
    if (code & 2) delta += step >> 1;
    if (code & 1) delta += step >> 2;
    pred += code & 8 ? -delta : delta;
    if (pred > 32767) pred = 32767;
    if (pred < -32768) pred = -32768;
    index += INDEX_STEP[code & 7];
    if (index < 0) index = 0;
    if (index > 88) index = 88;
    out[i] = pred;
  }
  return out;
}

/** "key=value" fields, separated by tabs */
function parseStatus(text: string): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const part of text.split("\t")) {
    const eq = part.indexOf("=");
    if (eq > 0) fields[part.slice(0, eq)] = part.slice(eq + 1);
  }
  return fields;
}

const ANSI = /\x1b\[[0-9;]*m/g;

/**
 * Bytes in, events out. Bytes below 0x80 are text, cut into lines; the
 * others are the link, decoded on their own. A packet with a bad CRC is
 * dropped.
 */
export class LinkParser {
  private line: number[] = [];
  /** The last four link bytes, to find the magic */
  private recent = [0, 0, 0, 0];
  private inPacket = false;
  private acc = 0;
  private bits = 0;
  private packet: number[] = [];
  private need = HEADER;
  /** Packets dropped for a bad CRC or a bad length */
  badPackets = 0;
  /** The drawing frame being put together from its parts */
  private drawFrame = -1;
  private drawParts: (Uint8Array | undefined)[] = [];
  private scaled = new ScaledScreen();

  push(chunk: Uint8Array, emit: (e: LinkEvent) => void) {
    for (const b of chunk) {
      if (b < 0x80) this.text(b, emit);
      else this.link(b, emit);
    }
  }

  private link(b: number, emit: (e: LinkEvent) => void) {
    this.recent.shift();
    this.recent.push(b);
    if (this.recent.every((v, i) => v === MAGIC[i])) {
      // A new packet, even if the last one was cut short
      if (this.inPacket) this.badPackets++;
      this.inPacket = true;
      this.acc = 0;
      this.bits = 0;
      this.packet = [];
      this.need = HEADER;
      return;
    }
    if (!this.inPacket) return;
    this.acc |= (b & 0x7f) << this.bits;
    this.bits += 7;
    while (this.bits >= 8 && this.packet.length < this.need) {
      this.packet.push(this.acc & 0xff);
      this.acc >>>= 8;
      this.bits -= 8;
      if (this.packet.length === HEADER) {
        const n = this.packet[2] | (this.packet[3] << 8);
        if (n > MAX_PAYLOAD) {
          this.badPackets++;
          this.inPacket = false;
          return;
        }
        this.need = HEADER + n + 2;
      }
    }
    if (this.packet.length === this.need && this.need > HEADER) {
      this.inPacket = false;
      const p = Uint8Array.from(this.packet);
      const n = this.need - HEADER - 2;
      if ((p[HEADER + n] | (p[HEADER + n + 1] << 8)) !== crc16(p, 0, HEADER + n)) {
        this.badPackets++;
        return;
      }
      this.packet_(p[0], p.subarray(HEADER, HEADER + n), emit);
    }
  }

  private text(byte: number, emit: (e: LinkEvent) => void) {
    if (byte === 0x0a) {
      const line = String.fromCharCode(...this.line).replace(/\r$/, "").replace(ANSI, "");
      this.line = [];
      if (line.trim()) emit({ kind: "text", line });
    } else if (this.line.length < 512) {
      this.line.push(byte >= 0x20 || byte === 0x1b || byte === 0x0d ? byte : 0x3f);
    }
  }

  private packet_(type: number, p: Uint8Array, emit: (e: LinkEvent) => void) {
    const v = new DataView(p.buffer, p.byteOffset, p.byteLength);
    if (type === TYPE_AUDIO && p.length >= 8) {
      const count = Math.min(v.getUint16(2, true), (p.length - 8) * 2);
      emit({
        kind: "audio",
        seq: v.getUint16(0, true),
        samples: decodeAdpcm(p.subarray(8), count, v.getInt16(4, true), Math.min(p[6], 88)),
        restart: (p[7] & RESTART) !== 0,
      });
    } else if (type === TYPE_STATUS) {
      emit({ kind: "status", fields: parseStatus(String.fromCharCode(...p)) });
    } else if (type === TYPE_INFO) {
      emit({ kind: "info", fields: parseStatus(String.fromCharCode(...p)) });
    } else if (type === TYPE_SETTINGS) {
      emit({ kind: "settings", fields: parseStatus(String.fromCharCode(...p)) });
    } else if (type === TYPE_SCREEN) {
      const screen = decodeScreen(p);
      if (screen) emit(screen);
    } else if (type === TYPE_PATCH) {
      const s = this.scaled;
      if (s.apply(p, crc16)) emit({ kind: "scaled", list: s.list(), whole: s.whole, crc: s.crc });
    } else if (type === TYPE_DRAW && p.length >= 4) {
      // u16 frame, u8 part, u8 parts, then that part of the list
      const frame = v.getUint16(0, true), part = p[2], parts = p[3];
      if (frame !== this.drawFrame || this.drawParts.length !== parts) {
        this.drawFrame = frame;
        this.drawParts = new Array(parts).fill(undefined);
      }
      if (part >= parts) return;
      this.drawParts[part] = p.slice(4);
      if (this.drawParts.some((x) => x === undefined)) return;
      const all = new Uint8Array(this.drawParts.reduce((n, x) => n + x!.length, 0));
      let at = 0;
      for (const x of this.drawParts) {
        all.set(x!, at);
        at += x!.length;
      }
      this.drawFrame = -1;
      const items = parseDisplayList(all);
      if (items) emit({ kind: "draw", items });
    }
  }
}

/** 16-bit mono WAV of 8 kHz samples */
export function wavFile(chunks: Int16Array[], rate = LINK_RATE): Blob {
  const n = chunks.reduce((s, c) => s + c.length, 0);
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const str = (at: number, s: string) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  str(0, "RIFF");
  v.setUint32(4, 36 + n * 2, true);
  str(8, "WAVE");
  str(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, "data");
  v.setUint32(40, n * 2, true);
  let at = 44;
  for (const c of chunks)
    for (const s of c) {
      v.setInt16(at, s, true);
      at += 2;
    }
  return new Blob([buf], { type: "audio/wav" });
}
