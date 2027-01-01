"use client";

import { useState, type ReactNode } from "react";
import { Check, ChevronDown, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import C62Channels from "./C62Channels";
import type { ChirpFile } from "./C62Chirp";
import {
  Cell,
  EditTable,
  FIELD,
  NameInput,
  Panel,
  ParsedInput,
  PasteNames,
  PICK,
  integer,
  mergeNames,
  plain,
  type CellsProps,
  type Jump,
} from "./C62ListFields";
import C62Systems, { emptySystem, outOfReach, systemsOf } from "./C62Systems";
import C62Zones, { zonesOf } from "./C62Zones";
import {
  PRIORITIES,
  TONE_NAMES,
  filterId,
  formatMhz,
  noFlags,
  type Area,
  type ChannelList,
  type Channel,
  type DmrName,
  type Filter,
  type Flags,
  type Network,
  type P25Talkgroup,
  type PrivacyKey,
  type Range,
  type Talkgroup,
} from "@/lib/c62/chlistModel";

/* The channel list editor: a sidebar with the parts of the list, and the one
   picked beside it. */

/** Something about the list, and where: a section's id, a row of it */
export type Issue = { text: string; section: string; index?: number };

/** What the tables would build with trouble, in words, and where it is */
export function listIssues(list: ChannelList): Issue[] {
  const p: Issue[] = [];
  list.channels.forEach((c, i) => {
    const what = `channel ${i + 1}${c.name ? ` (${c.name})` : ""}`;
    if (!c.rx) p.push({ text: `${what}: no frequency`, section: "channels", index: i });
    if (c.mode === "DMR" && c.key && !/^[0-9A-Fa-f]{1,10}$/.test(c.key)) p.push({ text: `${what}: the key is 1 to 10 hex digits`, section: "channels", index: i });
  });
  const ids = new Set<string>();
  list.filters.forEach((f, i) => {
    if (ids.has(f.id)) p.push({ text: `filter ${i + 1}: the id ${f.id} is used twice`, section: "filters", index: i });
    ids.add(f.id);
  });
  if (list.filters.length > 30) p.push({ text: "at most 30 filters", section: "filters" });
  list.ranges.forEach((r, i) => {
    const what = `range ${i + 1}`;
    if ((r.format.match(/%u/g) ?? []).length !== 1 || /%[^u%]/.test(r.format.replace(/%%/g, "")))
      p.push({ text: `${what}: the name needs exactly one %u, e.g. "Unit %u"`, section: "ranges", index: i });
    if (r.last < r.first) p.push({ text: `${what}: the last SSI comes before the first`, section: "ranges", index: i });
  });
  const dmr = new Set<number>();
  list.dmrNames.forEach((d, i) => {
    if (!d.id) p.push({ text: `DMR name ${i + 1}: no ID`, section: "dmr", index: i });
    else if (dmr.has(d.id)) p.push({ text: `DMR ID ${d.id} is named twice`, section: "dmr", index: i });
    dmr.add(d.id);
  });
  const nxdn = new Set<number>();
  list.nxdnNames.forEach((d, i) => {
    if (!d.id) p.push({ text: `NXDN name ${i + 1}: no ID`, section: "nxdn", index: i });
    else if (d.id > 65535) p.push({ text: `NXDN name ${i + 1}: IDs go up to 65535`, section: "nxdn", index: i });
    else if (nxdn.has(d.id)) p.push({ text: `NXDN ID ${d.id} is named twice`, section: "nxdn", index: i });
    nxdn.add(d.id);
  });
  const p25 = new Set<number>();
  list.p25Talkgroups.forEach((t, i) => {
    if (!t.id) p.push({ text: `P25 talkgroup ${i + 1}: no number`, section: "p25", index: i });
    else if (t.id > 65535) p.push({ text: `P25 talkgroup ${i + 1}: talkgroups go up to 65535`, section: "p25", index: i });
    else if (p25.has(t.id)) p.push({ text: `P25 talkgroup ${t.id} is listed twice`, section: "p25", index: i });
    p25.add(t.id);
  });
  const keyed = new Set<string>();
  list.keys.forEach((k, i) => {
    const what = `key ${i + 1}`;
    if (k.alg === "AES256") {
      if (!/^[0-9a-fA-F]{64}$/.test(String(k.key))) p.push({ text: `${what}: an AES-256 key is 64 hex digits`, section: "keys", index: i });
      if (!(k.keyId >= 0 && k.keyId <= 255)) p.push({ text: `${what}: the key ID is 0 to 255`, section: "keys", index: i });
    } else if (k.alg === "HBP") {
      if (!/^([0-9a-fA-F]{10}|[0-9a-fA-F]{32}|[0-9a-fA-F]{64})$/.test(String(k.key)))
        p.push({ text: `${what}: a Hytera Basic Privacy key is 10, 32 or 64 hex digits`, section: "keys", index: i });
    } else if (k.mode === "TETRA" && k.alg === "TEA1_SHORT") {
      if (!/^[0-9a-fA-F]{8}$/.test(String(k.key))) p.push({ text: `${what}: a TEA1 short key is 8 hex digits`, section: "keys", index: i });
    } else if (k.mode === "TETRA") {
      if (!/^[0-9a-fA-F]{20}$/.test(String(k.key))) p.push({ text: `${what}: a TETRA TEA key is 20 hex digits`, section: "keys", index: i });
    } else {
      const kn = Number(k.key);
      if (k.mode === "DMR" ? !(kn >= 1 && kn <= 255) : !(kn >= 1 && kn <= 32767))
        p.push({ text: `${what}: ${k.mode === "DMR" ? "a Basic Privacy key is 1 to 255" : "a scrambler key is 1 to 32767"}`, section: "keys", index: i });
      if (k.mode === "NXDN" && !(k.keyId >= 0 && k.keyId <= 255)) p.push({ text: `${what}: the key ID is 0 to 255`, section: "keys", index: i });
    }
    // A key bound to one channel (ref) has an empty name: it's that channel's,
    // not every channel's
    const bound = k.ref === undefined ? undefined : list.channels.find((c) => c.uid === k.ref);
    const forWhom = k.ref !== undefined ? (bound?.name ?? "a channel") : k.channel || "every channel";
    if (k.ref === undefined && k.channel) {
      const prefix = k.channel.endsWith("*");
      const stem = prefix ? k.channel.slice(0, -1) : k.channel;
      if (!list.channels.some((c) => c.mode === k.mode && (prefix ? c.name.startsWith(stem) : c.name === stem)))
        p.push({ text: `${what}: no ${k.mode} channel named ${k.channel}`, section: "keys", index: i });
    }
    const id = `${k.mode},${k.mode === "DMR" && k.alg !== "AES256" ? 0 : k.keyId},${k.ref !== undefined ? `#${k.ref}` : k.channel}`;
    if (keyed.has(id)) p.push({ text: `${what}: a second ${k.mode} key${k.mode === "NXDN" || k.alg === "AES256" ? ` ID ${k.keyId}` : ""} for ${forWhom}`, section: "keys", index: i });
    keyed.add(id);
  });
  return p;
}

/** The same, in words only: a list with any doesn't build */
export function listProblems(list: ChannelList): string[] {
  return listIssues(list).map((i) => i.text);
}

/** Channels this radio won't hear: the list builds all the same */
export function listWarnings(list: ChannelList): Issue[] {
  return list.channels.flatMap((c, index) => {
    const why = outOfReach(c.rx, c.mode);
    return why ? [{ text: `channel ${index + 1}${c.name ? ` (${c.name})` : ""}, ${formatMhz(c.rx)} MHz: ${why}`, section: "channels", index }] : [];
  });
}

/** The filters a talkgroup or range is in */
function FiltersCell({ flags, filters, onChange }: { flags: Flags; filters: ChannelList["filters"]; onChange: (f: Flags) => void }) {
  const left = filters.filter((f) => !flags.filters.includes(f.id));
  const nameOf = (id: string) => filters.find((f) => f.id === id)?.name ?? id;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {flags.every ? (
        <span className="inline-flex items-center gap-1 rounded border border-foreground/60 px-1.5 py-0.5 text-xs">
          every filter
          <button type="button" className="cursor-pointer text-muted-foreground hover:text-foreground" onClick={() => onChange({ ...flags, every: false })} aria-label="remove">
            ×
          </button>
        </span>
      ) : (
        flags.filters.map((id) => (
          <span key={id} className="inline-flex items-center gap-1 rounded border border-input px-1.5 py-0.5 text-xs">
            {nameOf(id)}
            <button
              type="button"
              className="cursor-pointer text-muted-foreground hover:text-foreground"
              onClick={() => onChange({ ...flags, filters: flags.filters.filter((f) => f !== id) })}
              aria-label={`remove ${nameOf(id)}`}
            >
              ×
            </button>
          </span>
        ))
      )}
      {!flags.every && (filters.length > 0) && (
        <select
          value=""
          onChange={(e) => {
            const v = e.target.value;
            if (v === "*") onChange({ ...flags, every: true, filters: [] });
            else if (v) onChange({ ...flags, filters: [...flags.filters, v] });
          }}
          title="add a filter"
          aria-label="add a filter"
          className="w-8 cursor-pointer appearance-none rounded border border-dashed border-input bg-transparent py-0.5 text-center text-xs text-muted-foreground hover:border-ring"
        >
          <option value="">+</option>
          <option value="*">every filter</option>
          {left.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}

/** Alarm, saving and priority of a talkgroup or range */
function OptionsCell({ flags, onChange }: { flags: Flags; onChange: (f: Flags) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 pt-1">
      <label className="inline-flex items-center gap-1 text-xs text-muted-foreground" title="calls turn the screen red and beep">
        <input type="checkbox" className="cursor-pointer accent-foreground" checked={flags.alarm} onChange={(e) => onChange({ ...flags, alarm: e.target.checked })} />
        alarm
      </label>
      <label className="inline-flex items-center gap-1 text-xs text-muted-foreground" title="saved when Save calls is set to Marked">
        <input type="checkbox" className="cursor-pointer accent-foreground" checked={flags.save} onChange={(e) => onChange({ ...flags, save: e.target.checked })} />
        save
      </label>
      <Priority value={flags.priority} onChange={(priority) => onChange({ ...flags, priority })} />
    </div>
  );
}

/* ---- the cells of each table ---- */

const DMR_MAX = 16777215;
const ID_MAX = 65535;
const parse24 = integer(DMR_MAX);
const parse16 = integer(ID_MAX);
const parse32 = integer(0xffffffff);
const parse8 = integer(255);
const parse15 = integer(32767);

function DmrCells({ row, set }: CellsProps<DmrName, undefined>) {
  return (
    <>
      <Cell>
        <ParsedInput label="ID" value={row.id} format={plain} parse={parse24} onChange={(id) => set({ id })} placeholder="3020" />
      </Cell>
      <Cell>
        <NameInput value={row.name} onChange={(name) => set({ name })} />
      </Cell>
    </>
  );
}

function NxdnCells({ row, set }: CellsProps<DmrName, undefined>) {
  return (
    <>
      <Cell>
        <ParsedInput label="ID" value={row.id} format={plain} parse={parse16} onChange={(id) => set({ id })} placeholder="299" />
      </Cell>
      <Cell>
        <NameInput value={row.name} onChange={(name) => set({ name })} />
      </Cell>
    </>
  );
}

const MINI = "cursor-pointer rounded border border-input bg-transparent px-1 py-0.5 text-xs text-muted-foreground";

function Priority({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <select value={value} onChange={(e) => onChange(Number(e.target.value))} title="priority: its calls take over from lower ones" aria-label="priority" className={MINI}>
      {PRIORITIES.map((p) => (
        <option key={p} value={p}>
          {p ? `priority ${p}` : "no priority"}
        </option>
      ))}
    </select>
  );
}

function P25Cells({ row, set }: CellsProps<P25Talkgroup, undefined>) {
  return (
    <>
      <Cell>
        <ParsedInput label="talkgroup" value={row.id} format={plain} parse={parse16} onChange={(id) => set({ id })} placeholder="105" />
      </Cell>
      <Cell>
        <NameInput value={row.name} onChange={(name) => set({ name })} />
      </Cell>
      <Cell>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1.5">
          <Priority value={row.priority} onChange={(priority) => set({ priority })} />
          <label className="inline-flex cursor-pointer items-center gap-1 text-xs text-muted-foreground" title="encrypted: named, not played">
            <input type="checkbox" className="cursor-pointer accent-foreground" checked={row.enc} onChange={(e) => set({ enc: e.target.checked })} />
            encrypted
          </label>
          <label className="inline-flex cursor-pointer items-center gap-1 text-xs text-muted-foreground" title="not followed on a trunked system">
            <input type="checkbox" className="cursor-pointer accent-foreground" checked={row.skip} onChange={(e) => set({ skip: e.target.checked })} />
            skip
          </label>
        </div>
      </Cell>
    </>
  );
}

function KeyCells({ row: k, set, ctx: channels }: CellsProps<PrivacyKey, Channel[]>) {
  // A key bound to one channel shows its name; typing another unbinds it
  const name = k.ref === undefined ? k.channel : (channels.find((c) => c.uid === k.ref)?.name ?? "");
  return (
    <>
      <Cell>
        <select
          aria-label="mode"
          value={k.alg === "AES256" ? (k.mode === "P25" ? "P25-AES" : "DMR-AES") : k.alg === "HBP" ? "DMR-HBP" : k.mode}
          onChange={(e) => {
            const v = e.target.value;
            if (v === "DMR-HBP") set({ mode: "DMR", alg: "HBP", keyId: 0, key: "" });
            else if (v === "DMR-AES") set({ mode: "DMR", alg: "AES256", keyId: 1, key: "" });
            else if (v === "P25-AES") set({ mode: "P25", alg: "AES256", keyId: 1, key: "" });
            else if (v === "TETRA") set({ mode: "TETRA", alg: "TEA1", keyId: 0, key: "" });
            else if (v === "NXDN") set({ mode: "NXDN", alg: undefined, keyId: 1, key: 0 });
            else if (v === "DPMR") set({ mode: "DPMR", alg: undefined, keyId: 0, key: 0 });
            else set({ mode: "DMR", alg: undefined, keyId: 0, key: 0 });
          }}
          className={PICK}
        >
          <option value="DMR">DMR basic privacy</option>
          <option value="DMR-HBP">DMR Hytera basic privacy</option>
          <option value="NXDN">NXDN scrambler</option>
          <option value="DPMR">dPMR scrambler</option>
          <option value="TETRA">TETRA TEA</option>
          <option value="DMR-AES">DMR AES-256 (TX)</option>
          <option value="P25-AES">P25 AES-256 (TX)</option>
        </select>
      </Cell>
      <Cell>
        {k.mode === "NXDN" || k.alg === "AES256" ? (
          <ParsedInput label="key ID" value={k.keyId} format={String} parse={parse8} onChange={(keyId) => set({ keyId })} placeholder="1" />
        ) : k.mode === "TETRA" ? (
          <select aria-label="algorithm" value={k.alg ?? "TEA1"} onChange={(e) => set({ alg: e.target.value as PrivacyKey["alg"] })} className={PICK}>
            <option value="TEA1">TEA1</option>
            <option value="TEA1_SHORT">TEA1 short key</option>
            <option value="TEA2">TEA2</option>
            <option value="TEA3">TEA3</option>
          </select>
        ) : (
          <span className="inline-block pt-1.5 text-xs text-muted-foreground" title="these calls send no key ID">
            none
          </span>
        )}
      </Cell>
      <Cell>
        {k.mode === "TETRA" || k.alg === "AES256" || k.alg === "HBP" ? (
          <input
            value={String(k.key)}
            aria-label="key"
            onChange={(e) => set({ key: e.target.value.trim() })}
            placeholder={k.alg === "AES256" ? "64 hex digits" : k.alg === "HBP" ? "10, 32 or 64 hex digits" : k.alg === "TEA1_SHORT" ? "8 hex digits" : "00112233445566778899"}
            className={cn(FIELD, "font-mono")}
            spellCheck={false}
          />
        ) : (
          <ParsedInput
            label="key"
            value={k.key as number}
            format={plain}
            parse={k.mode === "DMR" ? parse8 : parse15}
            onChange={(key) => set({ key })}
            placeholder={k.mode === "DMR" ? "7" : "1234"}
          />
        )}
      </Cell>
      <Cell>
        <input value={name} aria-label="channel" list="c62-key-channels" onChange={(e) => set({ channel: e.target.value, ref: undefined })} placeholder="every channel" className={FIELD} />
      </Cell>
    </>
  );
}

/** A filter's id, taken when it's left: half typed it may be another filter's */
function FilterIdInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      value={draft ?? value}
      aria-label="id"
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        if (draft !== null && filterId(draft) !== value) onChange(filterId(draft));
        setDraft(null);
      }}
      className={cn(FIELD, "font-mono")}
    />
  );
}

