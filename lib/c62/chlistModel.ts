// A channel list as tables, for the editor: read from a list's .h text and
// written back as .h text, which chlist.ts (and chlist.py) build. Entries
// only: comments in the file aren't kept.

import {
  buildChannelList,
  checkImage,
  crc32,
  CTCSS,
  DCS,
  ListError,
  listEntries,
  listNumber,
  listString,
  MAX_PRIORITY,
  OPMODES,
  SCAN_LISTS,
  SCAN_SKIP,
  scanWords,
  TF_ALARM,
  TF_EVERY,
  TF_ISSI,
  TF_SAVE,
} from "./chlist";
import { dpmrIdWord, dpmrParseId } from "./dpmrId";
import { rptWord, splitRpt, unpackRpt } from "./dstarRpt";

export const MODES = ["FM", "DMR", "M17", "TETRA", "NXDN", "P25", "DSTAR", "YSF", "DPMR"] as const;
export type Mode = (typeof MODES)[number];

export type Channel = {
  /** Which channel this is while it's edited: its keys point at it, as names
   *  may be shared. Not saved */
  uid: number;
  name: string;
  /** Hz */
  rx: number;
  /** Hz, 0 for receive only (FM) */
  tx: number;
  mode: Mode;
  width: 12500 | 25000;
  /** FM: AM receive (air band), receive only, no tones */
  am?: boolean;
  /** "" none, CTCSS in tenths of Hz ("1035"), or DCS ("D023N", "D023I") */
  rxTone: string;
  txTone: string;
  /** DMR and NXDN: the channel transmits */
  dmrTx: boolean;
  /** DMR and NXDN: written as CPS_CHANNEL (receive only, 25 kHz filter) */
  cps: boolean;
  /** DMR: Enhanced Privacy key, hex */
  key: string;
  /** DMR: that key's ID (0 to 255), undefined for 1 */
  keyId?: number;
  /** NXDN: a trunked system's control channel (CC) or traffic channel (TRUNK) */
  trunk: "" | "CC" | "TRUNK";
  /** NXDN: 9600 bit/s (NXDN96); undefined for NXDN48 */
  nxdn96?: boolean;
  /** P25 with transmit: the channel's own talkgroup and radio ID, 0 for Settings > P25's */
  p25Tg?: number;
  p25Id?: number;
  /** DMR: the channel's colour code (0 to 15), undefined for Settings > DMR's */
  dmrCc?: number;
  /** DMR: the timeslot sent (1 or 2), undefined for Settings > DMR's */
  dmrTs?: number;
  /** DMR: the timeslot heard (1, 2 or 3 for both), undefined for Settings > DMR's */
  dmrRs?: number;
  /** P25: the channel's own NAC (0x000 to 0xFFE), undefined for none */
  p25Nac?: number;
  /** Digital modes with transmit: a repeater's input, 0 for the receive frequency */
  p25TxHz?: number;
  /** dPMR: the channel code (0 to 63), undefined for Settings > dPMR's */
  dpmrCc?: number;
  /** dPMR with transmit: the ID its calls go to (24 bits), 0 for Settings > dPMR's */
  dpmrTo?: number;
  /** D-STAR with transmit: the repeater and its module ("VE3YYZ B"), "" or undefined for Settings' */
  rpt?: string;
  /** The zone it is in (ZONE), "" or undefined for none */
  zone?: string;
  /** The other zones it is in: zonesIn() and withZones() */
  alsoIn?: string[];
  /** its scan list (SL, 1 to 15), undefined for none */
  scanList?: number;
  /** the scan passes over it (SKIP) */
  skip?: boolean;
};

/** Every zone a channel is in */
export const zonesIn = (c: Channel): string[] => (c.zone ? [c.zone, ...(c.alsoIn ?? [])] : []);

/** The channel in these zones and no others */
export const withZones = (c: Channel, names: string[]): Channel => {
  const [zone = "", ...rest] = [...new Set(names.filter(Boolean))];
  return { ...c, zone, alsoIn: rest.length ? rest : undefined };
};

/** Every zone with a channel in it: those of the list's order first, then the
 *  others as the channels name them */
export const zoneOrder = (channels: Channel[], order: string[]): string[] => {
  const used = new Set(channels.flatMap(zonesIn));
  return [...new Set([...order.filter((z) => used.has(z)), ...used])];
};

export type Flags = {
  every: boolean;
  /** Filter ids */
  filters: string[];
  alarm: boolean;
  save: boolean;
  /** 0 none, 1 to 15 */
  priority: number;
  /** The SSI is a radio's (ISSI), not a talkgroup's (GSSI) */
  issi: boolean;
};

export type Filter = { id: string; name: string };
export type Talkgroup = { ssi: number; name: string; flags: Flags };
export type Range = { first: number; last: number; format: string; base: number; flags: Flags };
export type Area = { la: number; name: string };
/** A TETRA network's name (TETRA_MNC), by its MCC and MNC */
export type Network = { mcc: number; mnc: number; name: string };
export type DmrName = { id: number; name: string };
/** An NXDN talkgroup or unit (NXDN_ID); tf: its filters as written, kept */
export type NxdnName = DmrName & { tf?: string };
/** A privacy key (KEY): DMR Basic Privacy (key ID 0, key 1 to 255) or the
 *  NXDN scrambler (key 1 to 32767), as dPMR's (key ID 0); Hytera Basic Privacy (alg HBP, key ID 0,
 *  10, 32 or 64 hex digits in key); TEA1_SHORT: TEA1's own already-reduced
 *  32-bit key register (its weakened effective keyspace), key 8 hex digits,
 *  written as short:XXXXXXXX; channel "" for every channel, a name, or
 *  a name ending in * for every channel whose name starts so */
export type PrivacyKey = {
  mode: "DMR" | "NXDN" | "P25" | "TETRA" | "DPMR";
  alg?: "TEA1" | "TEA2" | "TEA3" | "TEA1_SHORT" | "AES256" | "HBP";
  keyId: number;
  key: number | string;
  channel: string;
  /** The one channel it is for (its uid), whatever its name; channel is
   *  unused then */
  ref?: number;
};
/** A P25 talkgroup (P25_TG): its name, and how a trunked system follows it */
export type P25Talkgroup = { id: number; name: string; priority: number; skip: boolean; enc: boolean; tf?: string };

