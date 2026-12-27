import { newChannel, newUid, withZones, zonesIn, type Channel, type ChannelList, type Mode } from "@/lib/c62/chlistModel";

/* The channels tab's bookkeeping, without React. Every channel has an id for
   as long as the editor is open: what is ticked, picked or dragged is kept by
   id, so an insert, a delete, a move or an undo can't point it elsewhere. */

export type Tab = Mode | "all";
type Snap = { list: ChannelList; ids: number[]; tab: Tab };
export type Doc = {
  list: ChannelList;
  /** One for each of list.channels, in the same order */
  ids: number[];
  /** The next id free */
  next: number;
  past: Snap[];
  future: Snap[];
  /** What the last change was typed in: more typing there is the same undo step */
  tag: string | null;
};
export type Rows = { channels: Channel[]; ids: number[] };

const UNDO_STEPS = 100;

/** The editor's state for a list from outside: no undo, ids kept for the channels still there */
export function openDoc(list: ChannelList, before?: Doc): Doc {
  let next = before?.next ?? 1;
  const known = new Map(before?.list.channels.map((c, i) => [c, before.ids[i]]));
  const ids = list.channels.map((c) => {
    const id = known.get(c);
    known.delete(c);
    return id ?? next++;
  });
  return { list, ids, next, past: [], future: [], tag: null };
}

/** A change made here, as one undo step (or part of the last one, with its tag) */
export function commit(doc: Doc, list: ChannelList, ids: number[], tab: Tab, tag: string | null = null): Doc {
  const same = tag !== null && tag === doc.tag;
  return {
    list,
    ids,
    next: ids.reduce((n, id) => Math.max(n, id + 1), doc.next),
    past: same ? doc.past : [...doc.past, { list: doc.list, ids: doc.ids, tab }].slice(-UNDO_STEPS),
    future: [],
    tag,
  };
}

/** One step back (or on), and the tab it was made on */
export function travel(doc: Doc, tab: Tab, way: "undo" | "redo"): { doc: Doc; tab: Tab } | null {
  const from = way === "undo" ? doc.past : doc.future;
  const to = from.at(-1);
  if (!to) return null;
  const rest = from.slice(0, -1);
  const other = [...(way === "undo" ? doc.future : doc.past), { list: doc.list, ids: doc.ids, tab }];
  return {
    doc: { ...doc, list: to.list, ids: to.ids, tag: null, past: way === "undo" ? rest : other, future: way === "undo" ? other : rest },
    tab: to.tab,
  };
}

/** Channels put in before index at; added: their ids. A copy of one that is
 *  still there gets a uid of its own, so it doesn't share its privacy keys;
 *  one cut and pasted back keeps them. */
export function insertAt(doc: Doc, at: number, cs: Channel[]): Rows & { added: number[] } {
  const added = cs.map((_, i) => doc.next + i);
  const channels = [...doc.list.channels];
  const ids = [...doc.ids];
  const there = new Set(channels.map((c) => c.uid));
  channels.splice(at, 0, ...cs.map((c) => (there.has(c.uid) ? { ...c, uid: newUid() } : c)));
  ids.splice(at, 0, ...added);
  return { channels, ids, added };
}

/** Channels from a file: at the end, or in place of every FM one */
export function importRows(doc: Doc, cs: Channel[], replaceFm: boolean): Rows & { added: number[] } {
  if (!replaceFm) return insertAt(doc, doc.ids.length, cs);
  const first = doc.list.channels.findIndex((c) => c.mode === "FM");
  const { channels, ids } = removeIds(doc, new Set(doc.ids.filter((_, i) => doc.list.channels[i].mode === "FM")));
  return insertAt({ ...doc, list: { ...doc.list, channels }, ids }, first < 0 ? ids.length : first, cs);
}

export function removeIds(doc: Doc, drop: Set<number>): Rows {
  const keep = (_: unknown, i: number) => !drop.has(doc.ids[i]);
  return { channels: doc.list.channels.filter(keep), ids: doc.ids.filter(keep) };
}

