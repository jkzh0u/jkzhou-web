// The C62 channel list compiler, in the browser: a port of Super62's
// scripts/chlist.py (GPL-3.0-or-later), the same entries and the same image
// byte for byte. NXDN_CHANNEL, NXDN_ID, P25_CHANNEL, P25_TG, DSTAR_CHANNEL, YSF_CHANNEL
// and DPMR_CHANNEL
// entries are
// left out unless asked for, as the released firmware has no NXDN or P25 mode.

import { dpmrParseId } from "./dpmrId";
import { packRpt } from "./dstarRpt";

export class ListError extends Error {}

const VERSION = 2;
const HEADER_SIZE = 32;
const MAX_FILTERS = 30;
const OPMODES: Record<string, number> = {
  OPMODE_FM: 1,
  OPMODE_DMR: 2,
  OPMODE_M17: 3,
  OPMODE_TETRA: 4,
  OPMODE_NXDN: 5,
  OPMODE_P25: 6,
  OPMODE_DSTAR: 7,
  OPMODE_YSF: 8,
  OPMODE_DPMR: 9,
};
const BW_12_5 = 0;
const BW_25 = 1;
const TONE_ON = 0x80;
const RX_DCS = 0x01;
const TX_DCS = 0x02;
const RX_DCS_INV = 0x04;
const TX_DCS_INV = 0x08;
// prettier-ignore
const DCS = [
  0o23, 0o25, 0o26, 0o31, 0o32, 0o36, 0o43, 0o47, 0o51, 0o53, 0o54, 0o65,
  0o71, 0o72, 0o73, 0o74, 0o114, 0o115, 0o116, 0o122, 0o125, 0o131,
  0o132, 0o134, 0o143, 0o145, 0o152, 0o155, 0o156, 0o162, 0o165, 0o172,
  0o174, 0o205, 0o212, 0o223, 0o225, 0o226, 0o243, 0o244, 0o245, 0o246,
  0o251, 0o252, 0o255, 0o261, 0o263, 0o265, 0o266, 0o271, 0o274, 0o306,
  0o311, 0o315, 0o325, 0o331, 0o332, 0o343, 0o346, 0o351, 0o356, 0o364,
  0o365, 0o371, 0o411, 0o412, 0o413, 0o423, 0o431, 0o432, 0o445, 0o446,
  0o452, 0o454, 0o455, 0o462, 0o464, 0o465, 0o466, 0o503, 0o506, 0o516,
  0o523, 0o526, 0o532, 0o546, 0o565, 0o606, 0o612, 0o624, 0o627, 0o631,
  0o632, 0o654, 0o662, 0o664, 0o703, 0o712, 0o723, 0o731, 0o732, 0o734,
  0o743, 0o754,
];
// prettier-ignore
const CTCSS = [
  670, 693, 719, 744, 770, 797, 825, 854, 885, 915, 948, 974, 1000,
  1035, 1072, 1109, 1148, 1188, 1230, 1273, 1318, 1365, 1413, 1462,
  1514, 1567, 1598, 1622, 1655, 1679, 1713, 1738, 1773, 1799, 1835,
  1862, 1899, 1928, 1966, 1995, 2035, 2065, 2107, 2181, 2257, 2291,
  2336, 2418, 2503, 2541,
];
const RX_ONLY = 0x01;
const CONTROL = 0x02; // NXDN_CHANNEL CC: a trunked system's control channel
const TRAFFIC = 0x04; // NXDN_CHANNEL TRUNK: one of its traffic channels
const NXDN96 = 0x08; // NXDN_CHANNEL NXDN96: 9600 bit/s, not NXDN48's 4800
// NXDN_CHANNEL NXDN96, TX: transmits. RX_ONLY stays set, for firmware that
// would send NXDN48 there
const NXDN96_TX = 0x10;
// DPMR_CHANNEL TX: transmits. RX_ONLY stays set, for firmware that can't
const DPMR_TX = 0x10;
const TF_ALARM = BigInt(1);
const TF_SAVE = BigInt(0x80000000);
const MAX_PRIORITY = 15;
/** A radio (ISSI), not a talkgroup (GSSI): the bit above the priority */
const TF_ISSI = BigInt(16) << BigInt(32);
const SSI_MASK = 0xffffff;
const TF_EVERY = BigInt(0x7ffffffe);
const MACROS = [
  "CPS_CHANNEL",
  "FM_CHANNEL",
  "TETRA_FILTER",
  "TETRA_ID",
  "TETRA_LA",
  "TETRA_MNC",
  "TETRA_ID_RANGE",
  "DMR_ID",
  "DMR_CHANNEL",
  "NXDN_CHANNEL",
  "NXDN_ID",
  "P25_CHANNEL",
  "P25_TG",
  "DSTAR_CHANNEL",
  "YSF_CHANNEL",
  "M17_CHANNEL",
  "DPMR_CHANNEL",
  "KEY",
  "ZONE",
];
/** NXDN names sit with the DMR ones, marked in the ID's top byte */
const NXDN_NAME_FLAG = 1 << 24;
/** P25 talkgroups too: bit 25, then their flags (core/chlist.h). Added, not
 *  or'd: P25_ENC is bit 31 */
const P25_NAME_FLAG = 2 ** 25;
const P25_PRIO_SHIFT = 26;
const P25_SKIP = 2 ** 30;
const P25_ENC = 2 ** 31;
const DMR_VERSION = 2;
const DMR_HEADER_SIZE = 20;
// NXDN and P25 talkgroups' filters, after the DMR extension
const TGF_VERSION = 1;
const TGF_HEADER_SIZE = 16;
const DMR_KEY_ID = 1;
// Privacy keys (KEY), after the talkgroup filters (core/chlist.h)
const KEYS_VERSION = 2;
const KEYS_HEADER_SIZE = 16;
/** Zones: an extension after the privacy keys (core/chlist.h) */
const ZONE_VERSION = 1;
const ZONE_HEADER_SIZE = 16;
const MAX_ZONES = 64;
/** scan lists (SL, SKIP): an extension after the zones (core/chlist.h) */
const SCAN_VERSION = 1;
const SCAN_HEADER_SIZE = 16;
export const SCAN_LISTS = 15;
export const SCAN_SKIP = 0x01;
/** TETRA network names (TETRA_MNC): an extension after the scan lists
 *  (core/chlist.h) */
const MNC_VERSION = 1;
const MNC_HEADER_SIZE = 16;
const KEY_EVERY = 0xffff;
/** enum keyringProto and enum keyringAlg (core/keyring.h) */
const KEY_PROTOS: Record<string, number> = { DMR: 0, NXDN: 1, P25: 2, TETRA: 3, DPMR: 4 };
const KEY_PROTO_MODES: Record<string, number> = { DMR: 2, NXDN: 5, P25: 6, TETRA: 4, DPMR: 9 };
const KEY_ALGS: Record<string, { code: number; proto: string | string[] }> = {
  SCRAMBLER: { code: 1, proto: ["NXDN", "DPMR"] },
  BP: { code: 2, proto: "DMR" },
  TEA1: { code: 4, proto: "TETRA" },
  TEA2: { code: 5, proto: "TETRA" },
  TEA3: { code: 6, proto: "TETRA" },
  AES256: { code: 7, proto: ["DMR", "P25"] },
  HBP: { code: 8, proto: "DMR" },
};
/** KEYRING_ALG_TEA1_SHORT (core/keyring.h): TEA1's own already-reduced
 *  32-bit key register (e.g. recovered off-air with a tool such as
 *  sq5bpf's TEAtime), KEY(TETRA, TEA1, 0, short:XXXXXXXX). TEA2/3 are
 *  different ciphers and do not share this weakness. */
const KEY_ALG_TEA1_SHORT = 9;
/** Largest image the C62's channel partition holds */
export const MAX_IMAGE_SIZE = 0x10000;

type Entry = { line: number; name: string; args: string[] };