export type ChannelList = {
  channels: Channel[];
  filters: Filter[];
  talkgroups: Talkgroup[];
  ranges: Range[];
  areas: Area[];
  networks: Network[];
  dmrNames: DmrName[];
  /** NXDN talkgroup and unit names (NXDN_ID) */
  nxdnNames: NxdnName[];
  /** P25 talkgroup names and flags (P25_TG) */
  p25Talkgroups: P25Talkgroup[];
  /** Privacy keys (KEY) */
  keys: PrivacyKey[];
  /** The zones' order on the radio; may name zones left without a channel */
  zones: string[];
};

export const emptyList = (): ChannelList => ({
  channels: [],
  filters: [],
  talkgroups: [],
  ranges: [],
  areas: [],
  networks: [],
  dmrNames: [],
  nxdnNames: [],
  p25Talkgroups: [],
  keys: [],
  zones: [],
});

let lastUid = 0;
export const newUid = () => ++lastUid;

export const newChannel = (mode: Mode = "FM"): Channel => ({
  uid: newUid(),
  name: "",
  rx: 0,
  tx: 0,
  mode,
  width: 25000,
  rxTone: "",
  txTone: "",
  // M17 channels transmit unless inhibited
  dmrTx: mode === "M17",
  cps: false,
  key: "",
  trunk: "",
});

export const noFlags = (): Flags => ({ every: false, filters: [], alarm: false, save: false, priority: 0, issi: false });