function FilterCells({ row, set }: CellsProps<Filter, undefined>) {
  return (
    <>
      <Cell>
        <FilterIdInput value={row.id} onChange={(id) => set({ id })} />
      </Cell>
      <Cell>
        <NameInput value={row.name} onChange={(name) => set({ name })} />
      </Cell>
    </>
  );
}

const isRadio = (t: Talkgroup) => t.flags.issi;
const isGroup = (t: Talkgroup) => !t.flags.issi;

function TalkgroupCells({ row, set, ctx: filters }: CellsProps<Talkgroup, Filter[]>) {
  return (
    <>
      <Cell>
        <ParsedInput label="SSI" value={row.ssi} format={plain} parse={parse24} onChange={(ssi) => set({ ssi })} />
      </Cell>
      <Cell>
        <NameInput value={row.name} onChange={(name) => set({ name })} />
      </Cell>
      <Cell>
        <FiltersCell flags={row.flags} filters={filters} onChange={(flags) => set({ flags })} />
      </Cell>
      <Cell>
        <OptionsCell flags={row.flags} onChange={(flags) => set({ flags })} />
      </Cell>
      <Cell>
        <select
          value={row.flags.issi ? "issi" : "gssi"}
          onChange={(e) => set({ flags: { ...row.flags, issi: e.target.value === "issi" } })}
          title="moves it to the other page"
          aria-label="type"
          className={MINI}
        >
          <option value="gssi">talkgroup</option>
          <option value="issi">radio</option>
        </select>
      </Cell>
    </>
  );
}