/** takes a channel's SL(n) and SKIP out of its words, as chlist.py */
export function scanWords(line: number, args: string[]): { args: string[]; list: number; skip: boolean } {
  let list = 0;
  let skip = false;
  const rest = args.filter((a) => {
    const m = /^SL\((.+)\)$/.exec(a.trim());
    if (m) {
      if (list) throw new ListError(`line ${line}: SL() twice`);
      list = Number(num(m[1], line));
      if (!(list >= 1 && list <= SCAN_LISTS)) throw new ListError(`line ${line}: scan list ${list}: 1 to ${SCAN_LISTS}`);
      return false;
    }
    if (a.trim() === "SKIP") {
      skip = true;
      return false;
    }
    return true;
  });
  return { args: rest, list, skip };
}

/** Remove C comments and preprocessor lines, keeping strings and lines */
function stripComments(text: string): string {
  const out: string[] = [];
  let i = 0;
  const n = text.length;
  while (i < n) {
    const c = text[i];
    if (c === '"') {
      let j = i + 1;
      while (j < n && text[j] !== '"') j += text[j] === "\\" ? 2 : 1;
      out.push(text.slice(i, j + 1));
      i = j + 1;
    } else if (text.startsWith("/*", i)) {
      let j = text.indexOf("*/", i + 2);
      j = j < 0 ? n : j + 2;
      out.push("\n".repeat((text.slice(i, j).match(/\n/g) ?? []).length));
      i = j;
    } else if (text.startsWith("//", i)) {
      const j = text.indexOf("\n", i);
      i = j < 0 ? n : j;
    } else {
      out.push(c);
      i++;
    }
  }
  return out
    .join("")
    .split("\n")
    .map((l) => (l.trimStart().startsWith("#") ? "" : l))
    .join("\n");
}

function splitArgs(s: string): string[] {
  const args: string[] = [];
  let depth = 0;
  let cur = "";
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === '"') {
      let j = i + 1;
      while (j < s.length && s[j] !== '"') j += s[j] === "\\" ? 2 : 1;
      cur += s.slice(i, j + 1);
      i = j + 1;
      continue;
    }
    if (c === "(") depth++;
    else if (c === ")") depth--;
    else if (c === "," && depth === 0) {
      args.push(cur.trim());
      cur = "";
      i++;
      continue;
    }
    cur += c;
    i++;
  }
  args.push(cur.trim());
  return args;
}

function entries(raw: string): Entry[] {
  const text = stripComments(raw);
  const result: Entry[] = [];
  let i = 0;
  const n = text.length;
  const lineAt = (k: number) => (text.slice(0, k).match(/\n/g) ?? []).length + 1;
  while (i < n) {
    if (/\s/.test(text[i]) || text[i] === ";") {
      i++;
      continue;
    }
    const line = lineAt(i);
    const m = /^[A-Za-z_]\w*/.exec(text.slice(i));
    if (!m) throw new ListError(`line ${line}: unexpected '${text[i]}'`);
    const name = m[0];
    let j = i + name.length;
    while (j < n && /\s/.test(text[j])) j++;
    if (!MACROS.includes(name) || j >= n || text[j] !== "(")
      throw new ListError(`line ${line}: unknown entry ${name}`);
    let k = j + 1;
    let depth = 1;
    while (k < n && depth) {
      if (text[k] === '"') {
        k++;
        while (k < n && text[k] !== '"') k += text[k] === "\\" ? 2 : 1;
      } else if (text[k] === "(") depth++;
      else if (text[k] === ")") depth--;
      k++;
    }
    if (depth) throw new ListError(`line ${line}: ${name}( is not closed`);
    result.push({ line, name, args: splitArgs(text.slice(j + 1, k - 1)) });
    i = k;
  }
  return result;
}

function str(arg: string, line: number): Uint8Array {
  const parts = [...arg.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]);
  if (!parts.length || arg.replace(/"(?:[^"\\]|\\.)*"/g, "").trim())
    throw new ListError(`line ${line}: expected a string, got ${arg}`);
  const s = parts
    .join("")
    .replace(/\\(.)/g, (_, c: string) => ({ n: "\n", t: "\t" })[c] ?? c);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    if (code > 127) throw new ListError(`line ${line}: '${s}': use ASCII characters only`);
    out[i] = code;
  }
  return out;
}

/**
 * An integer expression: numbers, OPMODE_x, TF(x), TF_EVERY, TF_ALARM,
 * TF_SAVE, TF_ISSI, TF_PRIORITY(n), with | + - * << and parentheses.
 * TF_PRIORITY(n) gives n << 32, above the 32-bit filter mask.
 */
function num(arg: string, line: number, filters?: Map<string, number>): bigint {
  let expr = arg.replace(/\bTF_PRIORITY\s*\(\s*(\w+)\s*\)/g, (_, p: string) => {
    const n = Number(p.startsWith("0x") || p.startsWith("0X") ? parseInt(p, 16) : parseInt(p, 10));
    if (!(n >= 1 && n <= MAX_PRIORITY) || !/^(0[xX][0-9a-fA-F]+|\d+)$/.test(p))
      throw new ListError(`line ${line}: TF_PRIORITY(${p}): priority 1 to ${MAX_PRIORITY}`);
    return String(BigInt(n) << BigInt(32));
  });
  if (/\bTF_PRIORITY\b/.test(expr))
    throw new ListError(
      `line ${line}: TF_PRIORITY needs a number, TF_PRIORITY(1) to TF_PRIORITY(${MAX_PRIORITY})`,
    );
  expr = expr.replace(/\bTF\s*\(\s*([A-Za-z_]\w*)\s*\)/g, (_, f: string) => {
    if (!filters || !filters.has(f)) throw new ListError(`line ${line}: unknown filter ${f}`);
    return String(BigInt(1) << BigInt(filters.get(f)!));
  });
  const names: Record<string, bigint> = {
    TF_EVERY,
    TF_ALARM,
    TF_SAVE,
    TF_ISSI,
  };
  for (const [k, v] of Object.entries(OPMODES)) names[k] = BigInt(v);

  // Tokens, then precedence climbing as Python: * then + - then << then |
  const bad = () => new ListError(`line ${line}: cannot read ${arg}`);
  const tokens: string[] = [];
  const re = /\s*(0[xX][0-9a-fA-F]+|\d+)[uUlL]*|\s*([A-Za-z_]\w*)|\s*(<<|[|+\-*()])|\s+$/y;
  let at = 0;
  while (at < expr.length) {
    re.lastIndex = at;
    const m = re.exec(expr);
    if (!m) throw bad();
    if (m[1] !== undefined) tokens.push(m[1]);
    else if (m[2] !== undefined) tokens.push(m[2]);
    else if (m[3] !== undefined) tokens.push(m[3]);
    at = re.lastIndex;
    if (m[0] === "") throw bad();
  }
  let p = 0;
  const prec: Record<string, number> = { "|": 1, "<<": 2, "+": 3, "-": 3, "*": 4 };
  const atom = (): bigint => {
    const t = tokens[p++];
    if (t === undefined) throw bad();
    if (t === "(") {
      const v = expression(1);
      if (tokens[p++] !== ")") throw bad();
      return v;
    }
    if (/^(0[xX][0-9a-fA-F]+|\d+)$/.test(t)) {
      // Python reads 010 as an error, and so does this
      if (/^0\d/.test(t)) throw bad();
      return BigInt(t);
    }
    if (t in names) return names[t];
    throw bad();
  };
  const expression = (min: number): bigint => {
    let left = atom();
    for (;;) {
      const op = tokens[p];
      if (op === undefined || !(op in prec) || prec[op] < min) return left;
      p++;
      const right = expression(prec[op] + 1);
      if (op === "|") left = left | right;
      else if (op === "<<") left = left << right;
      else if (op === "+") left = left + right;
      else if (op === "-") left = left - right;
      else left = left * right;
    }
  };
  const v = expression(1);
  if (p !== tokens.length) throw bad();
  return v;
}