const MODE_OF: Record<number, Mode> = {
  [OPMODES.OPMODE_FM]: "FM",
  [OPMODES.OPMODE_DMR]: "DMR",
  [OPMODES.OPMODE_M17]: "M17",
  [OPMODES.OPMODE_TETRA]: "TETRA",
  [OPMODES.OPMODE_NXDN]: "NXDN",
  [OPMODES.OPMODE_P25]: "P25",
  [OPMODES.OPMODE_DSTAR]: "DSTAR",
  [OPMODES.OPMODE_YSF]: "YSF",
  [OPMODES.OPMODE_DPMR]: "DPMR",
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
    priority: Number(v >> BigInt(32)) & MAX_PRIORITY,
    issi: (v & TF_ISSI) !== BigInt(0),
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
  // Keys with CH(n), which may come before that channel
  const places: [PrivacyKey, number][] = [];
  // ZONE("Name"): the channels after it are in that zone, ZONE("A", "B") in
  // both; ZONE() ends one
  let zones: string[] = [];
  const pushChannel = list.channels.push.bind(list.channels);
  // the SL and SKIP of the entry being read
  let scan: Pick<Channel, "scanList" | "skip"> = {};
  list.channels.push = (...c: Channel[]) => pushChannel(...c.map((x) => (zones.length ? withZones({ ...x, ...scan }, zones) : { ...x, ...scan })));
  for (const { line, name, args: given } of items) {
    let args = given;
    scan = {};
    if (name.endsWith("_CHANNEL")) {
      const words = scanWords(line, given);
      args = words.args;
      scan = { ...(words.list ? { scanList: words.list } : {}), ...(words.skip ? { skip: true } : {}) };
    }
    const s = (i: number) => ascii(listString(args[i], line));
    if (name === "ZONE") {
      zones = args.length && args[0].trim() ? args.map((_, i) => s(i)) : [];
      for (const z of zones) if (!list.zones.includes(z)) list.zones.push(z);
      continue;
    }
    if (name === "CPS_CHANNEL") {
      const f = n(args[1], line);
      list.channels.push({ ...newChannel(MODE_OF[n(args[2], line)]), name: s(0), rx: f, cps: true, dmrTx: false });
    } else if (name === "FM_CHANNEL") {
      list.channels.push({
        ...newChannel("FM"),
        name: s(0),
        rx: n(args[1], line),
        tx: n(args[2], line),
        width: (args[3] ?? "").trim().toUpperCase() === "AM" || n(args[3], line) !== 12500 ? 25000 : 12500,
        am: (args[3] ?? "").trim().toUpperCase() === "AM" || undefined,
        rxTone: readTone(args[4], line),
        txTone: readTone(args[5], line),
      });
    } else if (name === "DMR_CHANNEL") {
      let cc: number | undefined;
      let ts: number | undefined;
      let rs: number | undefined;
      let kid: number | undefined;
      let txHz = 0;
      const extra = args.slice(3).filter((a) => {
        const m = /^CC\((.+)\)$/.exec(a.trim());
        const t = /^TS\((.+)\)$/.exec(a.trim());
        const r = /^RS\((.+)\)$/.exec(a.trim());
        if (m) cc = n(m[1], line);
        if (t) ts = n(t[1], line);
        if (r) rs = r[1].trim().toUpperCase() === "BOTH" ? 3 : n(r[1], line);
        const k = /^KID\((.+)\)$/.exec(a.trim());
        const x = /^TX\((.+)\)$/.exec(a.trim());
        if (k) kid = n(k[1], line);
        if (x) txHz = n(x[1], line);
        return !m && !t && !r && !k && !x;
      });
      const rxOnly = extra.length === 1 && extra[0].trim() === "RX_ONLY";
      list.channels.push({ ...newChannel("DMR"), name: s(0), rx: n(args[1], line), dmrTx: !rxOnly, key: s(2), keyId: kid === 1 ? undefined : kid, dmrCc: cc, dmrTs: ts, dmrRs: rs, p25TxHz: txHz });
    } else if (name === "NXDN_CHANNEL") {
      const words = args.slice(2).map((a) => a.trim());
      const nxdn96 = words.includes("NXDN96");
      const txHz = words.map((w) => /^TX\((.+)\)$/.exec(w)).find(Boolean);
      const word = txHz ? "TX" : (words.find((w) => w !== "NXDN96") ?? "");
      list.channels.push({
        ...newChannel("NXDN"),
        name: s(0),
        rx: n(args[1], line),
        width: 12500,
        dmrTx: word === "TX",
        p25TxHz: txHz ? n(txHz[1], line) : 0,
        trunk: word === "CC" || word === "TRUNK" ? word : "",
        ...(nxdn96 ? { nxdn96 } : {}),
      });
    } else if (name === "P25_CHANNEL") {
      // NAC(0x293) and TX(hz) may come anywhere after the frequency
      let nac: number | undefined;
      let txHz = 0;
      const rest: string[] = [];
      for (const a of args.slice(2)) {
        const w = a.trim();
        let m = /^NAC\((.+)\)$/.exec(w);
        if (m) {
          nac = n(m[1], line);
          continue;
        }
        m = /^TX\((.+)\)$/.exec(w);
        if (m) {
          txHz = n(m[1], line);
          rest.push("TX");
        } else rest.push(w);
      }
      const tx = rest[0] === "TX";
      list.channels.push({
        ...newChannel("P25"),
        name: s(0),
        rx: n(args[1], line),
        width: 12500,
        dmrTx: tx,
        p25Tg: tx && rest.length >= 3 ? n(rest[1], line) : 0,
        p25Id: tx && rest.length >= 3 ? n(rest[2], line) : 0,
        p25Nac: nac,
        p25TxHz: tx ? txHz : 0,
      });
    } else if (name === "DSTAR_CHANNEL" || name === "YSF_CHANNEL") {
      const mode = name === "DSTAR_CHANNEL" ? "DSTAR" : "YSF";
      // TX(hz) anywhere after the frequency is a repeater's input; D-STAR:
      // RPT("VE3YYZ B") names the repeater
      let txHz = 0;
      let rpt = "";
      const rest: string[] = [];
      for (const a of args.slice(2)) {
        const w = a.trim();
        const m = /^TX\((.+)\)$/.exec(w);
        const q = /^RPT\((.+)\)$/.exec(w);
        if (q) rpt = cleanRpt(ascii(listString(q[1], line)));
        else if (m) {
          txHz = n(m[1], line);
          rest.push("TX");
        } else rest.push(w);
      }
      const tx = rest[0] === "TX";
      list.channels.push({ ...newChannel(mode), name: s(0), rx: n(args[1], line), width: 12500, dmrTx: tx, p25TxHz: tx ? txHz : 0, ...(rpt ? { rpt } : {}) });
    } else if (name === "M17_CHANNEL") {
      const tx = !args.slice(2).some((a) => a.trim() === "RX_ONLY");
      let txHz = 0;
      for (const a of args.slice(2)) {
        const m = /^TX\((.+)\)$/.exec(a.trim());
        if (m) txHz = n(m[1], line);
      }
      list.channels.push({ ...newChannel("M17"), name: s(0), rx: n(args[1], line), dmrTx: tx, p25TxHz: txHz });
    } else if (name === "DPMR_CHANNEL") {
      const c: Channel = { ...newChannel("DPMR"), name: s(0), rx: n(args[1], line), width: 12500 };
      for (const a of args.slice(2)) {
        const m = /^(CC|TX|TO)(?:\((.+)\))?$/.exec(a.trim());
        if (m?.[1] === "CC") c.dpmrCc = n(m[2], line);
        else if (m?.[1] === "TO") c.dpmrTo = dpmrParseId(ascii(listString(m[2], line)));
        else if (m) {
          c.dmrTx = true;
          c.p25TxHz = m[2] ? n(m[2], line) : 0;
        }
      }
      list.channels.push(c);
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
    } else if (name === "TETRA_MNC") {
      list.networks.push({ mcc: n(args[0], line) & 0xffff, mnc: n(args[1], line) & 0xffff, name: s(2) });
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
    } else if (name === "KEY") {
      const proto = args[0].trim();
      const place = args.length === 5 ? /^CH\((.+)\)$/.exec(args[4].trim()) : null;
      const channel = args.length === 5 && !place ? s(4) : "";
      const alg = args[1].trim();
      if (proto === "TETRA") {
        list.keys.push({ mode: "TETRA", alg: alg as PrivacyKey["alg"], keyId: n(args[2], line), key: args[3].trim(), channel });
      } else if (alg === "HBP") {
        list.keys.push({ mode: "DMR", alg: "HBP", keyId: n(args[2], line), key: args[3].trim(), channel });
      } else if (alg === "AES256") {
        const mode = proto === "P25" ? "P25" : "DMR";
        list.keys.push({ mode, alg: "AES256", keyId: n(args[2], line), key: args[3].trim(), channel });
      } else {
        const mode = proto === "DMR" ? "DMR" : proto === "DPMR" ? "DPMR" : "NXDN";
        list.keys.push({ mode, keyId: n(args[2], line), key: n(args[3], line), channel });
      }
      if (place) places.push([list.keys[list.keys.length - 1], n(place[1], line)]);
    }
  }
  list.channels.push = pushChannel;
  for (const [k, at] of places) k.ref = list.channels[at - 1].uid;
  list.keys = bindKeys(list);
  return list;
}

/** Keys for a channel by its exact name become keys for that very channel (one
 *  for each, when the name is shared), so renaming it keeps them */
export function bindKeys(list: ChannelList): PrivacyKey[] {
  return list.keys.flatMap((k) => {
    if (k.ref !== undefined || !k.channel || k.channel.endsWith("*")) return [k];
    const to = list.channels.filter((c) => c.mode === k.mode && c.name === k.channel);
    return to.length ? to.map((c) => ({ ...k, channel: "", ref: c.uid })) : [k];
  });
}

/** What a key is for, as KEY's last argument: "" for every channel, a name,
 *  or CH(n) where a name wouldn't say which; null when the channel is gone or
 *  is in another mode now */