function RangeCells({ row, set, ctx: filters }: CellsProps<Range, Filter[]>) {
  return (
    <>
      <Cell className="space-y-1">
        <ParsedInput label="first SSI" value={row.first} format={plain} parse={parse24} onChange={(first) => set({ first })} placeholder="first" />
        <ParsedInput label="last SSI" value={row.last} format={plain} parse={parse24} onChange={(last) => set({ last })} placeholder="last" />
      </Cell>
      <Cell className="space-y-1">
        <input
          value={row.format}
          aria-label="name, with %u"
          onChange={(e) => set({ format: e.target.value.replace(/[^\x20-\x7e]/g, "") })}
          placeholder="Unit %u"
          className={cn(FIELD, "font-mono")}
        />
        <ParsedInput label="base" value={row.base} format={String} parse={parse32} onChange={(base) => set({ base })} />
      </Cell>
      <Cell>
        <FiltersCell flags={row.flags} filters={filters} onChange={(flags) => set({ flags })} />
      </Cell>
      <Cell>
        <OptionsCell flags={row.flags} onChange={(flags) => set({ flags })} />
      </Cell>
    </>
  );
}

function AreaCells({ row, set }: CellsProps<Area, undefined>) {
  return (
    <>
      <Cell>
        <ParsedInput label="location area" value={row.la} format={String} parse={parse16} onChange={(la) => set({ la })} />
      </Cell>
      <Cell>
        <NameInput value={row.name} onChange={(name) => set({ name })} />
      </Cell>
    </>
  );
}

