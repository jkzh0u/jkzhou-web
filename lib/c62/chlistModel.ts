// A channel list as tables, for the editor: read from a list's .h text and
// written back as .h text, which chlist.ts (and chlist.py) build. Entries
// only: comments in the file aren't kept.

import {
  buildChannelList,
  CTCSS,
  DCS,
  listEntries,
  listNumber,
  listString,
  MAX_PRIORITY,
  OPMODES,
  TF_ALARM,
  TF_EVERY,
  TF_SAVE,
} from "./chlist";

export const MODES = ["FM", "DMR", "M17", "TETRA", "NXDN", "P25"] as const;
export type Mode = (typeof MODES)[number];

export type Channel = {
  name: string;
  /** Hz */
  rx: number;
  /** Hz, 0 for receive only (FM) */
  tx: number;
  mode: Mode;
  width: 12500 | 25000;
  /** "" none, CTCSS in tenths of Hz ("1035"), or DCS ("D023N", "D023I") */
  rxTone: string;
  txTone: string;
  /** DMR and NXDN: the channel transmits */
  dmrTx: boolean;
  /** DMR and NXDN: written as CPS_CHANNEL (receive only, 25 kHz filter) */
  cps: boolean;
  /** DMR: Enhanced Privacy key, hex */
  key: string;
  /** NXDN: a trunked system's control channel (CC) or traffic channel (TRUNK) */
  trunk: "" | "CC" | "TRUNK";
};

export type Flags = {
  every: boolean;
  /** Filter ids */
  filters: string[];
  alarm: boolean;
  save: boolean;
  /** 0 none, 1 to 15 */
  priority: number;
};

export type Filter = { id: string; name: string };
export type Talkgroup = { ssi: number; name: string; flags: Flags };
export type Range = { first: number; last: number; format: string; base: number; flags: Flags };
export type Area = { la: number; name: string };
export type DmrName = { id: number; name: string };
/** An NXDN talkgroup or unit (NXDN_ID); tf: its filters as written, kept */
export type NxdnName = DmrName & { tf?: string };
/** A P25 talkgroup (P25_TG): its name, and how a trunked system follows it */
export type P25Talkgroup = { id: number; name: string; priority: number; skip: boolean; enc: boolean; tf?: string };

export type ChannelList = {
  channels: Channel[];
  filters: Filter[];
  talkgroups: Talkgroup[];
  ranges: Range[];
  areas: Area[];
  dmrNames: DmrName[];
  /** NXDN talkgroup and unit names (NXDN_ID) */
  nxdnNames: NxdnName[];
  /** P25 talkgroup names and flags (P25_TG) */
  p25Talkgroups: P25Talkgroup[];
};

export const emptyList = (): ChannelList => ({
  channels: [],
  filters: [],
  talkgroups: [],
  ranges: [],
  areas: [],
  dmrNames: [],
  nxdnNames: [],
  p25Talkgroups: [],
});

export const newChannel = (mode: Mode = "FM"): Channel => ({
  name: "",
  rx: 0,
  tx: 0,
  mode,
  width: 25000,
  rxTone: "",
  txTone: "",
  dmrTx: false,
  cps: false,
  key: "",
  trunk: "",
});

export const noFlags = (): Flags => ({ every: false, filters: [], alarm: false, save: false, priority: 0 });

const MODE_OF: Record<number, Mode> = {
  [OPMODES.OPMODE_FM]: "FM",
  [OPMODES.OPMODE_DMR]: "DMR",
  [OPMODES.OPMODE_M17]: "M17",
  [OPMODES.OPMODE_TETRA]: "TETRA",
  [OPMODES.OPMODE_NXDN]: "NXDN",
  [OPMODES.OPMODE_P25]: "P25",
};

const ascii = (b: Uint8Array) => String.fromCharCode(...b);

/** Every tone a channel can have, as typed: "103.5" (CTCSS, Hz) or "D023N" */
export const TONE_NAMES: string[] = [
  ...CTCSS.map((t) => `${Math.floor(t / 10)}.${t % 10}`),
  ...DCS.map((c) => `D${c.toString(8).padStart(3, "0")}N`),
  ...DCS.map((c) => `D${c.toString(8).padStart(3, "0")}I`),
];

/** A tone as stored ("1035", "D023N", "") to how it's typed */
export function toneName(tone: string): string {
  if (!tone || tone.startsWith("D")) return tone;
  const t = Number(tone);
  return `${Math.floor(t / 10)}.${t % 10}`;
}

/** A typed tone to how it's stored, or null when it isn't one */
export function parseTone(text: string): string | null {
  const t = text.trim().toUpperCase();
  if (!t || t === "0" || t === "NONE") return "";
  const d = /^D?([0-7]{3})([NI]?)$/.exec(t);
  if (d && t.startsWith("D") && DCS.includes(parseInt(d[1], 8))) return `D${d[1]}${d[2] || "N"}`;
  if (/^\d{2,3}(\.\d)?$/.test(t)) {
    const tenths = Math.round(Number(t) * 10);
    if (CTCSS.includes(tenths)) return String(tenths);
  }
  return null;
}