function keyTargets(list: ChannelList): (string | null)[] {
  const place = new Map(list.channels.map((c, i) => [c.uid, i]));
  const same = new Map<string, number[]>();
  list.channels.forEach((c, i) => same.set(`${c.mode} ${c.name}`, [...(same.get(`${c.mode} ${c.name}`) ?? []), i]));
  const alike = (a: PrivacyKey, b?: PrivacyKey) => b && b.ref !== undefined && a.mode === b.mode && a.alg === b.alg && a.keyId === b.keyId && a.key === b.key;
  const out: (string | null)[] = [];
  for (let i = 0; i < list.keys.length; i++) {
    const k = list.keys[i];
    if (k.ref === undefined) {
      out.push(k.channel ? quote(k.channel) : "");
      continue;
    }
    const at = place.get(k.ref);
    const c = at === undefined ? undefined : list.channels[at];
    if (!c || c.mode !== k.mode) {
      out.push(null);
      continue;
    }
    const all = same.get(`${c.mode} ${c.name}`)!;
    // One key for every channel of a name, in their order: the name says it
    const run = list.keys.slice(i, i + all.length);
    if (c.name && !c.name.endsWith("*") && run.length === all.length && run.every((r, j) => alike(k, r) && place.get(r.ref!) === all[j])) {
      out.push(quote(c.name), ...run.slice(1).map(() => null));
      i += run.length - 1;
    } else out.push(`CH(${at! + 1})`);
  }
  return out;
}

/** A repeater as kept, "VE3YYZ B"; "" when it isn't one */
export function cleanRpt(text: string): string {
  const r = splitRpt(text);
  return r ? rptWord(r.call, r.module) : "";
}