function tone(arg: string, line: number): [number, boolean, boolean] {
  const m = /^\s*D([0-7]{3})([NIni]?)\s*$/.exec(arg);
  if (m) {
    const code = parseInt(m[1], 8);
    const i = DCS.indexOf(code);
    if (i < 0) throw new ListError(`line ${line}: ${arg}: not a standard DCS code`);
    return [TONE_ON | i, true, m[2].toUpperCase() === "I"];
  }
  const v = Number(num(arg, line));
  if (v === 0) return [0, false, false];
  const i = CTCSS.indexOf(v);
  if (i < 0) {
    const near = CTCSS.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));
    throw new ListError(
      `line ${line}: ${arg}: not a CTCSS tone (tenths of Hz; nearest ${Math.floor(near / 10)}.${near % 10} Hz is ${near})`,
    );
  }
  return [TONE_ON | i, false, false];
}

function ssi(arg: string, line: number): number {
  const v = num(arg, line);
  if (v < BigInt(0) || v > BigInt(SSI_MASK)) throw new ListError(`line ${line}: ${arg}: an SSI is 0 to ${SSI_MASK}`);
  return Number(v);
}

function freqOf(arg: string, line: number, zero = false): number {
  const v = num(arg, line);
  if (v < (zero ? BigInt(0) : BigInt(1)) || v >= BigInt(1) << BigInt(32)) throw new ListError(`line ${line}: bad frequency ${arg}`);
  return Number(v);
}

type Channel = {
  rx: number;
  tx: number;
  name: Uint8Array;
  mode: number;
  bw: number;
  flags: number;
  rxt: number;
  txt: number;
  tflags: number;
  // The 2 spare bytes: a P25 channel's radio ID or a dPMR one's called ID,
  // high 16 bits; a D-STAR repeater's
  ext?: number;
};

type Parsed = {
  channels: Channel[];
  filterNames: Uint8Array[];
  ids: { ident: number; name: Uint8Array; mask: number; prio: number }[];
  las: { la: number; name: Uint8Array }[];
  /** TETRA_MNC entries: a network's name, by its MCC and MNC */
  mncs: { mcc: number; mnc: number; name: Uint8Array }[];
  ranges: { first: number; last: number; fmt: Uint8Array; base: number; mask: number; prio: number }[];
  dmr: Map<number, Uint8Array>;
  keys: { channel: number; keyId: number; key: Uint8Array }[];
  /** NXDN and P25 talkgroup filter masks, by key (the ID and its mode's bit) */
  tgf: Map<number, number>;
  /** KEY entries: channel index or KEY_EVERY, protocol, algorithm, key ID,
   *  5 key bytes */
  pkeys: { channel: number; proto: number; alg: number; keyId: number; keyLen: number; key: Uint8Array }[];
  /** ZONE entries: name and channel indexes, in the order first named */
  zones: { name: Uint8Array; channels: number[] }[];
  /** SL and SKIP, by channel index */
  scan: { channel: number; list: number; flags: number }[];
  /** Where each of the text's channels went, -1 for one left out: CH(n) */
  placed: number[];
  skippedNxdn: number;
  skippedP25: number;
  skippedDv: number;
};

const WANT: Record<string, number> = {
  CPS_CHANNEL: 3,
  FM_CHANNEL: 6,
  TETRA_FILTER: 2,
  TETRA_ID: 3,
  TETRA_LA: 2,
  TETRA_MNC: 3,
  TETRA_ID_RANGE: 5,
  DMR_ID: 2,
  DMR_CHANNEL: 3,
  NXDN_CHANNEL: 2,
  NXDN_ID: 2,
  P25_CHANNEL: 2,
  P25_TG: 2,
  DSTAR_CHANNEL: 2,
  YSF_CHANNEL: 2,
  M17_CHANNEL: 2,
  DPMR_CHANNEL: 2,
};

/** A P25 talkgroup's flags: P25_SKIP, P25_ENC, P25_PRIORITY(n), TF(ID),
 *  TF_EVERY, joined with |, or 0; the flags and the filter mask */
function p25TgFlags(arg: string, line: number, filters: Map<string, number>): { flags: number; mask: number } {
  let v = 0;
  let mask = 0;
  for (const raw of arg.split("|")) {
    const part = raw.trim();
    if (/^(TF\s*\(\s*[A-Za-z_]\w*\s*\)|TF_EVERY)$/.test(part)) {
      mask = (mask | Number(num(part, line, filters) & BigInt(0xffffffff))) >>> 0;
      continue;
    }
    const m = /^P25_PRIORITY\s*\(\s*(\w+)\s*\)$/.exec(part);
    if (m) {
      const n = /^(0x[0-9a-f]+|0o[0-7]+|0b[01]+|[1-9]\d*|0)$/i.test(m[1]) ? Number(m[1]) : 0;
      if (!(n >= 1 && n <= MAX_PRIORITY)) throw new ListError(`line ${line}: ${part}: priority 1 to ${MAX_PRIORITY}`);
      v += n * 2 ** P25_PRIO_SHIFT;
    } else if (part === "P25_SKIP") {
      if (!(v % 2 ** 31 >= P25_SKIP)) v += P25_SKIP;
    } else if (part === "P25_ENC") {
      if (v < P25_ENC) v += P25_ENC;
    } else if (part !== "0") {
      throw new ListError(`line ${line}: '${part}': P25_SKIP, P25_ENC, P25_PRIORITY(n) or TF(filter)`);
    }
  }
  return { flags: v, mask };
}