function readTone(arg: string, line: number): string {
  const m = /^\s*D([0-7]{3})([NIni]?)\s*$/.exec(arg);
  if (m) return `D${m[1]}${m[2].toUpperCase() === "I" ? "I" : "N"}`;
  const v = listNumber(arg, line);
  return v === BigInt(0) ? "" : String(v);
}

function readFlags(v: bigint, filters: Filter[]): Flags {
  const mask = v & BigInt(0xffffffff);
  const bits = mask & TF_EVERY;
  const every = bits === TF_EVERY;
  return {
    every,
    filters: every ? [] : filters.filter((_, i) => bits & (BigInt(1) << BigInt(i + 1))).map((f) => f.id),
    alarm: (mask & TF_ALARM) !== BigInt(0),
    save: (mask & TF_SAVE) !== BigInt(0),
    priority: Number(v >> BigInt(32)),
  };
}

/**
 * Read a list's .h text into tables.
 * @throws ListError, with the line, when the list doesn't build.
 */
export function readList(text: string): ChannelList {
  buildChannelList(text, true); // the same checks, and their messages
  const list = emptyList();
  const items = listEntries(text);
  const bit = new Map<string, number>();
  for (const { line, name, args } of items)
    if (name === "TETRA_FILTER") {
      bit.set(args[0], bit.size + 1);
      list.filters.push({ id: args[0], name: ascii(listString(args[1], line)) });
    }
  const n = (arg: string, line: number) => Number(listNumber(arg, line));
  for (const { line, name, args } of items) {
    const s = (i: number) => ascii(listString(args[i], line));
    if (name === "CPS_CHANNEL") {
      const f = n(args[1], line);
      list.channels.push({ ...newChannel(MODE_OF[n(args[2], line)]), name: s(0), rx: f, cps: true });
    } else if (name === "FM_CHANNEL") {
      list.channels.push({
        ...newChannel("FM"),
        name: s(0),
        rx: n(args[1], line),
        tx: n(args[2], line),
        width: n(args[3], line) === 12500 ? 12500 : 25000,
        rxTone: readTone(args[4], line),
        txTone: readTone(args[5], line),
      });
    } else if (name === "DMR_CHANNEL") {
      const rxOnly = args.length === 4 && args[3].trim() === "RX_ONLY";
      list.channels.push({ ...newChannel("DMR"), name: s(0), rx: n(args[1], line), dmrTx: !rxOnly, key: s(2) });
    } else if (name === "NXDN_CHANNEL") {
      const word = args.length === 3 ? args[2].trim() : "";
      list.channels.push({
        ...newChannel("NXDN"),
        name: s(0),
        rx: n(args[1], line),
        width: 12500,
        dmrTx: word === "TX",
        trunk: word === "CC" || word === "TRUNK" ? word : "",
      });
    } else if (name === "P25_CHANNEL") {
      list.channels.push({ ...newChannel("P25"), name: s(0), rx: n(args[1], line), width: 12500 });
    } else if (name === "TETRA_ID") {
      list.talkgroups.push({
        ssi: n(args[0], line),
        name: s(1),
        flags: readFlags(listNumber(args[2], line, bit), list.filters),
      });
    } else if (name === "TETRA_ID_RANGE") {
      list.ranges.push({
        first: n(args[0], line),
        last: n(args[1], line),
        format: s(2),
        base: n(args[3], line),
        flags: readFlags(listNumber(args[4], line, bit), list.filters),
      });
    } else if (name === "TETRA_LA") {
      list.areas.push({ la: n(args[0], line) & 0xffff, name: s(1) });
    } else if (name === "DMR_ID") {
      list.dmrNames.push({ id: n(args[0], line), name: s(1) });
    } else if (name === "NXDN_ID") {
      list.nxdnNames.push({ id: n(args[0], line), name: s(1), tf: args.length === 3 ? args[2].trim() : undefined });
    } else if (name === "P25_TG") {
      const flags = args.length === 3 ? args[2] : "";
      const prio = /P25_PRIORITY\s*\(\s*(\w+)\s*\)/.exec(flags);
      list.p25Talkgroups.push({
        id: n(args[0], line),
        name: s(1),
        priority: prio ? Number(prio[1]) : 0,
        skip: /\bP25_SKIP\b/.test(flags),
        enc: /\bP25_ENC\b/.test(flags),
        tf:
          flags
            .split("|")
            .map((f) => f.trim())
            .filter((f) => /^TF\s*\(\s*\w+\s*\)$|^TF_EVERY$/.test(f))
            .join(" | ") || undefined,
      });
    }
  }
  return list;
}

const quote = (s: string) => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;