const quote = (s: string) => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n").replace(/\t/g, "\\t")}"`;

function writeFlags(f: Flags, known: Set<string>): string {
  const parts = f.every ? ["TF_EVERY"] : f.filters.filter((id) => known.has(id)).map((id) => `TF(${id})`);
  if (f.alarm) parts.push("TF_ALARM");
  if (f.save) parts.push("TF_SAVE");
  if (f.priority) parts.push(`TF_PRIORITY(${f.priority})`);
  if (f.issi) parts.push("TF_ISSI");
  return parts.length ? parts.join(" | ") : "0";
}

/** a channel's entry, with its SL and SKIP at the end */
function writeChannel(c: Channel): string {
  const words = `${c.scanList ? `, SL(${c.scanList})` : ""}${c.skip ? ", SKIP" : ""}`;
  return `${writeEntry(c).slice(0, -1)}${words})`;
}

function writeEntry(c: Channel): string {
  const name = quote(c.name);
  if (c.mode === "FM") {
    if (c.am) return `FM_CHANNEL(${name}, ${c.rx}, 0, AM, ${c.rxTone || 0}, ${c.txTone || 0})`;
    if (!c.tx && c.width === 25000 && !c.rxTone && !c.txTone) return `CPS_CHANNEL(${name}, ${c.rx}, OPMODE_FM)`;
    return `FM_CHANNEL(${name}, ${c.rx}, ${c.tx}, ${c.width}, ${c.rxTone || 0}, ${c.txTone || 0})`;
  }
  // Transmit, on the receive frequency or a repeater's input
  const tx = c.p25TxHz && c.p25TxHz !== c.rx ? `TX(${c.p25TxHz})` : "TX";
  if (c.mode === "DMR" || c.mode === "NXDN") {
    if (c.cps && !c.dmrTx && !c.key && !c.nxdn96 && !c.trunk && c.dmrCc === undefined && c.dmrTs === undefined && c.dmrRs === undefined) return `CPS_CHANNEL(${name}, ${c.rx}, OPMODE_${c.mode})`;
    if (c.mode === "DMR")
      return `DMR_CHANNEL(${name}, ${c.rx}, ${quote(c.key)}${c.dmrCc === undefined ? "" : `, CC(${c.dmrCc})`}${c.dmrTs === undefined ? "" : `, TS(${c.dmrTs})`}${c.dmrRs === undefined ? "" : `, RS(${c.dmrRs === 3 ? "BOTH" : c.dmrRs})`}${c.key && c.keyId !== undefined && c.keyId !== 1 ? `, KID(${c.keyId})` : ""}${c.dmrTx ? (tx === "TX" ? "" : `, ${tx}`) : ", RX_ONLY"})`;
    if (c.nxdn96) return `NXDN_CHANNEL(${name}, ${c.rx}, NXDN96${c.dmrTx ? `, ${tx}` : c.trunk ? `, ${c.trunk}` : ""})`;
    return `NXDN_CHANNEL(${name}, ${c.rx}${c.dmrTx ? `, ${tx}` : c.trunk ? `, ${c.trunk}` : ""})`;
  }
  if (c.mode === "P25" && (!c.cps || c.dmrTx || c.p25Nac !== undefined)) {
    const nac = c.p25Nac === undefined ? "" : `, NAC(0x${c.p25Nac.toString(16).toUpperCase().padStart(3, "0")})`;
    if (!c.dmrTx) return `P25_CHANNEL(${name}, ${c.rx}${nac})`;
    const own = c.p25Tg || c.p25Id ? `, ${c.p25Tg ?? 0}, ${c.p25Id ?? 0}` : "";
    return `P25_CHANNEL(${name}, ${c.rx}, ${tx}${nac}${own})`;
  }
  if ((c.mode === "DSTAR" || c.mode === "YSF") && (!c.cps || c.dmrTx)) return `${c.mode}_CHANNEL(${name}, ${c.rx}${c.dmrTx ? `, ${tx}` : ""}${c.mode === "DSTAR" && c.dmrTx && c.rpt ? `, RPT(${quote(c.rpt)})` : ""})`;
  if (c.mode === "M17" && (!c.cps || c.dmrTx)) return `M17_CHANNEL(${name}, ${c.rx}${c.dmrTx ? (tx === "TX" ? "" : `, ${tx}`) : ", RX_ONLY"})`;
  if (c.mode === "DPMR" && (!c.cps || c.dmrTx || c.dpmrCc !== undefined)) {
    const to = c.dpmrTo ? `, TO(${quote(dpmrIdWord(c.dpmrTo))})` : "";
    return `DPMR_CHANNEL(${name}, ${c.rx}${c.dpmrCc === undefined ? "" : `, CC(${c.dpmrCc})`}${c.dmrTx ? `, ${tx}${to}` : ""})`;
  }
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
  // Zones: ZONE("Name") before a zone's channels, ZONE("A", "B") for those in
  // both, ZONE() after them. A zone's place is where it is first named: named
  // up front when the channels name them in another order
  const channelLines: string[] = [];
  const order = zoneOrder(list.channels, list.zones);
  const zoneLine = (names: string[]) => `ZONE(${names.map(quote).join(", ")})`;
  const inOrder = (c: Channel) => {
    const own = zonesIn(c);
    return own.length > 1 ? order.filter((z) => own.includes(z)) : own;
  };
  const named = [...new Set(list.channels.flatMap(inOrder))];
  if (named.some((z, i) => z !== order[i])) channelLines.push(...order.map((z) => zoneLine([z])), "ZONE()");
  let zone = "ZONE()";
  for (const c of list.channels) {
    const z = zoneLine(inOrder(c));
    if (z !== zone) channelLines.push(z);
    zone = z;
    channelLines.push(writeChannel(c));
  }
  const targets = keyTargets(list);
  section("Channels, in memory mode order; long up and down go through the zones", channelLines);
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
  section("TETRA networks", list.networks.map((m) => `TETRA_MNC(${m.mcc}, ${m.mnc}, ${quote(m.name)})`));
  section(
    "Privacy keys: DMR Basic Privacy (BP, Hytera HBP), the NXDN and dPMR scramblers and TETRA TEA; a channel name or CH(n), the nth channel, or none for every channel",
    list.keys.flatMap((k, i) => {
      const to = targets[i];
      if (to === null) return [];
      const scheme =
        k.alg === "AES256" || k.alg === "HBP"
          ? k.alg
          : k.alg === "TEA1_SHORT"
            ? "TEA1"
            : k.mode === "DMR"
              ? "BP"
              : k.mode === "NXDN" || k.mode === "DPMR"
                ? "SCRAMBLER"
                : (k.alg ?? "TEA1");
      const keyText = k.alg === "TEA1_SHORT" ? `short:${k.key}` : k.key;
      return [`KEY(${k.mode}, ${scheme}, ${k.keyId}, ${keyText}${to ? `, ${to}` : ""})`];
    }),
  );
  return out.join("\n") + "\n";
}

/** A filter id: a C name, made from what was typed */
export function filterId(text: string): string {
  const id = text.toUpperCase().replace(/[^A-Z0-9_]/g, "_").replace(/^(\d)/, "_$1");
  return id || "FILTER";
}

export const PRIORITIES = Array.from({ length: MAX_PRIORITY + 1 }, (_, i) => i);

/** Printable ASCII only, as the list takes; accents and curly quotes made plain */
export function plainText(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\s+/g, " ")
    .replace(/[^\x20-\x7e]/g, "")
    .trim();
}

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

/* Reading an image back into tables, as for a list pulled from the radio */

const BW_25 = 1;
const RX_ONLY = 0x01;
const CONTROL = 0x02;
const TRAFFIC = 0x04;
const NXDN96 = 0x08;
const NXDN96_TX = 0x10;
const DPMR_TX = 0x10;
const TONE_ON = 0x80;
const RX_DCS = 0x01;
const TX_DCS = 0x02;
const RX_DCS_INV = 0x04;
const TX_DCS_INV = 0x08;
const NXDN_NAME_FLAG = 2 ** 24;
const P25_NAME_FLAG = 2 ** 25;
const HEADER_SIZE = 32;
const align4 = (n: number) => n + ((4 - (n % 4)) % 4);

/** A tone byte (and its DCS flags) as the model keeps it */
function toneOf(v: number, dcs: boolean, inv: boolean): string {
  if (!(v & TONE_ON)) return "";
  const i = v & 0x7f;
  if (dcs) return i < DCS.length ? `D${DCS[i].toString(8).padStart(3, "0")}${inv ? "I" : "N"}` : "";
  return i < CTCSS.length ? String(CTCSS[i]) : "";
}

/** How many bytes the image and its extensions take, from what is read so
 *  far: when the answer is above data.length, read up to it and ask again */
export function imageExtent(data: Uint8Array): number {
  if (data.length < HEADER_SIZE) return HEADER_SIZE;
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let end = v.getUint32(8, true);
  if (end > data.length) return end;
  for (const magic of ["DMRC", "TGFM", "KEYS", "ZONE", "SCNL", "MNCN"]) {
    const at = align4(end);
    if (at + 16 > 0x10000) return end;
    if (at + 16 > data.length) return at + 16;
    if (ascii(data.subarray(at, at + 4)) !== magic) return end;
    end = at + v.getUint32(at + 8, true);
    if (end > data.length) return end;
  }
  return end;
}

/**
 * A channel list image back into tables: what the radio holds, to edit.
 * Comments and filter ids aren't in an image: filters get ids from their
 * names. A name or name pattern of KEY comes back as one key per channel.
 *
 * @throws ListError when it isn't a channel list image.
 */
export function readImage(data: Uint8Array): ChannelList {
  checkImage(data);
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const u8 = (at: number) => data[at];
  const u16 = (at: number) => v.getUint16(at, true);
  const u32 = (at: number) => v.getUint32(at, true);
  const size = u32(8);
  const strAt = u32(28);
  const cstr = (base: number, ref: number) => {
    let end = base + ref;
    while (end < data.length && data[end] !== 0) end++;
    return ascii(data.subarray(base + ref, end));
  };
  const str = (ref: number) => cstr(strAt, ref);
  const [nc, nf, ni, nl, nr] = [16, 18, 20, 22, 24].map(u16);
  const list = emptyList();

  let at = HEADER_SIZE;
  for (let i = 0; i < nc; i++, at += 20) {
    const rx = u32(at);
    const tx = u32(at + 4);
    const mode = MODE_OF[u8(at + 12)];
    if (!mode) throw new ListError(`channel ${i + 1} of the list has a mode this page doesn't know (${u8(at + 12)}): made by a newer firmware?`);
    const bw = u8(at + 13);
    const flags = u8(at + 14);
    const tf = u8(at + 17);
    const c: Channel = { ...newChannel(mode), name: str(u32(at + 8)), rx };
    if (mode === "FM") {
      c.tx = flags & RX_ONLY ? 0 : tx || rx;
      c.width = (bw & 1) === BW_25 ? 25000 : 12500;
      if (bw & 2) c.am = true;
      c.rxTone = toneOf(u8(at + 15), !!(tf & RX_DCS), !!(tf & RX_DCS_INV));
      c.txTone = toneOf(u8(at + 16), !!(tf & TX_DCS), !!(tf & TX_DCS_INV));
    } else if (bw === BW_25 && flags === RX_ONLY && [15, 16, 17, 18, 19].every((k) => u8(at + k) === 0)) {
      // CPS_CHANNEL: nothing but a frequency and a mode. Edited on the radio
      // it keeps its width but can have the rest, which is read below (digital
      // modes have one width whatever the record says)
      c.cps = true;
      c.dmrTx = false;
    } else if (mode === "DMR" || mode === "NXDN" || mode === "P25" || mode === "DSTAR" || mode === "YSF" || mode === "M17") {
      if (mode === "NXDN" && flags & NXDN96) c.nxdn96 = true;
      c.width = mode === "DMR" || mode === "M17" ? 25000 : 12500;
      if (mode === "NXDN") c.trunk = flags & CONTROL ? "CC" : flags & TRAFFIC ? "TRUNK" : "";
      // DMR: the colour code + 1 in the receive tone byte
      if (mode === "DMR" && (u8(at + 15) & 0x1f) >= 1 && (u8(at + 15) & 0x1f) <= 16) c.dmrCc = (u8(at + 15) & 0x1f) - 1;
      // DMR: the timeslot heard in its bits 5 and 6 (1, 2, 3 both)
      if (mode === "DMR" && ((u8(at + 15) >> 5) & 3) !== 0) c.dmrRs = (u8(at + 15) >> 5) & 3;
      // DMR: the timeslot sent in the transmit tone byte
      if (mode === "DMR" && (u8(at + 16) === 1 || u8(at + 16) === 2)) c.dmrTs = u8(at + 16);
      // An NXDN96 channel that transmits keeps RX_ONLY, for older firmware
      c.dmrTx = c.nxdn96 ? !!(flags & NXDN96_TX) : !(flags & RX_ONLY);
      if (mode === "P25") {
        // Its own talkgroup (tone bytes) and radio ID (tone flags, spare bytes)
        c.p25Tg = u8(at + 15) | (u8(at + 16) << 8);
        c.p25Id = tf | (u16(at + 18) << 8);
      }
      if (c.dmrTx && tx && tx !== rx) c.p25TxHz = tx;
      // D-STAR: the repeater in the same bytes, 40 bits
      if (mode === "DSTAR") {
        const rpt = unpackRpt(u8(at + 15) + u8(at + 16) * 2 ** 8 + tf * 2 ** 16 + u16(at + 18) * 2 ** 24);
        if (rpt) c.rpt = rpt;
      }
      if (mode === "P25") {
        // NAC + 1 in the bandwidth byte's bits 1-7 and the flags' bits 3-7
        const v = (bw >> 1) | ((flags >> 3) << 7);
        if (v) c.p25Nac = v - 1;
      }
    } else if (mode === "DPMR") {
      // The channel code + 1 in the receive tone byte
      c.width = 12500;
      if (u8(at + 15) >= 1 && u8(at + 15) <= 64) c.dpmrCc = u8(at + 15) - 1;
      // RX_ONLY is always set; the ID called in the tone flags and spare bytes
      c.dmrTx = !!(flags & DPMR_TX);
      c.dpmrTo = tf | (u16(at + 18) << 8);
      if (c.dmrTx && tx && tx !== rx) c.p25TxHz = tx;
    } else c.cps = true;
    list.channels.push(c);
  }
  const ids = new Set<string>();
  for (let i = 0; i < nf; i++, at += 4) {
    const name = str(u32(at));
    let id = filterId(name);
    for (let n = 2; ids.has(id); n++) id = `${filterId(name)}_${n}`;
    ids.add(id);
    list.filters.push({ id, name });
  }
  const flagsOf = (mask: number, prio: number) => readFlags(BigInt(mask) | (BigInt(prio) << BigInt(32)), list.filters);
  for (let i = 0; i < ni; i++, at += 12) {
    const w = u32(at);
    list.talkgroups.push({ ssi: w & 0xffffff, name: str(u32(at + 4)), flags: flagsOf(u32(at + 8), w >>> 24) });
  }
  for (let i = 0; i < nl; i++, at += 8) list.areas.push({ la: u16(at), name: str(u32(at + 4)) });
  for (let i = 0; i < nr; i++, at += 20) {
    const w = u32(at);
    list.ranges.push({
      first: w & 0xffffff,
      last: u32(at + 4),
      format: str(u32(at + 8)),
      base: u32(at + 12),
      flags: flagsOf(u32(at + 16), w >>> 24),
    });
  }

  // The extensions: each only when it's whole and its CRC holds
  const whole = (at: number, magic: string, headerSize: number, sizeAt: number, crcAt: number) => {
    if (at + headerSize > data.length || ascii(data.subarray(at, at + 4)) !== magic) return 0;
    const n = u32(at + sizeAt);
    if (n < headerSize || at + n > data.length) return 0;
    return crc32(data.subarray(at + headerSize, at + n)) === u32(at + crcAt) ? n : 0;
  };
  const dmrAt = align4(size);
  const dmrSize = whole(dmrAt, "DMRC", 20, 8, 12);
  if (!dmrSize) return list;
  const nDmr = u16(dmrAt + 6);
  const nKeys = u16(dmrAt + 16);
  const namesAt = dmrAt + 20 + 8 * nDmr + 8 * nKeys;
  for (let i = 0; i < nKeys; i++) {
    const r = dmrAt + 20 + 8 * nDmr + 8 * i;
    const ch = list.channels[u16(r)];
    if (ch?.mode === "DMR") {
      const hex = Array.from(data.subarray(r + 3, r + 8), (b) => b.toString(16).padStart(2, "0"))
        .join("")
        .toUpperCase()
        .replace(/^0+(?=.)/, "");
      ch.key = hex;
      if (u8(r + 2) !== 1) ch.keyId = u8(r + 2);
    }
  }
  const tgfAt = align4(dmrAt + dmrSize);
  const tgfSize = whole(tgfAt, "TGFM", 16, 8, 12);
  const masks = new Map<number, number>();
  for (let i = 0; tgfSize && i < u16(tgfAt + 6); i++) masks.set(u32(tgfAt + 16 + 8 * i), u32(tgfAt + 20 + 8 * i));
  const tfOf = (key: number): string | undefined => {
    const m = masks.get(key);
    if (!m) return undefined;
    if ((m & Number(TF_EVERY)) === Number(TF_EVERY)) return "TF_EVERY";
    return list.filters.filter((_, i) => m & (1 << (i + 1))).map((f) => `TF(${f.id})`).join(" | ") || undefined;
  };
  for (let i = 0; i < nDmr; i++) {
    const r = dmrAt + 20 + 8 * i;
    const w = u32(r);
    const name = cstr(namesAt, u32(r + 4));
    if (w & P25_NAME_FLAG) {
      const id = w & 0xffff;
      list.p25Talkgroups.push({
        id,
        name,
        priority: (w >>> 26) & 15,
        skip: ((w >>> 30) & 1) === 1,
        enc: w >>> 31 === 1,
        tf: tfOf(id + P25_NAME_FLAG),
      });
    } else if (w & NXDN_NAME_FLAG) {
      const id = w & 0xffff;
      list.nxdnNames.push({ id, name, tf: tfOf(id + NXDN_NAME_FLAG) });
    } else list.dmrNames.push({ id: w & 0xffffff, name });
  }

  if (!tgfSize) return list;
  const keysAt = align4(tgfAt + tgfSize);
  // KEYS v2 (0.7.0): 40-byte records, a key of up to 32 bytes; v1 (0.6.0 and
  // before): 12-byte, a 5-byte key
  const keysVer = keysAt + 16 <= data.length ? u16(keysAt + 4) : 0;
  const keysRec = keysVer === 2 ? 40 : keysVer === 1 ? 12 : 0;
  const keysSize = keysRec ? whole(keysAt, "KEYS", 16, 8, 12) : 0;
  const TEA = { 4: "TEA1", 5: "TEA2", 6: "TEA3", 9: "TEA1_SHORT" } as const;
  for (let i = 0; keysSize && i < u16(keysAt + 6); i++) {
    const r = keysAt + 16 + keysRec * i;
    const ch = u16(r);
    const proto = u8(r + 2);
    const alg = u8(r + 3);
    const mode = proto === 0 ? "DMR" : proto === 1 ? "NXDN" : proto === 2 ? "P25" : proto === 4 ? "DPMR" : "TETRA";
    // For one channel, by its place in the list: names may be shared
    if (ch !== 0xffff && !list.channels[ch]) continue;
    const channel = "";
    const ref = ch === 0xffff ? undefined : list.channels[ch].uid;
    if (proto > 4 || ![1, 2, 4, 5, 6, 7, 8, 9].includes(alg)) throw new ListError(`the list has a privacy key this page doesn't know (${proto}, ${alg}): made by a newer firmware?`);
    if (mode === "TETRA") {
      const keyBytes = alg === 9 ? 4 : 10;
      const hex = Array.from({ length: keyBytes }, (_, j) => u8(r + 6 + j).toString(16).padStart(2, "0")).join("");
      list.keys.push({ mode, alg: TEA[alg as 4 | 5 | 6 | 9], keyId: u8(r + 4), key: hex, channel, ref });
    } else if (alg === 8 && keysRec === 40) {
      const hex = Array.from({ length: u8(r + 5) }, (_, j) => u8(r + 6 + j).toString(16).padStart(2, "0")).join("");
      list.keys.push({ mode: "DMR", alg: "HBP", keyId: u8(r + 4), key: hex, channel, ref });
    } else if (alg === 7) {
      const hex = Array.from({ length: 32 }, (_, j) => u8(r + 6 + j).toString(16).padStart(2, "0")).join("");
      list.keys.push({ mode: mode as "DMR" | "P25", alg: "AES256", keyId: u8(r + 4), key: hex, channel, ref });
    } else {
      const key = alg === 2 ? u8(r + 6) : u16(r + 6);
      list.keys.push({ mode, keyId: u8(r + 4), key, channel, ref });
    }
  }
  if (!keysSize) return list;
  const zoneAt = align4(keysAt + keysSize);
  const zoneSize = whole(zoneAt, "ZONE", 16, 8, 12);
  const nz = zoneSize ? u16(zoneAt + 6) : 0;
  let entries = 0;
  for (let i = 0; i < nz; i++) entries += u16(zoneAt + 16 + 8 * i + 6);
  const zNamesAt = zoneAt + 16 + 8 * nz + 2 * entries;
  for (let i = 0; i < nz; i++) {
    const r = zoneAt + 16 + 8 * i;
    const zname = cstr(zNamesAt, u32(r));
    if (!list.zones.includes(zname)) list.zones.push(zname);
    for (let j = 0; j < u16(r + 6); j++) {
      const n = u16(zoneAt + 16 + 8 * nz + 2 * (u16(r + 4) + j));
      const c = list.channels[n];
      if (c) list.channels[n] = withZones(c, [...zonesIn(c), zname]);
    }
  }
  if (zoneSize) readScan(list, data, align4(zoneAt + zoneSize), whole);
  return list;
}