function NetworkCells({ row, set }: CellsProps<Network, undefined>) {
  return (
    <>
      <Cell>
        <ParsedInput label="MCC" value={row.mcc} format={String} parse={parse16} onChange={(mcc) => set({ mcc })} />
      </Cell>
      <Cell>
        <ParsedInput label="MNC" value={row.mnc} format={String} parse={parse16} onChange={(mnc) => set({ mnc })} />
      </Cell>
      <Cell>
        <NameInput value={row.name} onChange={(name) => set({ name })} />
      </Cell>
    </>
  );
}

const ID_NAME = [{ label: "ID", className: "w-32" }, { label: "name" }];

/** Filters written with a name, "TF(OPS) | TF(RAIL)", after one is renamed ("" removes it) */
function swapTf(tf: string | undefined, from: string, to: string): string | undefined {
  if (!tf) return tf;
  const parts = tf.split("|").map((t) => {
    const m = /^\s*TF\s*\(\s*(\w+)\s*\)\s*$/.exec(t);
    return m && m[1] === from ? (to ? `TF(${to})` : "") : t.trim();
  });
  return parts.filter(Boolean).join(" | ") || undefined;
}

/** Rename a filter everywhere it's used, or remove it ("") */
export function replaceFilter(list: ChannelList, index: number, to: string): ChannelList {
  const from = list.filters[index].id;
  // Its id twice (a problem of its own): the names stay with the other one
  const shared = list.filters.some((f, j) => j !== index && f.id === from);
  const filters = to ? list.filters.map((f, j) => (j === index ? { ...f, id: to } : f)) : list.filters.filter((_, j) => j !== index);
  if (shared) return { ...list, filters };
  const swap = <T extends { flags: Flags }>(t: T): T =>
    t.flags.filters.includes(from) ? { ...t, flags: { ...t.flags, filters: t.flags.filters.flatMap((x) => (x !== from ? [x] : to ? [to] : [])) } } : t;
  const swapName = <T extends { tf?: string }>(t: T): T => (t.tf ? { ...t, tf: swapTf(t.tf, from, to) } : t);
  return {
    ...list,
    filters,
    talkgroups: list.talkgroups.map(swap),
    ranges: list.ranges.map(swap),
    nxdnNames: list.nxdnNames.map(swapName),
    p25Talkgroups: list.p25Talkgroups.map(swapName),
  };
}