function writeFlags(f: Flags, known: Set<string>): string {
  const parts = f.every ? ["TF_EVERY"] : f.filters.filter((id) => known.has(id)).map((id) => `TF(${id})`);
  if (f.alarm) parts.push("TF_ALARM");
  if (f.save) parts.push("TF_SAVE");
  if (f.priority) parts.push(`TF_PRIORITY(${f.priority})`);
  return parts.length ? parts.join(" | ") : "0";
}

function writeChannel(c: Channel): string {
  const name = quote(c.name);
  if (c.mode === "FM") {
    if (!c.tx && c.width === 25000 && !c.rxTone && !c.txTone) return `CPS_CHANNEL(${name}, ${c.rx}, OPMODE_FM)`;
    return `FM_CHANNEL(${name}, ${c.rx}, ${c.tx}, ${c.width}, ${c.rxTone || 0}, ${c.txTone || 0})`;
  }
  if (c.mode === "DMR" || c.mode === "NXDN") {
    if (c.cps && !c.dmrTx && !c.key) return `CPS_CHANNEL(${name}, ${c.rx}, OPMODE_${c.mode})`;
    if (c.mode === "DMR") return `DMR_CHANNEL(${name}, ${c.rx}, ${quote(c.key)}${c.dmrTx ? "" : ", RX_ONLY"})`;
    return `NXDN_CHANNEL(${name}, ${c.rx}${c.dmrTx ? ", TX" : c.trunk ? `, ${c.trunk}` : ""})`;
  }
  if (c.mode === "P25" && !c.cps) return `P25_CHANNEL(${name}, ${c.rx})`;
  return `CPS_CHANNEL(${name}, ${c.rx}, OPMODE_${c.mode})`;
}

/** Tables back to .h text, with a short note for each section */
export function writeList(list: ChannelList): string {
  const out: string[] = [
    "/*",
    " * Super62 channel list, made in the editor at jkzhou.ca/projects/c62/flashing.",
    " * Build it with scripts/chlist.py, or write it to the radio from that page.",
    " */",
  ];
  const section = (note: string, lines: string[]) => {
    if (lines.length) out.push("", `/* ${note} */`, ...lines);
  };
  const known = new Set(list.filters.map((f) => f.id));
  section("Channels, in memory mode order", list.channels.map(writeChannel));
  section("DMR names for talkgroups and radio IDs", list.dmrNames.map((d) => `DMR_ID(${d.id}, ${quote(d.name)})`));
  section("NXDN names for talkgroups and units", list.nxdnNames.map((d) => `NXDN_ID(${d.id}, ${quote(d.name)}${d.tf ? `, ${d.tf}` : ""})`));
  section(
    "P25 talkgroups: names, and how a trunked system follows them",
    list.p25Talkgroups.map((t) => {
      const flags = [t.priority ? `P25_PRIORITY(${t.priority})` : "", t.enc ? "P25_ENC" : "", t.skip ? "P25_SKIP" : "", t.tf ?? ""].filter(Boolean);
      return `P25_TG(${t.id}, ${quote(t.name)}${flags.length ? `, ${flags.join(" | ")}` : ""})`;
    }),
  );
  section("TETRA talkgroup filters, in the order # and * go through them", list.filters.map((f) => `TETRA_FILTER(${f.id}, ${quote(f.name)})`));
  section(
    "TETRA names: SSI, name, filters and flags",
    list.talkgroups.map((t) => `TETRA_ID(${t.ssi}, ${quote(t.name)}, ${writeFlags(t.flags, known)})`),
  );
  section(
    "TETRA ranges: first SSI, last SSI, name with %u, base, filters and flags",
    list.ranges.map(
      (r) => `TETRA_ID_RANGE(${r.first}, ${r.last}, ${quote(r.format)}, ${r.base}, ${writeFlags(r.flags, known)})`,
    ),
  );
  section("TETRA location areas", list.areas.map((a) => `TETRA_LA(${a.la}, ${quote(a.name)})`));
  return out.join("\n") + "\n";
}

/** A filter id: a C name, made from what was typed */
export function filterId(text: string): string {
  const id = text.toUpperCase().replace(/[^A-Z0-9_]/g, "_").replace(/^(\d)/, "_$1");
  return id || "FILTER";
}

export const PRIORITIES = Array.from({ length: MAX_PRIORITY + 1 }, (_, i) => i);

/** MHz text to Hz, or null */
export function parseMhz(text: string): number | null {
  const t = text.trim();
  if (!/^\d{1,4}(\.\d{0,6})?$/.test(t)) return null;
  const [whole, frac = ""] = t.split(".");
  return Number(whole) * 1_000_000 + Number(frac.padEnd(6, "0"));
}

/** Hz to MHz text: at least 4 decimals, more only when needed */
export function formatMhz(hz: number): string {
  if (!hz) return "";
  let frac = String(hz % 1_000_000).padStart(6, "0");
  while (frac.length > 4 && frac.endsWith("0")) frac = frac.slice(0, -1);
  return `${Math.floor(hz / 1_000_000)}.${frac}`;
}