/** the scan lists after the zones, taken as the firmware takes them: all or none */
function readScan(list: ChannelList, data: Uint8Array, at: number, whole: (at: number, magic: string, headerSize: number, sizeAt: number, crcAt: number) => number) {
  const size = whole(at, "SCNL", 16, 8, 12);
  if (!size) return;
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const n = v.getUint16(at + 6, true);
  if (v.getUint16(at + 4, true) !== 1 || size !== 16 + 4 * n) return;
  const entries: { ch: number; scanList: number; flags: number }[] = [];
  for (let i = 0, last = -1; i < n; i++) {
    const r = at + 16 + 4 * i;
    const e = { ch: v.getUint16(r, true), scanList: data[r + 2], flags: data[r + 3] };
    if (e.ch <= last || e.ch >= list.channels.length || e.scanList > SCAN_LISTS || e.flags & ~SCAN_SKIP || (!e.scanList && !e.flags)) return;
    last = e.ch;
    entries.push(e);
  }
  for (const e of entries) {
    const c = list.channels[e.ch];
    if (e.scanList) c.scanList = e.scanList;
    if (e.flags & SCAN_SKIP) c.skip = true;
  }
  readMnc(list, data, align4(at + size), whole);
}

/** the TETRA network names after the scan lists, taken as the firmware
 *  takes them: all or none */
