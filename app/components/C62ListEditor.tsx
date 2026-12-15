"use client";

import { Fragment, createContext, useContext, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { BTN } from "./C62Ui";
import {
  MODES,
  PRIORITIES,
  TONE_NAMES,
  filterId,
  formatMhz,
  newChannel,
  noFlags,
  parseMhz,
  parseTone,
  toneName,
  type Channel,
  type ChannelList,
  type Flags,
  type Mode,
  type PrivacyKey,
} from "@/lib/c62/chlistModel";

/* The console's look (C62Ui.tsx), a size smaller for the table */
const INPUT =
  "h-8 w-full min-w-0 rounded-md border border-input bg-transparent px-2 text-sm text-foreground shadow-xs outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30";
const SELECT = `${INPUT} cursor-pointer pr-1`;
const SMALL_BUTTON =
  "inline-flex h-7 min-w-7 cursor-pointer items-center justify-center rounded-md border border-input px-1.5 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:cursor-default disabled:opacity-30 disabled:hover:bg-transparent";
const ADD_BUTTON = cn(BTN, "mt-3");

/** A text box for a number: typed freely, kept when it reads */
function ParsedInput({
  value,
  format,
  parse,
  onChange,
  placeholder,
  className = "",
}: {
  value: number;
  format: (v: number) => string;
  parse: (s: string) => number | null;
  onChange: (v: number) => void;
  placeholder?: string;
  className?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const bad = draft !== null && draft.trim() !== "" && parse(draft) === null;
  return (
    <input
      inputMode="decimal"
      value={draft ?? format(value)}
      placeholder={placeholder}
      onFocus={() => setDraft(format(value))}
      onBlur={() => setDraft(null)}
      onChange={(e) => {
        setDraft(e.target.value);
        const v = e.target.value.trim() === "" ? 0 : parse(e.target.value);
        if (v !== null) onChange(v);
      }}
      className={`${INPUT} font-mono ${bad ? "border-destructive" : ""} ${className}`}
    />
  );
}

/** A tone: typed, or picked from the suggestions */
function ToneInput({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  const bad = draft !== null && parseTone(draft) === null;
  return (
    <input
      list="c62-tones"
      value={draft ?? toneName(value)}
      placeholder={`${label}: none`}
      title={`${label} tone: CTCSS in Hz (103.5) or DCS (D023N, D023I)`}
      onFocus={() => setDraft(toneName(value))}
      onBlur={() => setDraft(null)}
      onChange={(e) => {
        setDraft(e.target.value);
        const v = parseTone(e.target.value);
        if (v !== null) onChange(v);
      }}
      className={`${INPUT} font-mono ${bad ? "border-destructive" : ""}`}
    />
  );
}

const integer = (max: number) => (s: string) => {
  const t = s.trim();
  if (!/^\d+$/.test(t)) return null;
  const v = Number(t);
  return v <= max ? v : null;
};
const plain = (v: number) => (v ? String(v) : "");

function NameInput({
  value,
  onChange,
  shows,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  /** Characters the radio shows */
  shows: number;
  placeholder?: string;
}) {
  const long = value.length > shows;
  return (
    <div className="relative">
      <input
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value.replace(/[^\x20-\x7e]/g, ""))}
        className={`${INPUT} ${long ? "pr-12" : ""}`}
        title={long ? `the radio shows the first ${shows} characters` : undefined}
      />
      {long && (
        <span className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 font-mono text-xs text-amber-300">
          {value.length}/{shows}
        </span>
      )}
    </div>
  );
}

function RowButtons({
  index,
  count,
  move,
  remove,
}: {
  index: number;
  count: number;
  move?: (from: number, to: number) => void;
  remove: (i: number) => void;
}) {
  return (
    <div className="flex gap-1">
      {move && (
        <>
          <button type="button" className={SMALL_BUTTON} disabled={index === 0} onClick={() => move(index, index - 1)} aria-label="move up">
            ↑
          </button>
          <button type="button" className={SMALL_BUTTON} disabled={index === count - 1} onClick={() => move(index, index + 1)} aria-label="move down">
            ↓
          </button>
        </>
      )}
      <button type="button" className={SMALL_BUTTON} onClick={() => remove(index)} aria-label="delete">
        ×
      </button>
    </div>
  );
}

/** The filters a talkgroup or range is in */
function FiltersCell({ flags, filters, onChange }: { flags: Flags; filters: ChannelList["filters"]; onChange: (f: Flags) => void }) {
  const left = filters.filter((f) => !flags.filters.includes(f.id));
  const nameOf = (id: string) => filters.find((f) => f.id === id)?.name ?? id;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {flags.every ? (
        <span className="inline-flex items-center gap-1 border border-foreground/60 px-1.5 py-0.5 text-xs">
          every filter
          <button type="button" className="cursor-pointer text-muted-foreground hover:text-foreground" onClick={() => onChange({ ...flags, every: false })} aria-label="remove">
            ×
          </button>
        </span>
      ) : (
        flags.filters.map((id) => (
          <span key={id} className="inline-flex items-center gap-1 border border-input px-1.5 py-0.5 text-xs">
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
          className="w-8 cursor-pointer appearance-none border border-dashed border-input bg-transparent py-0.5 text-center text-xs text-muted-foreground hover:border-ring"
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
      <select
        value={flags.priority}
        onChange={(e) => onChange({ ...flags, priority: Number(e.target.value) })}
        title="priority: its calls take over from lower ones"
        className="cursor-pointer border border-input bg-transparent px-1 py-0.5 text-xs text-muted-foreground"
      >
        {PRIORITIES.map((p) => (
          <option key={p} value={p}>
            {p ? `priority ${p}` : "no priority"}
          </option>
        ))}
      </select>
    </div>
  );
}

/** The tab shown: each part of the list is a tab, one at a time */
const TabContext = createContext<string>("channels");

function Section({ title, children }: { title: string; count: number; open: boolean; children: ReactNode }) {
  if (useContext(TabContext) !== title) return null;
  return (
    <section aria-label={title} className="overflow-x-auto pb-1">
      {children}
    </section>
  );
}

/** The tab bar: each part with its count, the problems last, red when there are some */
function TabBar({
  tabs,
  active,
  onPick,
}: {
  tabs: { id: string; count: number; problem?: boolean; dim?: boolean }[];
  active: string;
  onPick: (id: string) => void;
}) {
  return (
    <div role="tablist" aria-label="parts of the list" className="-mx-1 flex gap-1 overflow-x-auto border-b">
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={t.id === active}
          onClick={() => onPick(t.id)}
          className={cn(
            "-mb-px flex shrink-0 cursor-pointer items-center gap-2 border-b-2 px-3 py-2.5 text-sm whitespace-nowrap transition-colors",
            t.id === active
              ? "border-sky-400 font-medium text-foreground"
              : "border-transparent text-muted-foreground hover:text-foreground",
            t.dim && t.id !== active && "opacity-60",
          )}
        >
          {t.id}
          <span
            className={cn(
              "min-w-5 rounded-full px-1.5 py-px text-center font-mono text-[11px]",
              t.problem && t.count > 0 ? "bg-red-500/20 text-red-300" : "bg-muted text-muted-foreground",
            )}
          >
            {t.count}
          </span>
        </button>
      ))}
    </div>
  );
}

const TH = "px-1 pb-1.5 text-left text-xs font-medium text-muted-foreground lowercase";
const TD = "px-1 py-1 align-top";

function move<T>(items: T[], from: number, to: number): T[] {
  const out = [...items];
  const [it] = out.splice(from, 1);
  out.splice(to, 0, it);
  return out;
}

/** What the tables would build with trouble, in words */
export function listProblems(list: ChannelList): string[] {
  const p: string[] = [];
  list.channels.forEach((c, i) => {
    const what = `channel ${i + 1}${c.name ? ` (${c.name})` : ""}`;
    if (!c.rx) p.push(`${what}: no frequency`);
    if (c.mode === "DMR" && c.key && !/^[0-9A-Fa-f]{1,10}$/.test(c.key)) p.push(`${what}: the key is 1 to 10 hex digits`);
  });
  const ids = new Set<string>();
  list.filters.forEach((f, i) => {
    if (ids.has(f.id)) p.push(`filter ${i + 1}: the id ${f.id} is used twice`);
    ids.add(f.id);
  });
  if (list.filters.length > 30) p.push("at most 30 filters");
  list.ranges.forEach((r, i) => {
    const what = `range ${i + 1}`;
    if ((r.format.match(/%u/g) ?? []).length !== 1 || /%[^u%]/.test(r.format.replace(/%%/g, "")))
      p.push(`${what}: the name needs exactly one %u, e.g. "Unit %u"`);
    if (r.last < r.first) p.push(`${what}: the last SSI comes before the first`);
  });
  const dmr = new Set<number>();
  list.dmrNames.forEach((d, i) => {
    if (!d.id) p.push(`DMR name ${i + 1}: no ID`);
    else if (dmr.has(d.id)) p.push(`DMR ID ${d.id} is named twice`);
    dmr.add(d.id);
  });
  const nxdn = new Set<number>();
  list.nxdnNames.forEach((d, i) => {
    if (!d.id) p.push(`NXDN name ${i + 1}: no ID`);
    else if (d.id > 65535) p.push(`NXDN name ${i + 1}: IDs go up to 65535`);
    else if (nxdn.has(d.id)) p.push(`NXDN ID ${d.id} is named twice`);
    nxdn.add(d.id);
  });
  const p25 = new Set<number>();
  list.p25Talkgroups.forEach((t, i) => {
    if (!t.id) p.push(`P25 talkgroup ${i + 1}: no number`);
    else if (t.id > 65535) p.push(`P25 talkgroup ${i + 1}: talkgroups go up to 65535`);
    else if (p25.has(t.id)) p.push(`P25 talkgroup ${t.id} is listed twice`);
    p25.add(t.id);
  });
  const keyed = new Set<string>();
  list.keys.forEach((k, i) => {
    const what = `key ${i + 1}`;
    if (k.mode === "DMR" ? !(k.key >= 1 && k.key <= 255) : !(k.key >= 1 && k.key <= 32767))
      p.push(`${what}: ${k.mode === "DMR" ? "a Basic Privacy key is 1 to 255" : "a scrambler key is 1 to 32767"}`);
    if (k.mode === "NXDN" && !(k.keyId >= 0 && k.keyId <= 255)) p.push(`${what}: the key ID is 0 to 255`);
    if (k.channel) {
      const prefix = k.channel.endsWith("*");
      const stem = prefix ? k.channel.slice(0, -1) : k.channel;
      if (!list.channels.some((c) => c.mode === k.mode && (prefix ? c.name.startsWith(stem) : c.name === stem)))
        p.push(`${what}: no ${k.mode} channel named ${k.channel}`);
    }
    const id = `${k.mode},${k.mode === "DMR" ? 0 : k.keyId},${k.channel}`;
    if (keyed.has(id)) p.push(`${what}: a second ${k.mode} key${k.mode === "NXDN" ? ` ID ${k.keyId}` : ""} for ${k.channel || "every channel"}`);
    keyed.add(id);
  });
  return p;
}

export default function C62ListEditor({ list, onChange }: { list: ChannelList; onChange: (l: ChannelList) => void }) {
  const set = <K extends keyof ChannelList>(key: K, value: ChannelList[K]) => onChange({ ...list, [key]: value });
  const setChannel = (i: number, c: Partial<Channel>) =>
    set("channels", list.channels.map((x, j) => (j === i ? { ...x, ...c } : x)));
  const tetra = list.channels.some((c) => c.mode === "TETRA") || list.talkgroups.length > 0;
  const [tab, setTab] = useState("channels");

  const renameFilter = (i: number, id: string) => {
    const old = list.filters[i].id;
    const swap = (f: Flags) => ({ ...f, filters: f.filters.map((x) => (x === old ? id : x)) });
    onChange({
      ...list,
      filters: list.filters.map((f, j) => (j === i ? { ...f, id } : f)),
      talkgroups: list.talkgroups.map((t) => ({ ...t, flags: swap(t.flags) })),
      ranges: list.ranges.map((r) => ({ ...r, flags: swap(r.flags) })),
    });
  };
  const removeFilter = (i: number) => {
    const old = list.filters[i].id;
    const drop = (f: Flags) => ({ ...f, filters: f.filters.filter((x) => x !== old) });
    onChange({
      ...list,
      filters: list.filters.filter((_, j) => j !== i),
      talkgroups: list.talkgroups.map((t) => ({ ...t, flags: drop(t.flags) })),
      ranges: list.ranges.map((r) => ({ ...r, flags: drop(r.flags) })),
    });
  };

  const modeCounts: Record<string, number> = {};
  const numberInMode = list.channels.map((c) => (modeCounts[c.mode] = (modeCounts[c.mode] ?? 0) + 1));

  const problems = listProblems(list);
  const tabs = [
    { id: "channels", count: list.channels.length },
    { id: "DMR names", count: list.dmrNames.length },
    { id: "NXDN names", count: list.nxdnNames.length },
    { id: "P25 talkgroups", count: list.p25Talkgroups.length },
    { id: "keys", count: list.keys.length },
    { id: "TETRA filters", count: list.filters.length, dim: !tetra },
    { id: "TETRA talkgroups", count: list.talkgroups.length, dim: !tetra },
    { id: "TETRA ranges", count: list.ranges.length, dim: !tetra },
    { id: "TETRA location areas", count: list.areas.length, dim: !tetra },
    { id: "problems", count: problems.length, problem: true },
  ];

  return (
    <TabContext.Provider value={tab}>
    <div className="space-y-4">
      <TabBar tabs={tabs} active={tab} onPick={setTab} />
      {tab === "problems" &&
        (problems.length ? (
          <ul className="space-y-1.5 text-sm">
            {problems.map((p) => (
              <li key={p} className="flex gap-2 rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-red-200">
                {p}
              </li>
            ))}
          </ul>
        ) : (
          <p className="py-6 text-center text-sm text-muted-foreground">no problems: the list builds as it is.</p>
        ))}
      <datalist id="c62-tones">
        {TONE_NAMES.map((t) => (
          <option key={t} value={t} />
        ))}
      </datalist>
      <Section title="channels" count={list.channels.length} open>
        <table className="w-full min-w-[30rem] border-collapse">
          <thead>
            <tr>
              <th className={`${TH} w-12`} title="its number in its mode, as the radio shows it">
                #
              </th>
              <th className={TH}>name</th>
              <th className={`${TH} w-24`}>mode</th>
              <th className={`${TH} w-32`}>receive MHz</th>
              <th className={`${TH} w-20`} />
            </tr>
          </thead>
          <tbody>
            {list.channels.map((c, i) => (
              <Fragment key={i}>
              <tr className="border-t border-border">
                <td className={`${TD} pt-2 font-mono text-xs text-muted-foreground`}>
                  {c.mode[0]}
                  {numberInMode[i]}
                </td>
                <td className={TD}>
                  <NameInput value={c.name} shows={12} onChange={(name) => setChannel(i, { name })} placeholder="name" />
                </td>
                <td className={TD}>
                  <select
                    value={c.mode}
                    onChange={(e) => {
                      const mode = e.target.value as Mode;
                      setChannel(i, { ...newChannel(mode), name: c.name, rx: c.rx, width: mode === "NXDN" || mode === "P25" || mode === "DSTAR" || mode === "YSF" ? 12500 : 25000 });
                    }}
                    className={SELECT}
                  >
                    {MODES.map((m) => (
                      <option key={m} value={m}>
                        {m === "DSTAR" ? "D-STAR" : m}
                      </option>
                    ))}
                  </select>
                </td>
                <td className={TD}>
                  <ParsedInput value={c.rx} format={formatMhz} parse={parseMhz} onChange={(rx) => setChannel(i, { rx })} placeholder="146.5200" />
                </td>
                <td className={TD}>
                  <RowButtons
                    index={i}
                    count={list.channels.length}
                    move={(a, b) => set("channels", move(list.channels, a, b))}
                    remove={(j) => set("channels", list.channels.filter((_, k) => k !== j))}
                  />
                </td>
              </tr>
              {(c.mode === "FM" || c.mode === "DMR" || c.mode === "NXDN" || c.mode === "P25" || c.mode === "DSTAR" || c.mode === "YSF") && (
                <tr>
                  <td />
                  <td colSpan={4} className="px-1 pb-2">
                    {c.mode === "FM" && (
                      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                        <ParsedInput
                          value={c.tx}
                          format={formatMhz}
                          parse={parseMhz}
                          onChange={(tx) => setChannel(i, { tx })}
                          placeholder="tx: rx only"
                        />
                        <select
                          value={c.width}
                          onChange={(e) => setChannel(i, { width: Number(e.target.value) as 12500 | 25000 })}
                          className={SELECT}
                        >
                          <option value={25000}>25 kHz</option>
                          <option value={12500}>12.5 kHz</option>
                        </select>
                        <ToneInput label="rx" value={c.rxTone} onChange={(rxTone) => setChannel(i, { rxTone })} />
                        <ToneInput label="tx" value={c.txTone} onChange={(txTone) => setChannel(i, { txTone })} />
                      </div>
                    )}
                    {(c.mode === "DMR" || c.mode === "NXDN" || c.mode === "P25" || c.mode === "DSTAR" || c.mode === "YSF") && (
                      <div className="flex items-center gap-3">
                        <label className="inline-flex shrink-0 items-center gap-1.5 text-sm text-muted-foreground" title={`builds with ${c.mode === "DSTAR" ? "D-STAR" : c.mode} transmit only`}>
                          <input type="checkbox" className="cursor-pointer accent-foreground" checked={c.dmrTx} onChange={(e) => setChannel(i, { dmrTx: e.target.checked, cps: false })} />
                          transmit (simplex)
                        </label>
                        {c.mode === "P25" && c.dmrTx && (
                          <>
                            <input
                              value={c.p25Tg || ""}
                              onChange={(e) => setChannel(i, { p25Tg: Math.min(65535, Number(e.target.value.replace(/\D/g, "")) || 0) })}
                              placeholder="talkgroup"
                              title="this channel's talkgroup; empty: Settings › P25"
                              className={`${INPUT} max-w-28 font-mono`}
                            />
                            <input
                              value={c.p25Id || ""}
                              onChange={(e) => setChannel(i, { p25Id: Math.min(16777215, Number(e.target.value.replace(/\D/g, "")) || 0) })}
                              placeholder="radio ID"
                              title="this channel's radio ID; empty: Settings › P25"
                              className={`${INPUT} max-w-28 font-mono`}
                            />
                          </>
                        )}
                        {c.mode === "DMR" && (
                          <input
                            value={c.key}
                            onChange={(e) => setChannel(i, { key: e.target.value.replace(/[^0-9a-fA-F]/g, "").slice(0, 10) })}
                            placeholder="privacy key (hex), or none"
                            className={`${INPUT} max-w-56 font-mono`}
                          />
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              )}
              </Fragment>
            ))}
          </tbody>
        </table>
        <button
          type="button"
          className={ADD_BUTTON}
          onClick={() => set("channels", [...list.channels, newChannel(list.channels.at(-1)?.mode ?? "FM")])}
        >
          add a channel
        </button>
      </Section>

      <Section title="DMR names" count={list.dmrNames.length} open={list.dmrNames.length > 0}>
        <p className="mb-3 max-w-3xl text-sm text-muted-foreground">shown in place of talkgroup and radio numbers.</p>
        <table className="w-full min-w-[28rem] max-w-2xl border-collapse">
          <thead>
            <tr>
              <th className={`${TH} w-36`}>ID</th>
              <th className={TH}>name</th>
              <th className={`${TH} w-12`} />
            </tr>
          </thead>
          <tbody>
            {list.dmrNames.map((d, i) => (
              <tr key={i} className="border-t border-border">
                <td className={TD}>
                  <ParsedInput
                    value={d.id}
                    format={plain}
                    parse={integer(16777215)}
                    onChange={(id) => set("dmrNames", list.dmrNames.map((x, j) => (j === i ? { ...x, id } : x)))}
                    placeholder="3020"
                  />
                </td>
                <td className={TD}>
                  <NameInput value={d.name} shows={16} onChange={(name) => set("dmrNames", list.dmrNames.map((x, j) => (j === i ? { ...x, name } : x)))} />
                </td>
                <td className={TD}>
                  <RowButtons index={i} count={list.dmrNames.length} remove={(j) => set("dmrNames", list.dmrNames.filter((_, k) => k !== j))} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <button type="button" className={ADD_BUTTON} onClick={() => set("dmrNames", [...list.dmrNames, { id: 0, name: "" }])}>
          add a DMR name
        </button>
      </Section>

      <Section title="NXDN names" count={list.nxdnNames.length} open={list.nxdnNames.length > 0}>
        <p className="mb-3 max-w-3xl text-sm text-muted-foreground">NXDN talkgroups and units, shown in place of their numbers in N mode.</p>
        <table className="w-full min-w-[28rem] max-w-2xl border-collapse">
          <thead>
            <tr>
              <th className={`${TH} w-36`}>ID</th>
              <th className={TH}>name</th>
              <th className={`${TH} w-12`} />
            </tr>
          </thead>
          <tbody>
            {list.nxdnNames.map((d, i) => (
              <tr key={i} className="border-t border-border">
                <td className={TD}>
                  <ParsedInput
                    value={d.id}
                    format={plain}
                    parse={integer(65535)}
                    onChange={(id) => set("nxdnNames", list.nxdnNames.map((x, j) => (j === i ? { ...x, id } : x)))}
                    placeholder="299"
                  />
                </td>
                <td className={TD}>
                  <NameInput value={d.name} shows={16} onChange={(name) => set("nxdnNames", list.nxdnNames.map((x, j) => (j === i ? { ...x, name } : x)))} />
                </td>
                <td className={TD}>
                  <RowButtons index={i} count={list.nxdnNames.length} remove={(j) => set("nxdnNames", list.nxdnNames.filter((_, k) => k !== j))} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <button type="button" className={ADD_BUTTON} onClick={() => set("nxdnNames", [...list.nxdnNames, { id: 0, name: "" }])}>
          add an NXDN name
        </button>
      </Section>

      <Section title="P25 talkgroups" count={list.p25Talkgroups.length} open={list.p25Talkgroups.length > 0}>
        <p className="mb-3 max-w-3xl text-sm text-muted-foreground">
          names shown in place of the numbers in p mode. on a trunked system: a priority call takes over from a lower one, encrypted ones are
          known before their grants say so, skipped ones aren&apos;t followed. with settings &gt; p25 &gt; talkgroups set to listed, only these are
          followed.
        </p>
        <table className="w-full min-w-[36rem] max-w-3xl border-collapse">
          <thead>
            <tr>
              <th className={`${TH} w-28`}>talkgroup</th>
              <th className={TH}>name</th>
              <th className={`${TH} w-56`}>follow</th>
              <th className={`${TH} w-12`} />
            </tr>
          </thead>
          <tbody>
            {list.p25Talkgroups.map((t, i) => {
              const setTg = (v: Partial<(typeof list.p25Talkgroups)[number]>) =>
                set("p25Talkgroups", list.p25Talkgroups.map((x, j) => (j === i ? { ...x, ...v } : x)));
              return (
                <tr key={i} className="border-t border-border">
                  <td className={TD}>
                    <ParsedInput value={t.id} format={plain} parse={integer(65535)} onChange={(id) => setTg({ id })} placeholder="105" />
                  </td>
                  <td className={TD}>
                    <NameInput value={t.name} shows={16} onChange={(name) => setTg({ name })} />
                  </td>
                  <td className={TD}>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1.5">
                      <select
                        value={t.priority}
                        onChange={(e) => setTg({ priority: Number(e.target.value) })}
                        title="priority: its calls take over from lower ones"
                        className="cursor-pointer border border-input bg-transparent px-1 py-0.5 text-xs text-muted-foreground"
                      >
                        {PRIORITIES.map((p) => (
                          <option key={p} value={p}>
                            {p ? `priority ${p}` : "no priority"}
                          </option>
                        ))}
                      </select>
                      <label className="inline-flex items-center gap-1 text-xs text-muted-foreground" title="encrypted: named, not played">
                        <input type="checkbox" className="cursor-pointer accent-foreground" checked={t.enc} onChange={(e) => setTg({ enc: e.target.checked })} />
                        encrypted
                      </label>
                      <label className="inline-flex items-center gap-1 text-xs text-muted-foreground" title="not followed on a trunked system">
                        <input type="checkbox" className="cursor-pointer accent-foreground" checked={t.skip} onChange={(e) => setTg({ skip: e.target.checked })} />
                        skip
                      </label>
                    </div>
                  </td>
                  <td className={TD}>
                    <RowButtons index={i} count={list.p25Talkgroups.length} remove={(j) => set("p25Talkgroups", list.p25Talkgroups.filter((_, k) => k !== j))} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <button
          type="button"
          className={ADD_BUTTON}
          onClick={() => set("p25Talkgroups", [...list.p25Talkgroups, { id: 0, name: "", priority: 0, skip: false, enc: false }])}
        >
          add a P25 talkgroup
        </button>
      </Section>

      <Section title="keys" count={list.keys.length} open={list.keys.length > 0}>
        <p className="mb-3 max-w-3xl text-sm text-muted-foreground">
          keys for scrambled calls: DMR basic privacy (a key index, 1 to 255) and the NXDN scrambler (1 to 32767, for the
          key ID the calls send). leave the channel empty for every channel and the vfo, name one, or end a name with * for
          every channel starting so, like a whole trunked system (GO*). a channel named exactly wins over a *. these hide
          speech from casual listeners; use keys you&apos;re entitled to.
        </p>
        <datalist id="c62-key-channels">
          {[...new Set(list.channels.filter((c) => c.mode === "DMR" || c.mode === "NXDN").map((c) => c.name))].map((n) => (
            <option key={n} value={n} />
          ))}
        </datalist>
        <table className="w-full min-w-[36rem] max-w-3xl border-collapse">
          <thead>
            <tr>
              <th className={`${TH} w-40`}>mode</th>
              <th className={`${TH} w-24`}>key ID</th>
              <th className={`${TH} w-28`}>key</th>
              <th className={TH}>channel</th>
              <th className={`${TH} w-12`} />
            </tr>
          </thead>
          <tbody>
            {list.keys.map((k, i) => {
              const setKey = (v: Partial<PrivacyKey>) => set("keys", list.keys.map((x, j) => (j === i ? { ...x, ...v } : x)));
              return (
                <tr key={i} className="border-t border-border">
                  <td className={TD}>
                    <select
                      value={k.mode}
                      onChange={(e) => setKey({ mode: e.target.value as PrivacyKey["mode"], keyId: e.target.value === "DMR" ? 0 : k.keyId })}
                      className={SELECT}
                    >
                      <option value="DMR">DMR basic privacy</option>
                      <option value="NXDN">NXDN scrambler</option>
                    </select>
                  </td>
                  <td className={TD}>
                    {k.mode === "DMR" ? (
                      <span className="inline-block pt-1.5 text-xs text-muted-foreground" title="basic privacy sends no key ID">
                        none
                      </span>
                    ) : (
                      <ParsedInput value={k.keyId} format={String} parse={integer(255)} onChange={(keyId) => setKey({ keyId })} placeholder="1" />
                    )}
                  </td>
                  <td className={TD}>
                    <ParsedInput
                      value={k.key}
                      format={plain}
                      parse={integer(k.mode === "DMR" ? 255 : 32767)}
                      onChange={(key) => setKey({ key })}
                      placeholder={k.mode === "DMR" ? "7" : "1234"}
                    />
                  </td>
                  <td className={TD}>
                    <input
                      value={k.channel}
                      list="c62-key-channels"
                      onChange={(e) => setKey({ channel: e.target.value })}
                      placeholder="every channel"
                      className={INPUT}
                    />
                  </td>
                  <td className={TD}>
                    <RowButtons index={i} count={list.keys.length} remove={(j) => set("keys", list.keys.filter((_, x) => x !== j))} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <button type="button" className={ADD_BUTTON} onClick={() => set("keys", [...list.keys, { mode: "NXDN", keyId: 1, key: 0, channel: "" }])}>
          add a key
        </button>
      </Section>

      <Section title="TETRA filters" count={list.filters.length} open={tetra && list.filters.length > 0}>
        <p className="mb-3 max-w-3xl text-sm text-muted-foreground">
          what # and * step through on the radio, after &quot;All&quot;. up to 30.
        </p>
        <table className="w-full min-w-[28rem] max-w-2xl border-collapse">
          <thead>
            <tr>
              <th className={`${TH} w-40`}>id (in the .h)</th>
              <th className={TH}>name</th>
              <th className={`${TH} w-24`} />
            </tr>
          </thead>
          <tbody>
            {list.filters.map((f, i) => (
              <tr key={i} className="border-t border-border">
                <td className={TD}>
                  <input value={f.id} onChange={(e) => renameFilter(i, filterId(e.target.value))} className={`${INPUT} font-mono`} />
                </td>
                <td className={TD}>
                  <NameInput
                    value={f.name}
                    shows={16}
                    onChange={(name) => set("filters", list.filters.map((x, j) => (j === i ? { ...x, name } : x)))}
                  />
                </td>
                <td className={TD}>
                  <RowButtons index={i} count={list.filters.length} move={(a, b) => set("filters", move(list.filters, a, b))} remove={removeFilter} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <button
          type="button"
          className={ADD_BUTTON}
          disabled={list.filters.length >= 30}
          onClick={() => {
            let n = list.filters.length + 1;
            while (list.filters.some((f) => f.id === `FILTER${n}`)) n++;
            set("filters", [...list.filters, { id: `FILTER${n}`, name: "" }]);
          }}
        >
          add a filter
        </button>
      </Section>

      <Section title="TETRA talkgroups" count={list.talkgroups.length} open={tetra}>
        <p className="mb-3 max-w-3xl text-sm text-muted-foreground">
          names by SSI. alarm calls beep and turn the screen red; higher priority calls take over.
        </p>
        <table className="w-full min-w-[34rem] border-collapse">
          <thead>
            <tr>
              <th className={`${TH} w-24`}>SSI</th>
              <th className={`${TH} w-40`}>name</th>
              <th className={TH}>filters</th>
              <th className={`${TH} w-32`}>calls</th>
              <th className={`${TH} w-12`} />
            </tr>
          </thead>
          <tbody>
            {list.talkgroups.map((t, i) => (
              <tr key={i} className="border-t border-border">
                <td className={TD}>
                  <ParsedInput
                    value={t.ssi}
                    format={plain}
                    parse={integer(0xffffff)}
                    onChange={(ssi) => set("talkgroups", list.talkgroups.map((x, j) => (j === i ? { ...x, ssi } : x)))}
                  />
                </td>
                <td className={TD}>
                  <NameInput
                    value={t.name}
                    shows={16}
                    onChange={(name) => set("talkgroups", list.talkgroups.map((x, j) => (j === i ? { ...x, name } : x)))}
                  />
                </td>
                <td className={TD}>
                  <FiltersCell
                    flags={t.flags}
                    filters={list.filters}
                    onChange={(flags) => set("talkgroups", list.talkgroups.map((x, j) => (j === i ? { ...x, flags } : x)))}
                  />
                </td>
                <td className={TD}>
                  <OptionsCell
                    flags={t.flags}
                    onChange={(flags) => set("talkgroups", list.talkgroups.map((x, j) => (j === i ? { ...x, flags } : x)))}
                  />
                </td>
                <td className={TD}>
                  <RowButtons index={i} count={list.talkgroups.length} remove={(j) => set("talkgroups", list.talkgroups.filter((_, k) => k !== j))} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <button type="button" className={ADD_BUTTON} onClick={() => set("talkgroups", [...list.talkgroups, { ssi: 0, name: "", flags: noFlags() }])}>
          add a talkgroup
        </button>
      </Section>

      <Section title="TETRA ranges" count={list.ranges.length} open={list.ranges.length > 0}>
        <p className="mb-3 max-w-3xl text-sm text-muted-foreground">
          name a block of SSIs: %u is the SSI minus the base, so base 500000 shows 500123 as &quot;Unit 123&quot;.
        </p>
        <table className="w-full min-w-[34rem] border-collapse">
          <thead>
            <tr>
              <th className={`${TH} w-28`}>first, last SSI</th>
              <th className={`${TH} w-40`}>name, base</th>
              <th className={TH}>filters</th>
              <th className={`${TH} w-32`}>calls</th>
              <th className={`${TH} w-12`} />
            </tr>
          </thead>
          <tbody>
            {list.ranges.map((r, i) => {
              const upd = (v: Partial<typeof r>) => set("ranges", list.ranges.map((x, j) => (j === i ? { ...x, ...v } : x)));
              return (
                <tr key={i} className="border-t border-border">
                  <td className={`${TD} space-y-1`}>
                    <ParsedInput value={r.first} format={plain} parse={integer(0xffffff)} onChange={(first) => upd({ first })} placeholder="first" />
                    <ParsedInput value={r.last} format={plain} parse={integer(0xffffff)} onChange={(last) => upd({ last })} placeholder="last" />
                  </td>
                  <td className={`${TD} space-y-1`}>
                    <input
                      value={r.format}
                      onChange={(e) => upd({ format: e.target.value.replace(/[^\x20-\x7e]/g, "") })}
                      placeholder="Unit %u"
                      className={`${INPUT} font-mono`}
                    />
                    <ParsedInput value={r.base} format={(v) => String(v)} parse={integer(0xffffffff)} onChange={(base) => upd({ base })} />
                  </td>
                  <td className={TD}>
                    <FiltersCell flags={r.flags} filters={list.filters} onChange={(flags) => upd({ flags })} />
                  </td>
                  <td className={TD}>
                    <OptionsCell flags={r.flags} onChange={(flags) => upd({ flags })} />
                  </td>
                  <td className={TD}>
                    <RowButtons index={i} count={list.ranges.length} remove={(j) => set("ranges", list.ranges.filter((_, k) => k !== j))} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <button
          type="button"
          className={ADD_BUTTON}
          onClick={() => set("ranges", [...list.ranges, { first: 0, last: 0, format: "Unit %u", base: 0, flags: noFlags() }])}
        >
          add a range
        </button>
      </Section>

      <Section title="TETRA location areas" count={list.areas.length} open={list.areas.length > 0}>
        <p className="mb-3 max-w-3xl text-sm text-muted-foreground">shown as where the radio is.</p>
        <table className="w-full min-w-[28rem] max-w-2xl border-collapse">
          <thead>
            <tr>
              <th className={`${TH} w-28`}>LA</th>
              <th className={TH}>name</th>
              <th className={`${TH} w-12`} />
            </tr>
          </thead>
          <tbody>
            {list.areas.map((a, i) => (
              <tr key={i} className="border-t border-border">
                <td className={TD}>
                  <ParsedInput
                    value={a.la}
                    format={(v) => String(v)}
                    parse={integer(0xffff)}
                    onChange={(la) => set("areas", list.areas.map((x, j) => (j === i ? { ...x, la } : x)))}
                  />
                </td>
                <td className={TD}>
                  <NameInput value={a.name} shows={16} onChange={(name) => set("areas", list.areas.map((x, j) => (j === i ? { ...x, name } : x)))} />
                </td>
                <td className={TD}>
                  <RowButtons index={i} count={list.areas.length} remove={(j) => set("areas", list.areas.filter((_, k) => k !== j))} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <button type="button" className={ADD_BUTTON} onClick={() => set("areas", [...list.areas, { la: 0, name: "" }])}>
          add a location area
        </button>
      </Section>
    </div>
    </TabContext.Provider>
  );
}