/* ---- the shell ---- */

type Item = { id: string; label: string; count: number };

const NAV_ITEM =
  "flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring/50";

function NavItem({ item, active, dim, onPick, badge }: { item: Item; active: boolean; dim?: boolean; onPick: (id: string) => void; badge?: ReactNode }) {
  return (
    <li>
      <button
        type="button"
        aria-current={active ? "page" : undefined}
        onClick={() => onPick(item.id)}
        className={cn(NAV_ITEM, active ? "bg-sky-500/15 font-medium text-sky-200" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground", dim && !active && "opacity-60")}
      >
        <span className="min-w-0 flex-1">{item.label}</span>
        {badge ?? <span className="font-mono text-xs tabular-nums">{item.count}</span>}
      </button>
    </li>
  );
}

function NavGroup({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <div className="border-t py-2 first:border-t-0 first:pt-0 last:pb-0">
      {title && <p className="px-2.5 pt-1 pb-1.5 text-xs text-muted-foreground/70">{title}</p>}
      <ul className="space-y-0.5">{children}</ul>
    </div>
  );
}

export default function C62ListEditor({
  list,
  onChange,
  chirp,
  onChirpClose,
}: {
  list: ChannelList;
  onChange: (l: ChannelList) => void;
  /** A CHIRP CSV file opened, shown with the channels until it's added or closed */
  chirp: ChirpFile | null;
  onChirpClose: () => void;
}) {
  const set = <K extends keyof ChannelList>(key: K, value: ChannelList[K]) => onChange({ ...list, [key]: value });
  const [picked, setTab] = useState("channels");
  const tab = chirp ? "channels" : picked;
  /** The row to show in the part picked, from a problem, a zone or a system */
  const [jump, setJump] = useState<Jump | null>(null);
  const [tetraOpen, setTetraOpen] = useState<boolean | null>(null);
  const [draft, setDraft] = useState(() => emptySystem());

  const pick = (id: string) => {
    setTab(id);
    setJump(null);
    if (chirp) onChirpClose();
  };
  const goTo = (section: string, index?: number) => {
    setTab(section);
    setJump((j) => (index === undefined ? null : { index, nonce: (j?.nonce ?? 0) + 1 }));
  };
  const openChannel = (index: number) => goTo("channels", index);

  const issues = listIssues(list);
  const warnings = listWarnings(list);

  const main: Item[] = [
    { id: "channels", label: "channels", count: list.channels.length },
    { id: "zones", label: "zones", count: zonesOf(list).length },
    { id: "systems", label: "trunked systems", count: systemsOf(list.channels).length },
  ];
  const names: Item[] = [
    { id: "dmr", label: "DMR contacts", count: list.dmrNames.length },
    { id: "nxdn", label: "NXDN contacts", count: list.nxdnNames.length },
    { id: "p25", label: "P25 talkgroups", count: list.p25Talkgroups.length },
  ];
  const keys: Item = { id: "keys", label: "keys", count: list.keys.length };
  const tetra: Item[] = [
    { id: "filters", label: "filters", count: list.filters.length },
    { id: "talkgroups", label: "talkgroups (GSSI)", count: list.talkgroups.filter((t) => !t.flags.issi).length },
    { id: "radios", label: "radios (ISSI)", count: list.talkgroups.filter((t) => t.flags.issi).length },
    { id: "ranges", label: "ranges", count: list.ranges.length },
    { id: "areas", label: "location areas", count: list.areas.length },
    { id: "networks", label: "networks", count: list.networks.length },
  ];
  const problems: Item = { id: "problems", label: "problems", count: issues.length };
  const hasTetra = list.channels.some((c) => c.mode === "TETRA") || tetra.some((t) => t.count > 0);
  const showTetra = tetra.some((t) => t.id === tab) || (tetraOpen ?? hasTetra);

  const option = (i: Item) => (
    <option key={i.id} value={i.id}>
      {i.label} ({i.count})
    </option>
  );
  const navItem = (i: Item, dim = false) => <NavItem key={i.id} item={i} active={i.id === tab} dim={dim} onPick={pick} />;
  const problemBadge = issues.length ? (
    <span className="min-w-5 rounded-full bg-red-500/20 px-1.5 text-center font-mono text-xs text-red-300">{issues.length}</span>
  ) : warnings.length ? (
    <span className="inline-flex items-center gap-1 font-mono text-xs text-amber-300">
      <TriangleAlert className="size-3.5" aria-label="warnings" />
      {warnings.length}
    </span>
  ) : (
    <Check className="size-3.5 text-emerald-400" aria-label="none" />
  );

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[12rem_minmax(0,1fr)]">
      <datalist id="c62-tones">
        {TONE_NAMES.map((t) => (
          <option key={t} value={t} />
        ))}
      </datalist>
      <datalist id="c62-key-channels">
        {[...new Set(list.channels.filter((c) => ["DMR", "NXDN", "DPMR", "P25", "TETRA"].includes(c.mode)).map((c) => c.name))].map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>

      {/* narrow screens: one box to pick the part from */}
      <div className="flex items-center gap-2 lg:hidden">
        <select value={tab} onChange={(e) => pick(e.target.value)} aria-label="part of the list" className={cn(PICK, "h-10 flex-1")}>
          {main.map(option)}
          <optgroup label="names">{names.map(option)}</optgroup>
          {option(keys)}
          <optgroup label="TETRA">{tetra.map(option)}</optgroup>
          {option(problems)}
        </select>
        {issues.length + warnings.length > 0 && tab !== "problems" && (
          <button
            type="button"
            onClick={() => pick("problems")}
            className={cn(
              "inline-flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-md border px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
              issues.length ? "border-red-500/40 bg-red-500/10 text-red-300" : "border-amber-500/40 bg-amber-500/10 text-amber-300",
            )}
            aria-label={issues.length ? `${issues.length} problems` : `${warnings.length} warnings`}
          >
            <TriangleAlert className="size-4" />
            {issues.length || warnings.length}
          </button>
        )}
      </div>

      <nav aria-label="parts of the list" className="sticky top-4 hidden max-h-[calc(100vh-2rem)] overflow-y-auto rounded-md border p-2 lg:block">
        {/* With the first ones: at the end the console bar covers it on a low window */}
        <NavGroup>
          {main.map((i) => navItem(i))}
          <NavItem item={problems} active={tab === "problems"} onPick={pick} badge={problemBadge} />
        </NavGroup>
        <NavGroup title="names">{names.map((i) => navItem(i))}</NavGroup>
        <NavGroup>{navItem(keys)}</NavGroup>
        <div className="border-t py-2">
          <button
            type="button"
            aria-expanded={showTetra}
            disabled={tetra.some((t) => t.id === tab)}
            onClick={() => setTetraOpen(!showTetra)}
            className="flex w-full cursor-pointer items-center rounded-md px-2.5 py-1 text-left text-xs text-muted-foreground/70 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 disabled:cursor-default"
          >
            <span className="flex-1">TETRA</span>
            <ChevronDown className={cn("size-3.5 transition-transform", !showTetra && "-rotate-90")} />
          </button>
          {showTetra && <ul className="mt-0.5 space-y-0.5">{tetra.map((i) => navItem(i, !hasTetra))}</ul>}
        </div>
      </nav>

      <div className="min-w-0">
        {tab === "channels" && (
          // Its panel is sticky: clip, not a scroll box, which would hold it in place
          <section aria-label="channels" className="overflow-x-clip pb-1">
            <C62Channels list={list} onChange={onChange} focus={chirp ? null : jump} chirp={chirp} onChirpClose={() => pick("channels")} />
          </section>
        )}
        {tab === "zones" && <C62Zones list={list} onChange={onChange} onOpen={openChannel} />}
        {tab === "systems" && <C62Systems list={list} onChange={onChange} onOpen={openChannel} draft={draft} onDraft={setDraft} />}

        {tab === "dmr" && (
          <EditTable
            title="DMR contacts"
            help="names shown in place of talkgroup and radio numbers."
            rows={list.dmrNames}
            onRows={(rows) => set("dmrNames", rows)}
            columns={ID_NAME}
            Cells={DmrCells}
            make={() => ({ id: 0, name: "" })}
            addLabel="add"
            searchText={(d) => `${d.id} ${d.name}`}
            empty="no DMR names yet: add one, or paste a list."
            jump={jump}
            paste={(close) => (
              <PasteNames
                max={DMR_MAX}
                existing={list.dmrNames}
                onClose={close}
                onAdd={(p, rename) => {
                  set("dmrNames", mergeNames(list.dmrNames, p, rename, ({ id, name }) => ({ id, name })).rows);
                  close();
                }}
              />
            )}
          />
        )}
        {tab === "nxdn" && (
          <EditTable
            title="NXDN contacts"
            help="talkgroups and units, shown in place of their numbers in N mode."
            rows={list.nxdnNames}
            onRows={(rows) => set("nxdnNames", rows)}
            columns={ID_NAME}
            Cells={NxdnCells}
            make={() => ({ id: 0, name: "" })}
            addLabel="add"
            searchText={(d) => `${d.id} ${d.name}`}
            empty="no NXDN names yet: add one, or paste a list."
            jump={jump}
            paste={(close) => (
              <PasteNames
                max={ID_MAX}
                existing={list.nxdnNames}
                onClose={close}
                onAdd={(p, rename) => {
                  set("nxdnNames", mergeNames(list.nxdnNames, p, rename, ({ id, name }) => ({ id, name })).rows);
                  close();
                }}
              />
            )}
          />
        )}
        {tab === "p25" && (
          <EditTable
            title="P25 talkgroups"
            help={
              <>
                names shown in place of the numbers in P mode.
                <More>
                  on a trunked system, a priority call takes over from a lower one, encrypted ones are known before their grants say so, and
                  skipped ones aren&apos;t followed. with settings &gt; P25 &gt; talkgroups set to listed, only these are followed.
                </More>
              </>
            }
            rows={list.p25Talkgroups}
            onRows={(rows) => set("p25Talkgroups", rows)}
            columns={[{ label: "talkgroup", className: "w-28" }, { label: "name" }, { label: "follow", className: "w-72" }]}
            Cells={P25Cells}
            make={() => ({ id: 0, name: "", priority: 0, skip: false, enc: false })}
            addLabel="add"
            searchText={(t) => `${t.id} ${t.name}${t.enc ? " encrypted" : ""}${t.skip ? " skip" : ""}`}
            empty="no talkgroups yet: add one, or paste a list, such as a table from RadioReference."
            minWidth="min-w-[36rem]"
            jump={jump}
            paste={(close) => (
              <PasteNames
                max={ID_MAX}
                existing={list.p25Talkgroups}
                encryption
                onClose={close}
                onAdd={(p, rename) => {
                  const make = ({ id, name, enc }: (typeof p)[number]): P25Talkgroup => ({ id, name, enc, priority: 0, skip: false });
                  set("p25Talkgroups", mergeNames(list.p25Talkgroups, p, rename, make, (t, { name, enc }) => ({ ...t, name, enc: t.enc || enc })).rows);
                  close();
                }}
              />
            )}
          />
        )}
        {tab === "keys" && (
          <EditTable
            title="keys"
            help={
              <>
                keys for scrambled calls. leave the channel empty for every channel and the vfo. use keys you&apos;re entitled to, on your own
                systems.
                <More>
                  <ul className="list-disc space-y-1 pl-4">
                    <li>DMR basic privacy: a key index, 1 to 255. Hytera&apos;s: 10, 32 or 64 hex digits.</li>
                    <li>NXDN scrambler: 1 to 32767, for the key ID the calls send.</li>
                    <li>dPMR scrambler: 1 to 32767, no key ID; not yet checked on a real call.</li>
                    <li>TETRA TEA: 20 hex digits (80 bits).</li>
                    <li>
                      TEA1 short key: 8 hex digits, already-reduced to TEA1&apos;s own 32-bit key register (e.g. recovered with a tool like
                      TEAtime). Unlike the 80-bit key, it only decrypts the cell it was recovered from.
                    </li>
                    <li>
                      DMR and P25 AES-256: 64 hex digits. they encrypt your own transmissions for a radio holding the same key and key ID; the radio
                      does not decode AES it receives.
                    </li>
                    <li>
                      channel: name one, or end a name with * for every channel starting so, like a whole trunked system (GO*). a channel named
                      exactly wins over a *.
                    </li>
                    <li>TETRA TEA and AES-256 work from 0.7.0, straight from the list.</li>
                  </ul>
                </More>
              </>
            }
            rows={list.keys}
            onRows={(rows) => set("keys", rows)}
            columns={[{ label: "mode", className: "w-48" }, { label: "key ID", className: "w-24" }, { label: "key" }, { label: "channel" }]}
            Cells={KeyCells}
            ctx={list.channels}
            make={(): PrivacyKey => ({ mode: "NXDN", keyId: 1, key: 0, channel: "" })}
            addLabel="add"
            searchText={(k) => `${k.mode} ${k.alg ?? ""} ${k.keyId} ${k.ref === undefined ? k.channel : (list.channels.find((c) => c.uid === k.ref)?.name ?? "")}`}
            empty="no keys: scrambled calls stay silent or garbled."
            minWidth="min-w-[40rem]"
            jump={jump}
          />
        )}
        {tab === "filters" && (
          <EditTable
            title="TETRA filters"
            help={<>what # and * step through on the radio, after &quot;All&quot;. up to 30.</>}
            rows={list.filters}
            onRows={(rows) => set("filters", rows)}
            onSet={(i, v) => {
              const next = v.id !== undefined ? replaceFilter(list, i, v.id) : list;
              onChange({ ...next, filters: next.filters.map((f, j) => (j === i ? { ...f, ...v } : f)) });
            }}
            onRemove={(i) => onChange(replaceFilter(list, i, ""))}
            columns={[{ label: "id (in the .h)", className: "w-40" }, { label: "name" }]}
            Cells={FilterCells}
            make={() => {
              let n = list.filters.length + 1;
              while (list.filters.some((f) => f.id === `FILTER${n}`)) n++;
              return { id: `FILTER${n}`, name: "" };
            }}
            addLabel="add"
            searchText={(f) => `${f.id} ${f.name}`}
            empty="no filters yet."
            movable
            maxRows={30}
            jump={jump}
          />
        )}
        {(tab === "talkgroups" || tab === "radios") && (
          <EditTable
            key={tab}
            title={tab === "radios" ? "TETRA radios" : "TETRA talkgroups"}
            help={
              tab === "radios"
                ? "names of single radios, by ISSI. a call shows who is talking. needs 0.8.6 or newer: older firmware gives calls with these radios top priority."
                : "names of talkgroups, by GSSI. alarm calls beep and turn the screen red; higher priority calls take over."
            }
            only={tab === "radios" ? isRadio : isGroup}
            rows={list.talkgroups}
            onRows={(rows) => set("talkgroups", rows)}
            columns={[{ label: tab === "radios" ? "ISSI" : "GSSI", className: "w-28" }, { label: "name", className: "w-48" }, { label: "filters" }, { label: "calls", className: "w-40" }, { label: "type", className: "w-28" }]}
            Cells={TalkgroupCells}
            ctx={list.filters}
            make={() => ({ ssi: 0, name: "", flags: { ...noFlags(), issi: tab === "radios" } })}
            addLabel="add"
            searchText={(t) => `${t.ssi} ${t.name} ${filterNames(t.flags, list.filters)}`}
            empty={tab === "radios" ? "no TETRA radios yet. in a list made before, they are under talkgroups: set their type to radio." : "no TETRA talkgroups yet."}
            minWidth="min-w-[46rem]"
            jump={jump}
          />
        )}
        {tab === "ranges" && (
          <EditTable
            title="TETRA ranges"
            help={<>name a block of SSIs: %u is the SSI minus the base, so base 500000 shows 500123 as &quot;Unit 123&quot;.</>}
            rows={list.ranges}
            onRows={(rows) => set("ranges", rows)}
            columns={[
              { label: "first, last SSI", className: "w-32" },
              { label: "name, base", className: "w-44" },
              { label: "filters" },
              { label: "calls", className: "w-40" },
            ]}
            Cells={RangeCells}
            ctx={list.filters}
            make={() => ({ first: 0, last: 0, format: "Unit %u", base: 0, flags: noFlags() })}
            addLabel="add"
            searchText={(r) => `${r.first} ${r.last} ${r.format} ${filterNames(r.flags, list.filters)}`}
            empty="no ranges yet."
            minWidth="min-w-[40rem]"
            jump={jump}
          />
        )}
        {tab === "areas" && (
          <EditTable
            title="TETRA location areas"
            help="shown as where the radio is."
            rows={list.areas}
            onRows={(rows) => set("areas", rows)}
            columns={[{ label: "LA", className: "w-32" }, { label: "name" }]}
            Cells={AreaCells}
            make={() => ({ la: 0, name: "" })}
            addLabel="add"
            searchText={(a) => `${a.la} ${a.name}`}
            empty="no location areas yet."
            jump={jump}
          />
        )}
        {tab === "networks" && (
          <EditTable
            title="TETRA networks"
            help="shown instead of the MCC and MNC, before a cell is named or once it's known."
            rows={list.networks}
            onRows={(rows) => set("networks", rows)}
            columns={[{ label: "MCC", className: "w-28" }, { label: "MNC", className: "w-28" }, { label: "name" }]}
            Cells={NetworkCells}
            make={() => ({ mcc: 0, mnc: 0, name: "" })}
            addLabel="add"
            searchText={(m) => `${m.mcc} ${m.mnc} ${m.name}`}
            empty="no networks yet."
            jump={jump}
          />
        )}
        {tab === "problems" && <Problems issues={issues} warnings={warnings} onGo={goTo} />}
      </div>
    </div>
  );
}

const filterNames = (f: Flags, filters: Filter[]) =>
  f.every ? "every filter" : filters.filter((x) => f.filters.includes(x.id)).map((x) => x.name).join(" ");

/** The rest of an explanation, on request */
function More({ children }: { children: ReactNode }) {
  return (
    <details className="mt-1">
      <summary className="w-fit cursor-pointer rounded-sm outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50">more about these</summary>
      <div className="mt-1.5">{children}</div>
    </details>
  );
}

function Problems({ issues, warnings, onGo }: { issues: Issue[]; warnings: Issue[]; onGo: (section: string, index?: number) => void }) {
  const rows = (items: Issue[], tone: string) => (
    <ul className="space-y-1.5 p-3 text-sm">
      {items.map((p, i) => (
        <li key={i}>
          <button
            type="button"
            onClick={() => onGo(p.section, p.index)}
            className={cn("flex w-full cursor-pointer items-center gap-3 rounded-md border px-3 py-2 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring/50", tone)}
          >
            <span className="min-w-0 flex-1 break-words">{p.text}</span>
            <span className="shrink-0 text-xs underline underline-offset-2">show</span>
          </button>
        </li>
      ))}
    </ul>
  );
  return (
    <div className="space-y-4">
      <Panel title="problems" help={issues.length ? "the list can't be built or written until these are fixed." : undefined}>
        {issues.length ? (
          rows(issues, "border-red-500/30 bg-red-500/10 text-red-200 hover:bg-red-500/20")
        ) : (
          <p className="flex items-center justify-center gap-2 px-4 py-8 text-sm text-muted-foreground">
            <Check className="size-4 text-emerald-400" />
            no problems: the list builds as it is.
          </p>
        )}
      </Panel>
      {warnings.length > 0 && (
        <Panel title="out of reach" help="the list builds with these, but the radio won't hear them.">
          {rows(warnings, "border-amber-500/30 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20")}
        </Panel>
      )}
    </div>
  );
}