function readMnc(list: ChannelList, data: Uint8Array, at: number, whole: (at: number, magic: string, headerSize: number, sizeAt: number, crcAt: number) => number) {
  const size = whole(at, "MNCN", 16, 8, 12);
  if (!size) return;
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const n = v.getUint16(at + 6, true);
  if (v.getUint16(at + 4, true) !== 1) return;
  const namesAt = at + 16 + 8 * n;
  const cstr = (base: number, ref: number) => {
    let end = base + ref;
    while (end < data.length && data[end] !== 0) end++;
    return ascii(data.subarray(base + ref, end));
  };
  for (let i = 0; i < n; i++) {
    const r = at + 16 + 8 * i;
    list.networks.push({ mcc: v.getUint16(r, true), mnc: v.getUint16(r + 2, true), name: cstr(namesAt, v.getUint32(r + 4, true)) });
  }
}

/** Read the channel list image the radio holds, through a burner in burn
 *  mode: the image, then each extension after it */
export async function pullImage(
  read: (addr: number, size: number) => Promise<Uint8Array>,
  addr: number,
  onProgress?: (done: number, total: number) => void,
): Promise<Uint8Array> {
  let data: Uint8Array = await read(addr, HEADER_SIZE);
  if (ascii(data.subarray(0, 4)) !== "OCHL") throw new ListError("the radio has no channel list (no OCHL where it goes)");
  for (let want = imageExtent(data); want > data.length; want = imageExtent(data)) {
    if (want > 0x10000) throw new ListError("the radio's channel list is too big to be one: damaged?");
    const more = await read(addr + data.length, want - data.length);
    const next = new Uint8Array(want);
    next.set(data);
    next.set(more, data.length);
    data = next;
    onProgress?.(data.length, want);
  }
  return data;
}
/** Where the list edited on the radio is kept: two banks, each with a header */
const EDIT_BANK_SIZE = 0x10000;
const EDIT_HEADER_SIZE = 28;
const EDIT_IMAGE_AT = 256;
const EDIT_IMAGE_MAX = 0x10000 - 0x100;
/** The flashed list's partition, which the edited copy's base CRC covers */
const FLASHED_SIZE = 0x10000;