function parse(text: string, nxdn: boolean): Parsed {
  const out: Parsed = {
    channels: [],
    filterNames: [],
    ids: [],
    las: [],
    mncs: [],
    ranges: [],
    dmr: new Map(),
    keys: [],
    tgf: new Map(),
    pkeys: [],
    zones: [],
    scan: [],
    placed: [],
    skippedNxdn: 0,
    skippedP25: 0,
    skippedDv: 0,
  };
  const filters = new Map<string, number>();
  const items = entries(text);
  const decoder = new TextDecoder();

  for (const { line, name, args } of items) {
    if (name !== "TETRA_FILTER") continue;
    if (args.length !== 2) throw new ListError(`line ${line}: TETRA_FILTER(ID, "Name")`);
    if (filters.has(args[0])) throw new ListError(`line ${line}: filter ${args[0]} twice`);
    if (filters.size === MAX_FILTERS) throw new ListError(`line ${line}: at most 30 filters`);
    filters.set(args[0], filters.size + 1);
    out.filterNames.push(str(args[1], line));
  }

  // ZONE("Name"): the channels after it are in that zone, up to the next
  // ZONE; ZONE("A", "B"): in both; ZONE() ends one; a name given again adds
  // to it
  let zones: Parsed["zones"] = [];
  const pushChannel = out.channels.push.bind(out.channels);
  // the SL and SKIP of the entry being read
  let scan = { list: 0, skip: false };
  out.channels.push = (...c: Parsed["channels"]) => {
    if (scan.list || scan.skip) out.scan.push({ channel: out.channels.length, list: scan.list, flags: scan.skip ? SCAN_SKIP : 0 });
    for (let i = 0; i < c.length; i++) for (const z of zones) z.channels.push(out.channels.length + i);
    return pushChannel(...c);
  };
  for (const { line, name, args: given } of items) {
    let all = given;
    if (name === "KEY") continue;
    if (name === "ZONE") {
      if (given.length === 0 || (given.length === 1 && given[0].trim() === "")) {
        zones = [];
        continue;
      }
      zones = [];
      for (const g of given) {
        const z = str(g, line);
        if (z.length < 1 || z.length > 15) throw new ListError(`line ${line}: zone name of 1 to 15 bytes`);
        let zone = out.zones.find((q) => sameBytes(q.name, z));
        if (!zone) {
          if (out.zones.length === MAX_ZONES) throw new ListError(`line ${line}: at most ${MAX_ZONES} zones`);
          zone = { name: z, channels: [] };
          out.zones.push(zone);
        }
        if (!zones.includes(zone)) zones.push(zone);
      }
      continue;
    }
    scan = { list: 0, skip: false };
    if (name.endsWith("_CHANNEL")) {
      out.placed.push(out.channels.length);
      const words = scanWords(line, all);
      all = words.args;
      scan = words;
    }
    // DMR and NXDN channels: TX or RX_ONLY may follow
    let txWord: string | null = null;
    let args = all;
    let p25Flags = 0;
    let tgMask = 0;
    if (name === "P25_TG" && all.length === WANT[name] + 1) {
      ({ flags: p25Flags, mask: tgMask } = p25TgFlags(all[all.length - 1], line, filters));
      args = all.slice(0, -1);
    }
    if (name === "NXDN_ID" && all.length === WANT[name] + 1) {
      const m = num(all[all.length - 1], line, filters);
      if (m & ~TF_EVERY) throw new ListError(`line ${line}: an NXDN talkgroup takes only filters, TF(ID) or TF_EVERY`);
      tgMask = Number(m);
      args = all.slice(0, -1);
    }
    // DMR channels: CC(n), the colour code, and TS(n), the timeslot sent, after the key, as chlist.py
    let dmrCc: number | null = null;
    let dmrTs = 0;
    let dmrRs = 0;
    let dmrKid: number | null = null;
    if (name === "DMR_CHANNEL") {
      const rest: string[] = [];
      for (const a of all.slice(WANT[name])) {
        const m = /^CC\((.+)\)$/.exec(a.trim());
        const t = /^TS\((.+)\)$/.exec(a.trim());
        const r = /^RS\((.+)\)$/.exec(a.trim());
        const k = /^KID\((.+)\)$/.exec(a.trim());
        if (k) {
          // The Enhanced Privacy key's ID, 1 without it
          dmrKid = Number(num(k[1], line));
          if (!(dmrKid >= 0 && dmrKid <= 255)) throw new ListError(`line ${line}: key ID ${dmrKid}: 0 to 255`);
        } else if (r) {
          // The slot heard: 1, 2 or BOTH, in the receive tone byte's bits 5 and 6
          const v = r[1].trim().toUpperCase();
          if (v !== "1" && v !== "2" && v !== "BOTH") throw new ListError(`line ${line}: receive slot ${v}: 1, 2 or BOTH`);
          dmrRs = v === "BOTH" ? 3 : Number(v);
        } else if (m) {
          dmrCc = Number(num(m[1], line));
          if (!(dmrCc >= 0 && dmrCc <= 15)) throw new ListError(`line ${line}: colour code ${dmrCc}: 0 to 15`);
        } else if (t) {
          dmrTs = Number(num(t[1], line));
          if (dmrTs !== 1 && dmrTs !== 2) throw new ListError(`line ${line}: timeslot ${dmrTs}: 1 or 2`);
        } else rest.push(a);
      }
      all = [...all.slice(0, WANT[name]), ...rest];
      args = all;
    }
    // P25 channels: NAC(0x293) and TX(hz) anywhere after the frequency, as
    // chlist.py; then TX, the talkgroup and radio ID
    let p25Nac: number | null = null;
    let p25TxHz = 0;
    if (name === "P25_CHANNEL") {
      const rest: string[] = [];
      for (const a of all.slice(WANT[name])) {
        let w = a.trim();
        let m = /^NAC\((.+)\)$/.exec(w);
        if (m) {
          p25Nac = Number(num(m[1], line));
          if (!(p25Nac >= 0 && p25Nac <= 0xffe)) throw new ListError(`line ${line}: NAC ${w}: 0x000 to 0xFFE`);
          continue;
        }
        m = /^TX\((.+)\)$/.exec(w);
        if (m) {
          p25TxHz = freqOf(m[1], line);
          w = "TX";
        }
        rest.push(w);
      }
      args = [...all.slice(0, WANT[name]), ...rest];
    }
    let p25Tx: [number, number] | null = null;
    if (name === "P25_CHANNEL" && (args.length === WANT[name] + 1 || args.length === WANT[name] + 3)) {
      const w = args[WANT[name]].trim();
      if (w !== "TX") throw new ListError(`line ${line}: '${w}': TX or TX(hz)`);
      let tg = 0;
      let id = 0;
      if (args.length === WANT[name] + 3) {
        tg = Number(num(args[WANT[name] + 1], line));
        id = Number(num(args[WANT[name] + 2], line));
        if (!(tg >= 0 && tg <= 65535)) throw new ListError(`line ${line}: talkgroup ${tg}: 1 to 65535, or 0 for Settings'`);
        if (!(id >= 0 && id < 1 << 24)) throw new ListError(`line ${line}: radio ID ${id}: 1 to 16777215, or 0 for Settings'`);
      }
      p25Tx = [tg, id];
      args = args.slice(0, WANT[name]);
    }
    // DMR, NXDN, D-STAR and YSF channels: TX(hz) anywhere after the frequency
    // is a repeater's input and means TX, as P25. D-STAR: RPT("VE3YYZ B") is
    // the repeater its calls go through, and needs TX
    let dvTxHz = 0;
    let rpt = 0;
    if (name === "DMR_CHANNEL" || name === "NXDN_CHANNEL" || name === "DSTAR_CHANNEL" || name === "YSF_CHANNEL" || name === "M17_CHANNEL") {
      const rest: string[] = [];
      for (const a of all.slice(WANT[name])) {
        let w = a.trim();
        const m = /^TX\((.+)\)$/.exec(w);
        const q = name === "DSTAR_CHANNEL" ? /^RPT\((.+)\)$/.exec(w) : null;
        if (q) {
          const word = decoder.decode(str(q[1], line));
          const v = packRpt(word);
          if (v === null) throw new ListError(`line ${line}: RPT("${word}"): a callsign of 1 to 7 letters and digits, a space, then the module, A to H`);
          rpt = v;
          continue;
        }
        if (m) {
          dvTxHz = freqOf(m[1], line);
          w = "TX";
        }
        rest.push(w);
      }
      all = [...all.slice(0, WANT[name]), ...rest];
      args = all;
    }
    // dPMR channels: CC(n), the channel code, TX or TX(hz) and TO("ID"), each
    // once, may come after the frequency
    let dpmrCc: number | null = null;
    let dpmrTx: number | null = null;
    let dpmrTo: number | null = null;
    if (name === "DPMR_CHANNEL") {
      for (const a of all.slice(WANT[name])) {
        const m = /^(CC|TX|TO)(?:\((.+)\))?$/.exec(a.trim());
        const twice = m && (m[1] === "CC" ? dpmrCc : m[1] === "TX" ? dpmrTx : dpmrTo) !== null;
        if (!m || twice || (m[2] === undefined && m[1] !== "TX"))
          throw new ListError(`line ${line}: '${a.trim()}': CC(n), TX or TX(hz) and TO("ID") may follow a dPMR channel's frequency, once each`);
        if (m[1] === "CC") {
          dpmrCc = Number(num(m[2], line));
          if (!(dpmrCc >= 0 && dpmrCc <= 63)) throw new ListError(`line ${line}: channel code ${dpmrCc}: 0 to 63`);
        } else if (m[1] === "TO") {
          dpmrTo = dpmrParseId(new TextDecoder().decode(str(m[2], line)));
          if (!dpmrTo) throw new ListError(`line ${line}: dPMR ID ${m[2]}: seven digits, up to four * at their end, or # and six hex digits`);
        } else dpmrTx = m[2] === undefined ? 0 : freqOf(m[2], line);
      }
      if (dpmrTo !== null && dpmrTx === null) throw new ListError(`line ${line}: TO("ID") needs TX`);
      all = all.slice(0, WANT[name]);
      args = all;
    }
    // NXDN channels: NXDN96 may come anywhere after the frequency
    let nxdn96 = false;
    if (name === "NXDN_CHANNEL") {
      const rest = all.slice(WANT[name]).filter((a) => a.trim() !== "NXDN96");
      nxdn96 = rest.length < all.length - WANT[name];
      all = [...all.slice(0, WANT[name]), ...rest];
      args = all;
    }
    if ((name === "DMR_CHANNEL" || name === "NXDN_CHANNEL" || name === "DSTAR_CHANNEL" || name === "YSF_CHANNEL" || name === "M17_CHANNEL") && all.length === WANT[name] + 1) {
      txWord = all[all.length - 1].trim();
      const words = name === "NXDN_CHANNEL" ? ["TX", "RX_ONLY", "CC", "TRUNK"] : ["TX", "RX_ONLY"];
      if (!words.includes(txWord))
        throw new ListError(`line ${line}: '${txWord}': ${words.slice(0, -1).join(", ")} or ${words[words.length - 1]}`);
      args = all.slice(0, -1);
    }
    if (name.endsWith("_CHANNEL") && !nxdn && !["CPS_CHANNEL", "FM_CHANNEL", "DMR_CHANNEL", "M17_CHANNEL"].includes(name)) out.placed[out.placed.length - 1] = -1;
    // Released firmware has no NXDN mode, and would read NXDN names as DMR ones
    if ((name === "NXDN_CHANNEL" || name === "NXDN_ID") && !nxdn) {
      if (args.length !== 2) throw new ListError(`line ${line}: ${name} takes 2 arguments`);
      if (name === "NXDN_CHANNEL") out.skippedNxdn++;
      continue;
    }
    if ((name === "P25_CHANNEL" || name === "P25_TG") && !nxdn) {
      if (args.length !== 2) throw new ListError(`line ${line}: ${name} takes 2 arguments`);
      if (name === "P25_CHANNEL") out.skippedP25++;
      continue;
    }
    if ((name === "DSTAR_CHANNEL" || name === "YSF_CHANNEL" || name === "DPMR_CHANNEL") && !nxdn) {
      if (args.length !== WANT[name]) throw new ListError(`line ${line}: ${name} takes ${WANT[name]} arguments`);
      out.skippedDv++;
      continue;
    }
    if (args.length !== WANT[name]) throw new ListError(`line ${line}: ${name} takes ${WANT[name]} arguments`);
    if (name === "CPS_CHANNEL") {
      const freq = freqOf(args[1], line);
      const mode = Number(num(args[2], line));
      const known = Object.values(OPMODES).filter(
        (m) => nxdn || m < OPMODES.OPMODE_NXDN,
      );
      if (!known.includes(mode)) throw new ListError(`line ${line}: unknown mode ${args[2]}`);
      out.channels.push({ rx: freq, tx: freq, name: str(args[0], line), mode, bw: BW_25, flags: RX_ONLY, rxt: 0, txt: 0, tflags: 0 });
    } else if (name === "FM_CHANNEL") {
      const rx = freqOf(args[1], line);
      const tx = freqOf(args[2], line, true);
      // AM: receive only, the AM demodulator (bit 1 of the width)
      const am = (args[3] ?? "").trim().toUpperCase() === "AM";
      const width = am ? 25000 : Number(num(args[3], line));
      if (width !== 12500 && width !== 25000) throw new ListError(`line ${line}: width ${args[3]}: 12500 or 25000`);
      const [rxt, rxd, rxi] = tone(args[4], line);
      const [txt, txd, txi] = tone(args[5], line);
      const tflags = (rxd ? RX_DCS : 0) | (txd ? TX_DCS : 0) | (rxi ? RX_DCS_INV : 0) | (txi ? TX_DCS_INV : 0);
      out.channels.push({
        rx,
        tx: tx || rx,
        name: str(args[0], line),
        mode: OPMODES.OPMODE_FM,
        bw: am ? BW_25 | 2 : width === 12500 ? BW_12_5 : BW_25,
        flags: tx && !am ? 0 : RX_ONLY,
        rxt,
        txt,
        tflags,
      });
    } else if (name === "TETRA_ID") {
      const v = num(args[2], line, filters);
      out.ids.push({
        ident: ssi(args[0], line),
        name: str(args[1], line),
        mask: Number(v & BigInt(0xffffffff)),
        prio: Number(v >> BigInt(32)),
      });
    } else if (name === "TETRA_LA") {
      out.las.push({ la: Number(num(args[0], line) & BigInt(0xffff)), name: str(args[1], line) });
    } else if (name === "TETRA_MNC") {
      out.mncs.push({
        mcc: Number(num(args[0], line) & BigInt(0xffff)),
        mnc: Number(num(args[1], line) & BigInt(0xffff)),
        name: str(args[2], line),
      });
    } else if (name === "TETRA_ID_RANGE") {
      const fmt = str(args[2], line);
      const conv = [...decoder.decode(fmt).matchAll(/%(%|[0-]*\d{0,2}u|.?)/g)].map((m) => m[1]);
      const nonPercent = conv.filter((c) => c !== "%");
      const us = conv.filter((c) => c.endsWith("u"));
      if (nonPercent.join("\0") !== us.join("\0") || us.length !== 1)
        throw new ListError(`line ${line}: the name needs exactly one %u, e.g. "Run %u"`);
      const v = num(args[4], line, filters);
      out.ranges.push({
        first: ssi(args[0], line),
        last: ssi(args[1], line),
        fmt,
        base: Number(num(args[3], line)),
        mask: Number(v & BigInt(0xffffffff)),
        prio: Number(v >> BigInt(32)),
      });
    } else if (name === "DMR_CHANNEL") {
      const freq = freqOf(args[1], line);
      const key = decoder.decode(str(args[2], line));
      if (key) {
        if (!/^[0-9A-Fa-f]{1,10}$/.test(key)) throw new ListError(`line ${line}: key '${key}': 1 to 10 hex digits`);
        const v = BigInt("0x" + key);
        const bytes = new Uint8Array(5);
        for (let i = 0; i < 5; i++) bytes[i] = Number((v >> BigInt(8 * (4 - i))) & BigInt(0xff));
        out.keys.push({ channel: out.channels.length, keyId: dmrKid ?? DMR_KEY_ID, key: bytes });
      } else if (dmrKid !== null) throw new ListError(`line ${line}: KID(n) needs a key`);
      out.channels.push({ rx: freq, tx: dvTxHz || freq, name: str(args[0], line), mode: OPMODES.OPMODE_DMR, bw: BW_12_5, flags: txWord === "RX_ONLY" ? RX_ONLY : 0, rxt: (dmrCc === null ? 0 : dmrCc + 1) | (dmrRs << 5), txt: dmrTs, tflags: 0 });
    } else if (name === "NXDN_CHANNEL") {
      const freq = freqOf(args[1], line);
      const flags =
        (txWord === "TX" ? 0 : txWord === "CC" ? RX_ONLY | CONTROL : txWord === "TRUNK" ? RX_ONLY | TRAFFIC : RX_ONLY) |
        (nxdn96 ? NXDN96 | (txWord === "TX" ? RX_ONLY | NXDN96_TX : 0) : 0);
      out.channels.push({ rx: freq, tx: dvTxHz || freq, name: str(args[0], line), mode: OPMODES.OPMODE_NXDN, bw: BW_12_5, flags, rxt: 0, txt: 0, tflags: 0 });
    } else if (name === "P25_CHANNEL") {
      const freq = freqOf(args[1], line);
      // Transmits: its talkgroup in the tone bytes, its radio ID in the tone
      // flags and the 2 spare bytes (0: Settings > P25), as chlist.py
      const [tg, id] = p25Tx ?? [0, 0];
      // NAC + 1 (0: none) in the bandwidth byte's bits 1-7 and the flags'
      // bits 3-7
      const v = p25Nac === null ? 0 : p25Nac + 1;
      out.channels.push({
        rx: freq,
        tx: p25TxHz || freq,
        name: str(args[0], line),
        mode: OPMODES.OPMODE_P25,
        bw: BW_12_5 | ((v & 0x7f) << 1),
        flags: (p25Tx ? 0 : RX_ONLY) | ((v >> 7) << 3),
        rxt: tg & 0xff,
        txt: tg >> 8,
        tflags: id & 0xff,
        ext: id >>> 8,
      });
    } else if (name === "DSTAR_CHANNEL" || name === "YSF_CHANNEL") {
      const freq = freqOf(args[1], line);
      const mode = name === "DSTAR_CHANNEL" ? OPMODES.OPMODE_DSTAR : OPMODES.OPMODE_YSF;
      if (rpt && txWord !== "TX") throw new ListError(`line ${line}: RPT("...") needs TX`);
      out.channels.push({ rx: freq, tx: dvTxHz || freq, name: str(args[0], line), mode, bw: BW_12_5, flags: txWord === "TX" ? 0 : RX_ONLY, rxt: rpt % 256, txt: Math.floor(rpt / 2 ** 8) % 256, tflags: Math.floor(rpt / 2 ** 16) % 256, ext: Math.floor(rpt / 2 ** 24) });
    } else if (name === "M17_CHANNEL") {
      const freq = freqOf(args[1], line);
      out.channels.push({ rx: freq, tx: dvTxHz || freq, name: str(args[0], line), mode: OPMODES.OPMODE_M17, bw: BW_25, flags: txWord === "RX_ONLY" ? RX_ONLY : 0, rxt: 0, txt: 0, tflags: 0, ext: 0 });
    } else if (name === "DPMR_CHANNEL") {
      const freq = freqOf(args[1], line);
      // The channel code + 1 in the receive tone byte, the ID called in the
      // tone flags and the 2 spare bytes, 0 for none; RX_ONLY stays set on one
      // that transmits, as every dPMR channel had it before
      const to = dpmrTo ?? 0;
      out.channels.push({
        rx: freq,
        tx: dpmrTx || freq,
        name: str(args[0], line),
        mode: OPMODES.OPMODE_DPMR,
        bw: BW_12_5,
        flags: RX_ONLY | (dpmrTx === null ? 0 : DPMR_TX),
        rxt: dpmrCc === null ? 0 : dpmrCc + 1,
        txt: 0,
        tflags: to & 0xff,
        ext: to >>> 8,
      });
    } else if (name === "DMR_ID") {
      const ident = num(args[0], line);
      if (ident < BigInt(1) || ident >= BigInt(1) << BigInt(24)) throw new ListError(`line ${line}: DMR ID ${args[0]}: 1 to 16777215`);
      const id = Number(ident);
      if (out.dmr.has(id)) throw new ListError(`line ${line}: DMR ID ${id} twice`);
      out.dmr.set(id, str(args[1], line));
    } else if (name === "NXDN_ID") {
      const ident = num(args[0], line);
      if (ident < BigInt(1) || ident >= BigInt(1) << BigInt(16)) throw new ListError(`line ${line}: NXDN ID ${args[0]}: 1 to 65535`);
      const id = Number(ident) + NXDN_NAME_FLAG;
      if (out.dmr.has(id)) throw new ListError(`line ${line}: NXDN ID ${Number(ident)} twice`);
      out.dmr.set(id, str(args[1], line));
      if (tgMask) out.tgf.set(id, tgMask);
    } else if (name === "P25_TG") {
      const ident = num(args[0], line);
      if (ident < BigInt(1) || ident >= BigInt(1) << BigInt(16)) throw new ListError(`line ${line}: P25 talkgroup ${args[0]}: 1 to 65535`);
      const tg = Number(ident);
      for (const k of out.dmr.keys())
        if (k % 2 ** 26 === tg + P25_NAME_FLAG) throw new ListError(`line ${line}: P25 talkgroup ${tg} twice`);
      out.dmr.set(tg + P25_NAME_FLAG + p25Flags, str(args[1], line));
      if (tgMask) out.tgf.set(tg + P25_NAME_FLAG, tgMask);
    }
  }
  out.channels.push = pushChannel;
  out.zones = out.zones.filter((z) => z.channels.length > 0);
  out.pkeys = privacyKeys(
    items.filter((i) => i.name === "KEY"),
    out.channels,
    out.placed,
    nxdn,
  );
  return out;
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

/** The KEY entries, as scripts/chlist.py's privacy_keys: a channel named
 *  exactly, or by its place in the list with CH(n), wins over a name ending
 *  in *; NXDN keys left out with the mode */
function privacyKeys(
  items: { line: number; name: string; args: string[] }[],
  channels: Parsed["channels"],
  placed: number[],
  nxdn: boolean,
): Parsed["pkeys"] {
  const out: Parsed["pkeys"] = [];
  const seen = new Set<string>();
  const named = new Set<string>();
  const byPlace = (args: string[]) => (args.length === 5 ? /^CH\((.+)\)$/.exec(args[4].trim()) : null);
  const isPattern = (args: string[]) => {
    if (args.length !== 5 || byPlace(args)) return false;
    const n = str(args[4], 0);
    return n.length > 0 && n[n.length - 1] === 0x2a;
  };
  const ordered = [...items.filter((i) => !isPattern(i.args)), ...items.filter((i) => isPattern(i.args))];
  for (const { line, args } of ordered) {
    if (args.length !== 4 && args.length !== 5)
      throw new ListError(
        `line ${line}: KEY(NXDN, SCRAMBLER, key_id, key) or KEY(DMR, BP, 0, index), then a channel name`,
      );
    const proto = args[0].trim();
    const alg = args[1].trim();
    if (!(proto in KEY_PROTOS)) throw new ListError(`line ${line}: KEY protocol '${proto}': DMR, NXDN or TETRA`);
    if (!(alg in KEY_ALGS)) throw new ListError(`line ${line}: KEY algorithm '${alg}': SCRAMBLER, BP, HBP, AES256 or TEA1/TEA2/TEA3`);
    const { code: algCode, proto: algProto } = KEY_ALGS[alg];
    let code = algCode;
    const allowed = Array.isArray(algProto) ? algProto : [algProto];
    if (!allowed.includes(proto))
      throw new ListError(`line ${line}: ${alg} is ${allowed.join(" or ")}'s, not ${proto}'s`);
    const keyId = Number(num(args[2], line));
    const key = new Uint8Array(32);
    let keyLen: number;
    if (alg === "SCRAMBLER") {
      const value = Number(num(args[3], line));
      if (!(keyId >= 0 && keyId <= 255)) throw new ListError(`line ${line}: key ID ${args[2]}: 0 to 255`);
      if (proto === "DPMR" && keyId !== 0) throw new ListError(`line ${line}: dPMR's scrambler sends no key ID: use 0`);
      if (!(value >= 1 && value <= 32767)) throw new ListError(`line ${line}: scrambler key ${args[3]}: 1 to 32767`);
      key[0] = value & 0xff;
      key[1] = value >>> 8;
      keyLen = 2;
    } else if (alg === "BP") {
      const value = Number(num(args[3], line));
      if (keyId !== 0) throw new ListError(`line ${line}: Basic Privacy sends no key ID: use 0`);
      if (!(value >= 1 && value <= 255)) throw new ListError(`line ${line}: Basic Privacy key ${args[3]}: 1 to 255`);
      key[0] = value;
      keyLen = 1;
    } else if (alg === "HBP") {
      if (keyId !== 0) throw new ListError(`line ${line}: Hytera Basic Privacy sends no key ID: use 0`);
      const h = args[3].trim();
      if (!/^([0-9a-fA-F]{10}|[0-9a-fA-F]{32}|[0-9a-fA-F]{64})$/.test(h))
        throw new ListError(
          `line ${line}: Hytera Basic Privacy key ${args[3]}: exactly 10, 32 or 64 hex digits (40, 128 or 256 bits)`,
        );
      keyLen = h.length / 2;
      for (let j = 0; j < keyLen; j++) key[j] = parseInt(h.slice(j * 2, j * 2 + 2), 16);
    } else if (alg === "AES256") {
      if (!(keyId >= 0 && keyId <= 255)) throw new ListError(`line ${line}: key ID ${args[2]}: 0 to 255`);
      const h = args[3].trim();
      if (!/^[0-9a-fA-F]{64}$/.test(h))
        throw new ListError(`line ${line}: AES-256 key ${args[3]}: exactly 64 hex digits (256 bits)`);
      for (let j = 0; j < 32; j++) key[j] = parseInt(h.slice(j * 2, j * 2 + 2), 16);
      keyLen = 32;
    } else {
      if (!(keyId >= 0 && keyId <= 255)) throw new ListError(`line ${line}: key ID ${args[2]}: 0 to 255`);
      const h = args[3].trim();
      if (h.slice(0, 6) === "short:") {
        if (alg !== "TEA1")
          throw new ListError(
            `line ${line}: short: is a TEA1 short key (its own weakened 32-bit keyspace, recovered with a tool like TEAtime); ${alg} has no such key`,
          );
        const reg = h.slice(6);
        if (!/^[0-9a-fA-F]{8}$/.test(reg))
          throw new ListError(`line ${line}: TEA1 short key ${args[3]}: short: then exactly 8 hex digits (32 bits)`);
        for (let j = 0; j < 4; j++) key[j] = parseInt(reg.slice(j * 2, j * 2 + 2), 16);
        keyLen = 4;
        code = KEY_ALG_TEA1_SHORT;
      } else {
        if (!/^[0-9a-fA-F]{20}$/.test(h))
          throw new ListError(`line ${line}: TETRA TEA key ${args[3]}: exactly 20 hex digits (80 bits)`);
        for (let j = 0; j < 10; j++) key[j] = parseInt(h.slice(j * 2, j * 2 + 2), 16);
        keyLen = 10;
      }
    }
    // Released firmware has no NXDN mode: its keys go with its channels
    if ((proto === "NXDN" || proto === "DPMR" || proto === "P25") && !nxdn) continue;
    let targets: number[];
    const pattern = args.length === 5;
    const prefix = isPattern(args);
    const place = byPlace(args);
    if (place) {
      // The nth channel of the list, from 1: names may be shared
      const n = Number(num(place[1], line));
      const at = placed[n - 1] ?? -1;
      if (at < 0 || channels[at].mode !== KEY_PROTO_MODES[proto]) throw new ListError(`line ${line}: channel ${n} of the list isn't a ${proto} one`);
      targets = [at];
    } else if (pattern) {
      const name = str(args[4], line);
      const stem = prefix ? name.subarray(0, -1) : name;
      const mode = KEY_PROTO_MODES[proto];
      targets = [];
      channels.forEach((c, i) => {
        if (c.mode !== mode) return;
        if (prefix ? sameBytes(c.name.subarray(0, stem.length), stem) : sameBytes(c.name, stem)) targets.push(i);
      });
      if (!targets.length)
        throw new ListError(`line ${line}: no ${proto} channel named '${new TextDecoder().decode(name)}'`);
    } else {
      targets = [KEY_EVERY];
    }
    for (const t of targets) {
      const k = `${t},${KEY_PROTOS[proto]},${keyId}`;
      if (prefix && named.has(k)) continue;
      if (seen.has(k)) {
        const where = t === KEY_EVERY ? "every channel" : `channel '${new TextDecoder().decode(channels[t].name)}'`;
        throw new ListError(`line ${line}: a second ${proto} key ID ${keyId} for ${where}`);
      }
      seen.add(k);
      if (pattern && !prefix) named.add(k);
      out.push({ channel: t, proto: KEY_PROTOS[proto], alg: code, keyId, keyLen, key });
    }
  }
  return out;
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

/** zlib's crc32 */
export function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Little-endian bytes, growing as written */
class Bytes {
  private buf = new Uint8Array(256);
  length = 0;
  private grow(n: number) {
    if (this.length + n <= this.buf.length) return;
    let size = this.buf.length * 2;
    while (size < this.length + n) size *= 2;
    const b = new Uint8Array(size);
    b.set(this.buf.subarray(0, this.length));
    this.buf = b;
  }
  u8(v: number) {
    this.grow(1);
    this.buf[this.length++] = v & 0xff;
  }
  u16(v: number) {
    this.u8(v);
    this.u8(v >>> 8);
  }
  u32(v: number) {
    this.u16(v & 0xffff);
    this.u16(v >>> 16);
  }
  bytes(b: Uint8Array) {
    this.grow(b.length);
    this.buf.set(b, this.length);
    this.length += b.length;
  }
  zeros(n: number) {
    for (let i = 0; i < n; i++) this.u8(0);
  }
  done(): Uint8Array {
    return this.buf.slice(0, this.length);
  }
}

/** Strings, each kept once, with their offsets */
class Strings {
  data = new Bytes();
  private offsets = new Map<string, number>();
  ref(s: Uint8Array): number {
    const key = Array.from(s).join(",");
    const at = this.offsets.get(key);
    if (at !== undefined) return at;
    const off = this.data.length;
    this.offsets.set(key, off);
    this.data.bytes(s);
    this.data.u8(0);
    return off;
  }
}

function buildDmr(p: Parsed, force: boolean): Uint8Array {
  if (!p.dmr.size && !p.keys.length && !force) return new Uint8Array(0);
  const strings = new Strings();
  const body = new Bytes();
  for (const id of [...p.dmr.keys()].sort((a, b) => a - b)) {
    body.u32(id);
    body.u32(strings.ref(p.dmr.get(id)!));
  }
  for (const { channel, keyId, key } of p.keys) {
    body.u16(channel);
    body.u8(keyId);
    body.bytes(key);
  }
  if (!strings.data.length) strings.data.u8(0);
  const rest = new Bytes();
  rest.bytes(body.done());
  rest.bytes(strings.data.done());
  const r = rest.done();
  const out = new Bytes();
  out.bytes(new TextEncoder().encode("DMRC"));
  out.u16(DMR_VERSION);
  out.u16(p.dmr.size);
  out.u32(DMR_HEADER_SIZE + r.length);
  out.u32(crc32(r));
  out.u16(p.keys.length);
  out.u16(0);
  out.bytes(r);
  return out.done();
}

/** The NXDN and P25 talkgroup filters extension; empty without any, unless
 *  forced (privacy keys follow it) */
function buildTgf(p: Parsed, force: boolean): Uint8Array {
  if (!p.tgf.size && !force) return new Uint8Array(0);
  const body = new Bytes();
  for (const k of [...p.tgf.keys()].sort((a, b) => a - b)) {
    body.u32(k);
    body.u32(p.tgf.get(k)!);
  }
  const b = body.done();
  const out = new Bytes();
  out.bytes(new TextEncoder().encode("TGFM"));
  out.u16(TGF_VERSION);
  out.u16(p.tgf.size);
  out.u32(TGF_HEADER_SIZE + b.length);
  out.u32(crc32(b));
  out.bytes(b);
  return out.done();
}

/** the scan lists extension; empty without any, unless forced (network
 *  names follow it) */
function buildScan(p: Parsed, force = false): Uint8Array {
  if (!p.scan.length && !force) return new Uint8Array(0);
  const body = new Bytes();
  for (const e of p.scan) {
    body.u16(e.channel);
    body.u8(e.list);
    body.u8(e.flags);
  }
  const b = body.done();
  const out = new Bytes();
  out.bytes(new TextEncoder().encode("SCNL"));
  out.u16(SCAN_VERSION);
  out.u16(p.scan.length);
  out.u32(SCAN_HEADER_SIZE + b.length);
  out.u32(crc32(b));
  out.bytes(b);
  return out.done();
}

/** The TETRA network names extension (TETRA_MNC); empty without any */
function buildMnc(p: Parsed): Uint8Array {
  if (!p.mncs.length) return new Uint8Array(0);
  const names = new Bytes();
  const offsets = new Map<string, number>();
  const body = new Bytes();
  for (const e of p.mncs) {
    const key = new TextDecoder().decode(e.name);
    let off = offsets.get(key);
    if (off === undefined) {
      off = names.length;
      offsets.set(key, off);
      names.bytes(e.name);
      names.u8(0);
    }
    body.u16(e.mcc);
    body.u16(e.mnc);
    body.u32(off);
  }
  const rest = new Bytes();
  rest.bytes(body.done());
  rest.bytes(names.done());
  const r = rest.done();
  const out = new Bytes();
  out.bytes(new TextEncoder().encode("MNCN"));
  out.u16(MNC_VERSION);
  out.u16(p.mncs.length);
  out.u32(MNC_HEADER_SIZE + r.length);
  out.u32(crc32(r));
  out.bytes(r);
  return out.done();
}

/** The zones extension; empty without any, unless forced (scan lists follow it) */
function buildZones(p: Parsed, force = false): Uint8Array {
  if (!p.zones.length && !force) return new Uint8Array(0);
  const recs = new Bytes();
  const idx = new Bytes();
  const names = new Bytes();
  let entries = 0;
  for (const z of p.zones) {
    recs.u32(names.length);
    recs.u16(entries);
    recs.u16(z.channels.length);
    names.bytes(z.name);
    names.u8(0);
    for (const c of z.channels) idx.u16(c);
    entries += z.channels.length;
  }
  const body = new Bytes();
  body.bytes(recs.done());
  body.bytes(idx.done());
  body.bytes(names.done());
  const b = body.done();
  const out = new Bytes();
  out.bytes(new TextEncoder().encode("ZONE"));
  out.u16(ZONE_VERSION);
  out.u16(p.zones.length);
  out.u32(ZONE_HEADER_SIZE + b.length);
  out.u32(crc32(b));
  out.bytes(b);
  return out.done();
}

/** The privacy keys extension; empty without any, unless forced (zones
 *  follow it) */
function buildKeys(p: Parsed, force = false): Uint8Array {
  if (!p.pkeys.length && !force) return new Uint8Array(0);
  const body = new Bytes();
  for (const k of p.pkeys) {
    body.u16(k.channel);
    body.u8(k.proto);
    body.u8(k.alg);
    body.u8(k.keyId);
    body.u8(k.keyLen);
    body.bytes(k.key);
    body.u8(0);
    body.u8(0);
  }
  const b = body.done();
  const out = new Bytes();
  out.bytes(new TextEncoder().encode("KEYS"));
  out.u16(KEYS_VERSION);
  out.u16(p.pkeys.length);
  out.u32(KEYS_HEADER_SIZE + b.length);
  out.u32(crc32(b));
  out.bytes(b);
  return out.done();
}

export type BuildResult = {
  image: Uint8Array;
  channels: number;
  modes: Record<string, number>;
  talkgroups: number;
  dmrNames: number;
  skippedNxdn: number;
  skippedP25: number;
  skippedDv: number;
};

/**
 * Build the channel list image of a list's text.
 *
 * @param nxdn: keep the NXDN and P25 entries (a firmware with N and P modes).
 */
export function buildChannelList(text: string, nxdn = false): BuildResult {
  const p = parse(text, nxdn);
  const strings = new Strings();
  const body = new Bytes();
  for (const c of p.channels) {
    body.u32(c.rx);
    body.u32(c.tx);
    body.u32(strings.ref(c.name));
    body.u8(c.mode);
    body.u8(c.bw);
    body.u8(c.flags);
    body.u8(c.rxt);
    body.u8(c.txt);
    body.u8(c.tflags);
    body.u16(c.ext ?? 0);
  }
  for (const name of p.filterNames) body.u32(strings.ref(name));
  for (const id of p.ids) {
    body.u32((id.ident | (id.prio << 24)) >>> 0);
    body.u32(strings.ref(id.name));
    body.u32(id.mask >>> 0);
  }
  for (const la of p.las) {
    body.u16(la.la);
    body.zeros(2);
    body.u32(strings.ref(la.name));
  }
  for (const r of p.ranges) {
    body.u32((r.first | (r.prio << 24)) >>> 0);
    body.u32(r.last);
    body.u32(strings.ref(r.fmt));
    body.u32(r.base >>> 0);
    body.u32(r.mask >>> 0);
  }
  if (!strings.data.length) strings.data.u8(0);

  const b = body.done();
  const strAt = HEADER_SIZE + b.length;
  const restBytes = new Bytes();
  restBytes.bytes(b);
  restBytes.bytes(strings.data.done());
  const rest = restBytes.done();
  const size = HEADER_SIZE + rest.length;

  const img = new Bytes();
  img.bytes(new TextEncoder().encode("OCHL"));
  img.u16(VERSION);
  img.u16(HEADER_SIZE);
  img.u32(size);
  img.u32(crc32(rest));
  img.u16(p.channels.length);
  img.u16(p.filterNames.length);
  img.u16(p.ids.length);
  img.u16(p.las.length);
  img.u16(p.ranges.length);
  img.u16(0);
  img.u32(strAt);
  img.bytes(rest);
  // The network names follow the scan lists, which follow the zones, which
  // follow the keys, which follow the talkgroup filters, which follow the
  // DMR extension: with a later one, the earlier ones are there, empty if
  // need be
  const mncExt = buildMnc(p);
  const scanExt = buildScan(p, mncExt.length > 0);
  const zoneExt = buildZones(p, scanExt.length > 0);
  const keysExt = buildKeys(p, zoneExt.length > 0);
  const ext = buildDmr(p, keysExt.length > 0);
  if (ext.length) {
    img.zeros((4 - (img.length % 4)) % 4);
    img.bytes(ext);
    // The talkgroup filters follow the DMR extension, which names them
    const tgf = buildTgf(p, keysExt.length > 0);
    if (tgf.length) {
      img.zeros((4 - (img.length % 4)) % 4);
      img.bytes(tgf);
      if (keysExt.length) {
        img.zeros((4 - (img.length % 4)) % 4);
        img.bytes(keysExt);
        if (zoneExt.length) {
          img.zeros((4 - (img.length % 4)) % 4);
          img.bytes(zoneExt);
          if (scanExt.length) {
            img.zeros((4 - (img.length % 4)) % 4);
            img.bytes(scanExt);
            if (mncExt.length) {
              img.zeros((4 - (img.length % 4)) % 4);
              img.bytes(mncExt);
            }
          }
        }
      }
    }
  }
  const image = img.done();
  if (image.length > MAX_IMAGE_SIZE)
    throw new ListError(`image of ${image.length} bytes: at most ${MAX_IMAGE_SIZE}`);

  const names: Record<number, string> = { 1: "FM", 2: "DMR", 3: "M17", 4: "TETRA", 5: "NXDN", 6: "P25", 7: "D-STAR", 8: "YSF", 9: "dPMR" };
  const modes: Record<string, number> = {};
  for (const c of p.channels) modes[names[c.mode]] = (modes[names[c.mode]] ?? 0) + 1;
  return {
    image,
    channels: p.channels.length,
    modes,
    talkgroups: p.ids.length + p.ranges.length,
    dmrNames: p.dmr.size,
    skippedNxdn: p.skippedNxdn,
    skippedP25: p.skippedP25,
    skippedDv: p.skippedDv,
  };
}

/**
 * Check that a file is a channel list image before writing it: its header,
 * size and CRC (a firmware file picked by mistake is refused).
 *
 * @return its channel count.
 */
export function checkImage(data: Uint8Array): number {
  if (data.length < HEADER_SIZE || new TextDecoder().decode(data.subarray(0, 4)) !== "OCHL")
    throw new ListError("not a channel list image (no OCHL at the start)");
  if (data.length > MAX_IMAGE_SIZE) throw new ListError(`image of ${data.length} bytes: at most ${MAX_IMAGE_SIZE}`);
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const version = v.getUint16(4, true);
  const size = v.getUint32(8, true);
  if ((version !== 1 && version !== 2) || v.getUint16(6, true) !== HEADER_SIZE || size > data.length)
    throw new ListError("not a channel list image this firmware reads");
  if (crc32(data.subarray(HEADER_SIZE, size)) !== v.getUint32(12, true)) throw new ListError("bad CRC: the image is damaged");
  return v.getUint16(16, true);
}

/* For the table editor (chlistModel.ts): a list's entries, read as above */
export {
  entries as listEntries,
  num as listNumber,
  str as listString,
  CTCSS,
  DCS,
  OPMODES,
  TF_ALARM,
  TF_SAVE,
  TF_ISSI,
  TF_EVERY,
  MAX_FILTERS,
  MAX_PRIORITY,
};