/** The channels in another order of the same ids */
export function inOrder(doc: Doc, ids: number[]): Rows {
  const at = new Map(doc.ids.map((id, i) => [id, doc.list.channels[i]]));
  return { ids, channels: ids.map((id) => at.get(id)!) };
}

export type Move = "up" | "down" | "top" | "bottom";

/**
 * Move rows among the shown ones. The shown rows hold certain places in the
 * full list; they are reordered among themselves and put back in those same
 * places, so channels that aren't shown (other modes, other zones) never
 * move. On a mode's tab "up" is then one up in that mode, which is the order
 * the radio numbers them in.
 */
export function moveShown(ids: number[], shown: number[], moving: Set<number>, move: Move): number[] {
  let order = [...shown];
  if (move === "top" || move === "bottom") {
    const block = order.filter((id) => moving.has(id));
    const rest = order.filter((id) => !moving.has(id));
    order = move === "top" ? [...block, ...rest] : [...rest, ...block];
  } else {
    const step = move === "up" ? 1 : -1;
    // From the end they move to, so that a run of rows moves as one
    for (let k = 0; k < order.length; k++) {
      const i = step > 0 ? k : order.length - 1 - k;
      const to = i - step;
      if (to < 0 || to >= order.length || !moving.has(order[i]) || moving.has(order[to])) continue;
      [order[i], order[to]] = [order[to], order[i]];
    }
  }
  const slots = new Set(shown);
  let n = 0;
  return ids.map((id) => (slots.has(id) ? order[n++] : id));
}

/** Rows dropped on another: they go before it, or after it when they come from above */
export function dropOn(ids: number[], moving: Set<number>, from: number, over: number): number[] {
  if (moving.has(over)) return ids;
  const after = ids.indexOf(from) < ids.indexOf(over);
  const block = ids.filter((id) => moving.has(id));
  const rest = ids.filter((id) => !moving.has(id));
  rest.splice(rest.indexOf(over) + (after ? 1 : 0), 0, ...block);
  return rest;
}

export const NARROW: Mode[] = ["NXDN", "P25", "DSTAR", "YSF", "DPMR"];
export const freshChannel = (mode: Mode, zone?: string): Channel => ({ ...newChannel(mode), zone, width: NARROW.includes(mode) ? 12500 : 25000 });
/** A channel in another mode: its name, frequency and zones stay */
export const inMode = (c: Channel, mode: Mode): Channel => (c.mode === mode ? c : withZones({ ...freshChannel(mode), name: c.name, rx: c.rx }, zonesIn(c)));

/* What a CPS_CHANNEL line can't hold: a channel read as one and given any of
   these is no longer written as one, or it would be lost */
const OWN_FIELDS: (keyof Channel)[] = ["dmrTx", "key", "trunk", "nxdn96", "p25Tg", "p25Id", "dmrCc", "dmrTs", "dmrRs", "p25Nac", "p25TxHz", "dpmrCc", "dpmrTo", "rpt"];
export function patched(c: Channel, v: Partial<Channel>): Channel {
  const own = c.cps && OWN_FIELDS.some((k) => k in v && v[k] !== c[k]);
  return { ...c, ...v, ...(own ? { cps: false } : {}) };
}

/** Transmit on or off, for any mode that can */
export function withTransmit(c: Channel, on: boolean): Partial<Channel> {
  if (c.mode === "FM") return { tx: on ? c.tx || c.rx : 0 };
  return { dmrTx: on, ...(on && c.trunk ? { trunk: "" as const } : {}) };
}

/** Where a channel transmits, Hz; 0: it only receives */
export function txOf(c: Channel): number {
  if (c.mode === "FM") return c.tx;
  if (!c.dmrTx) return 0;
  return c.p25TxHz || c.rx;
}
export function withTx(c: Channel, hz: number): Partial<Channel> {
  if (c.mode === "FM") return { tx: hz };
  return hz ? { dmrTx: true, p25TxHz: hz === c.rx ? 0 : hz } : { dmrTx: false, p25TxHz: 0 };
}