export interface PulledList {
  image: Uint8Array;
  /** The list edited on the radio (front panel programming), not the flashed one */
  edited: boolean;
  /** An edited copy was there but made from an older flashed list: the radio ignores it too */
  ignored: boolean;
  /** The edited copy's sequence number */
  seq?: number;
}

/**
 * Read the channel list the radio is using: the list edited on the radio
 * if there is a good one made from the flashed list, as the radio itself
 * picks it (newest bank first, one that fails its CRC leaves the one
 * before, one made from another flashed list is ignored), else the
 * flashed list. Only the headers are read first: the whole flashed
 * partition is read (for its CRC) only when an edited copy is there.
 */
export async function pullBest(
  read: (addr: number, size: number) => Promise<Uint8Array>,
  flashedAddr: number,
  editAddr: number,
  onProgress?: (done: number, total: number) => void,
): Promise<PulledList> {
  const banks: { bank: number; seq: number; imageLen: number; imageCrc: number; baseCrc: number }[] = [];
  for (let bank = 0; bank < 2; bank++) {
    const h = await read(editAddr + bank * EDIT_BANK_SIZE, EDIT_HEADER_SIZE);
    const v = new DataView(h.buffer, h.byteOffset, h.byteLength);
    const seq = v.getUint32(8, true);
    const imageLen = v.getUint32(12, true);
    const ok =
      v.getUint32(0, true) === 0x4548434f && // "OCHE"
      v.getUint16(4, true) === 1 &&
      v.getUint16(6, true) === EDIT_HEADER_SIZE &&
      seq !== 0 &&
      seq !== 0xffffffff &&
      imageLen > 0 &&
      imageLen <= EDIT_IMAGE_MAX &&
      v.getUint32(24, true) === crc32(h.subarray(0, 24));
    if (ok) banks.push({ bank, seq, imageLen, imageCrc: v.getUint32(16, true), baseCrc: v.getUint32(20, true) });
  }
  banks.sort((a, b) => b.seq - a.seq);

  if (banks.length === 0) {
    const image = await pullImage(read, flashedAddr, onProgress);
    return { image, edited: false, ignored: false };
  }

  const flashed = await read(flashedAddr, FLASHED_SIZE);
  onProgress?.(1, 2);
  const flashedCrc = crc32(flashed);
  for (const b of banks) {
    const image = await read(editAddr + b.bank * EDIT_BANK_SIZE + EDIT_IMAGE_AT, b.imageLen);
    if (crc32(image) !== b.imageCrc) continue; // damaged: the older bank, as the radio does
    if (b.baseCrc === flashedCrc) {
      onProgress?.(2, 2);
      return { image, edited: true, ignored: false, seq: b.seq };
    }
    // Made from another flashed list: the radio uses the flashed one
    if (ascii(flashed.subarray(0, 4)) !== "OCHL") throw new ListError("the radio has no channel list (no OCHL where it goes)");
    return { image: flashed.slice(0, Math.min(imageExtent(flashed), FLASHED_SIZE)), edited: false, ignored: true, seq: b.seq };
  }
  const image = await pullImage(read, flashedAddr, onProgress);
  return { image, edited: false, ignored: false };
}
