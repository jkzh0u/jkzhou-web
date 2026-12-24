"use client";

import { useMemo, useRef, useState, type ReactNode } from "react";
import { Copy, GripVertical, KeyRound, Plus, Search, Trash2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { BTN } from "./C62Ui";
import { dpmrIdWord, dpmrParseId } from "@/lib/c62/dpmrId";
import { MODES, formatMhz, newChannel, parseMhz, parseTone, toneName, type Channel, type ChannelList, type Mode, type PrivacyKey } from "@/lib/c62/chlistModel";

/* The channels tab: a compact list, one line a channel, and a panel that
   edits the one picked. */

const INPUT =
  "h-8 w-full min-w-0 rounded-md border border-input bg-transparent px-2 text-sm text-foreground shadow-xs outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30";
const SELECT = `${INPUT} cursor-pointer pr-1`;
const CHIP = "inline-flex h-7 cursor-pointer items-center rounded-full border px-2.5 text-xs transition-colors";

const MODE_COLOUR: Record<Mode, string> = {
  FM: "bg-sky-500/15 text-sky-300 border-sky-500/30",
  DMR: "bg-violet-500/15 text-violet-300 border-violet-500/30",
  M17: "bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-500/30",
  TETRA: "bg-rose-500/15 text-rose-300 border-rose-500/30",
  NXDN: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  P25: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  DSTAR: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30",
  YSF: "bg-lime-500/15 text-lime-300 border-lime-500/30",
  DPMR: "bg-orange-500/15 text-orange-300 border-orange-500/30",
};
const modeName = (m: Mode) => (m === "DSTAR" ? "D-STAR" : m === "DPMR" ? "dPMR" : m);
const NARROW: Mode[] = ["NXDN", "P25", "DSTAR", "YSF", "DPMR"];
const DIGITAL_TX: Mode[] = ["DMR", "NXDN", "P25", "DSTAR", "YSF"];

function ModeBadge({ mode }: { mode: Mode }) {
  return (
    <span className={cn("inline-flex w-14 shrink-0 justify-center rounded border px-1 py-px font-mono text-[11px]", MODE_COLOUR[mode])}>
      {modeName(mode)}
    </span>
  );
}

/** A number typed freely, kept when it reads */
function NumberField({
  value,
  format,
  parse,
  onChange,
  placeholder,
  bad: badOutside,
}: {
  value: number;
  format: (v: number) => string;
  parse: (s: string) => number | null;
  onChange: (v: number) => void;
  placeholder?: string;
  bad?: boolean;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const bad = badOutside || (draft !== null && draft.trim() !== "" && parse(draft) === null);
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
      className={cn(INPUT, "font-mono", bad && "border-destructive")}
    />
  );
}

function ToneField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const bad = draft !== null && parseTone(draft) === null;
  return (
    <input
      list="c62-tones"
      value={draft ?? toneName(value)}
      placeholder="none"
      onFocus={() => setDraft(toneName(value))}
      onBlur={() => setDraft(null)}
      onChange={(e) => {
        setDraft(e.target.value);
        const v = parseTone(e.target.value);
        if (v !== null) onChange(v);
      }}
      className={cn(INPUT, "font-mono", bad && "border-destructive")}
    />
  );
}

const int = (max: number) => (s: string) => {
  const t = s.trim();
  if (!/^\d+$/.test(t)) return null;
  const v = Number(t);
  return v <= max ? v : null;
};
const plain = (v: number) => (v ? String(v) : "");

function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs text-muted-foreground">{label}</span>
      {children}
      {error ? <span className="block text-xs text-red-300">{error}</span> : hint ? <span className="block text-xs text-muted-foreground/70">{hint}</span> : null}
    </label>
  );
}

function Check({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-2 text-sm">
      <input type="checkbox" className="cursor-pointer accent-foreground" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {children}
    </label>
  );
}

/** The keys that serve a channel: its own (by name), its group's (name*), every channel's */
export function keysFor(c: Channel, keys: PrivacyKey[]) {
  if (c.mode !== "DMR" && c.mode !== "NXDN" && c.mode !== "DPMR") return [];
  return keys
    .map((k, i) => ({ k, i }))
    .filter(({ k }) => k.mode === c.mode && (k.channel === "" || k.channel === c.name || (k.channel.endsWith("*") && c.name.startsWith(k.channel.slice(0, -1)))));
}

/** A channel's problems, by field */
export function channelErrors(c: Channel): Partial<Record<"rx" | "key" | "tx", string>> {
  const e: Partial<Record<"rx" | "key" | "tx", string>> = {};
  if (!c.rx) e.rx = "needs a frequency";
  if (c.mode === "DMR" && c.key && !/^[0-9A-Fa-f]{1,10}$/.test(c.key)) e.key = "1 to 10 hex digits";
  return e;
}

/** What a channel does, in a few words, for its line in the list */
/** A zone name as the list takes it: printable ASCII, 15 characters */
function zoneName(text: string): string {
  return text.replace(/[^\x20-\x7e]/g, "").replace(/"/g, "").slice(0, 15);
}

function summary(c: Channel, keyed: boolean): string {
  const bits: string[] = [];
  if (c.mode === "FM") {
    if (!c.tx) bits.push("rx only");
    else if (c.tx !== c.rx) {
      const d = (c.tx - c.rx) / 1e6;
      bits.push(`tx ${Math.abs(d) < 10 ? `${d > 0 ? "+" : "−"}${+Math.abs(d).toFixed(4)} MHz` : formatMhz(c.tx)}`);
    }
    if (c.am) bits.push("am");
    else if (c.width === 12500) bits.push("narrow");
    if (c.rxTone || c.txTone) bits.push(c.rxTone === c.txTone ? toneName(c.rxTone) : `${toneName(c.rxTone) || "–"}/${toneName(c.txTone) || "–"}`);
  } else if (DIGITAL_TX.includes(c.mode)) {
    bits.push(c.dmrTx ? "tx" : "rx only");
    if (c.mode === "NXDN" && c.nxdn96) bits.push("NXDN96");
    if (c.mode === "NXDN" && c.trunk) bits.push(c.trunk === "CC" ? "control" : "traffic");
    if (c.mode === "P25") {
      if (c.p25Nac !== undefined) bits.push(`NAC ${c.p25Nac.toString(16).toUpperCase()}`);
      if (c.dmrTx && c.p25TxHz) bits.push(`tx ${formatMhz(c.p25TxHz)}`);
      if (c.dmrTx && c.p25Tg) bits.push(`TG ${c.p25Tg}`);
    }
    if (c.mode === "YSF" && c.dmrTx && c.p25TxHz) bits.push(`tx ${formatMhz(c.p25TxHz)}`);
    if (c.mode === "DMR" && c.dmrCc !== undefined) bits.push(`CC${c.dmrCc}`);
    if (c.mode === "DMR" && c.dmrRs !== undefined) bits.push(`RS${c.dmrRs === 3 ? "both" : c.dmrRs}`);
    if (c.mode === "DMR" && c.dmrTs !== undefined) bits.push(`TS${c.dmrTs}`);
    if (c.mode === "DMR" && c.key) bits.push("EP");
  } else if (c.mode === "DPMR") {
    bits.push(c.dmrTx ? "tx" : "rx only");
    if (c.dpmrCc !== undefined) bits.push(`CC${c.dpmrCc}`);
    if (c.dmrTx && c.p25TxHz) bits.push(`tx ${formatMhz(c.p25TxHz)}`);
    if (c.dmrTx && c.dpmrTo) bits.push(`to ${dpmrIdWord(c.dpmrTo)}`);
  }
  if (keyed) bits.push("key");
  if (c.zone) bits.push(`zone ${c.zone}`);
  return bits.join(" · ");
}

export default function C62Channels({ list, onChange }: { list: ChannelList; onChange: (l: ChannelList) => void }) {
  const [picked, setPicked] = useState<number | null>(list.channels.length ? 0 : null);
  const [query, setQuery] = useState("");
  const [only, setOnly] = useState<Mode | null>(null);
  const [inZone, setInZone] = useState<string | null>(null);
  const [ticked, setTicked] = useState<Set<number>>(new Set());
  // The last channel ticked: shift-click ticks (or unticks) the run from it
  const anchor = useRef<number | null>(null);
  const [drag, setDrag] = useState<{ from: number; over: number } | null>(null);
  const [addMode, setAddMode] = useState<Mode>(list.channels.at(-1)?.mode ?? "FM");

  const channels = list.channels;
  const setChannels = (cs: Channel[], extra?: Partial<ChannelList>) => onChange({ ...list, ...extra, channels: cs });
  const setChannel = (i: number, v: Partial<Channel>) => setChannels(channels.map((x, j) => (j === i ? { ...x, ...v } : x)));

  /* The number each channel has in its mode, as the radio shows it */
  const numbers = useMemo(() => {
    const n: Record<string, number> = {};
    return channels.map((c) => (n[c.mode] = (n[c.mode] ?? 0) + 1));
  }, [channels]);
  const used = MODES.filter((m) => channels.some((c) => c.mode === m));
  const zones = [...new Set(channels.map((c) => c.zone ?? "").filter(Boolean))];

  const q = query.trim().toLowerCase();
  const shown = channels
    .map((c, i) => i)
    .filter((i) => (!only || channels[i].mode === only) && (inZone === null || (channels[i].zone ?? "") === inZone) && (!q || channels[i].name.toLowerCase().includes(q) || formatMhz(channels[i].rx).includes(q)));

  /** Tick (or untick) every channel shown from the anchor to i */
  const tickRange = (i: number, on: boolean) => {
    const a = anchor.current === null ? -1 : shown.indexOf(anchor.current);
    const b = shown.indexOf(i);
    const t = new Set(ticked);
    if (a < 0 || b < 0) {
      if (on) t.add(i);
      else t.delete(i);
    } else {
      for (let k = Math.min(a, b); k <= Math.max(a, b); k++) {
        if (on) t.add(shown[k]);
        else t.delete(shown[k]);
      }
    }
    anchor.current = i;
    setTicked(t);
  };

  const add = (c: Channel) => {
    setChannels([...channels, c]);
    setPicked(channels.length);
    setOnly(null);
    setQuery("");
  };
  const removeMany = (idx: number[]) => {
    const drop = new Set(idx);
    setChannels(channels.filter((_, i) => !drop.has(i)));
    setTicked(new Set());
    setPicked(null);
  };
  const reorder = (from: number, to: number) => {
    if (from === to) return;
    const out = [...channels];
    const [c] = out.splice(from, 1);
    out.splice(to, 0, c);
    setChannels(out);
    if (picked !== null) {
      setPicked(picked === from ? to : picked > from && picked <= to ? picked - 1 : picked < from && picked >= to ? picked + 1 : picked);
    }
    setTicked(new Set());
  };
  const changeMode = (i: number, mode: Mode) => {
    const c = channels[i];
    setChannel(i, { ...newChannel(mode), name: c.name, rx: c.rx, zone: c.zone, width: NARROW.includes(mode) ? 12500 : 25000 });
  };

  const c = picked !== null ? channels[picked] : undefined;

  return (
    <div className="space-y-3">
      <datalist id="c62-zones">
        {zones.map((z) => (
          <option key={z} value={z} />
        ))}
      </datalist>
      {/* toolbar */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-56">
          <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="search name or MHz" className={cn(INPUT, "pl-7")} />
        </div>
        {used.length > 1 && (
          <div className="flex flex-wrap items-center gap-1 text-sm">
            <span className="mr-1 text-muted-foreground">modes</span>
            <button type="button" onClick={() => setOnly(null)} className={cn(CHIP, !only ? "border-foreground/60 text-foreground" : "border-input text-muted-foreground")}>
              all
            </button>
            {used.map((m) => (
              <button key={m} type="button" onClick={() => setOnly(only === m ? null : m)} className={cn(CHIP, only === m ? MODE_COLOUR[m] : "border-input text-muted-foreground")}>
                {modeName(m)}
              </button>
            ))}
          </div>
        )}
        <div className="ml-auto flex items-center gap-1.5">
          <select value={addMode} onChange={(e) => setAddMode(e.target.value as Mode)} className={cn(SELECT, "w-24")} aria-label="mode of the new channel">
            {MODES.map((m) => (
              <option key={m} value={m}>
                {modeName(m)}
              </option>
            ))}
          </select>
          <button
            type="button"
            className={BTN}
            onClick={() => add({ ...newChannel(addMode), zone: inZone || undefined, width: NARROW.includes(addMode) ? 12500 : 25000 })}
          >
            <Plus className="size-3.5" />
            channel
          </button>
        </div>
      </div>

      {zones.length > 0 && (
        <div className="flex flex-wrap items-center gap-1 text-sm">
          <span className="mr-1 text-muted-foreground">zones</span>
          <button type="button" onClick={() => setInZone(null)} className={cn(CHIP, inZone === null ? "border-foreground/60 text-foreground" : "border-input text-muted-foreground")}>
            all
          </button>
          {zones.map((z) => (
            <button key={z} type="button" onClick={() => setInZone(inZone === z ? null : z)} className={cn(CHIP, inZone === z ? "border-foreground/60 text-foreground" : "border-input text-muted-foreground")}>
              {z}
            </button>
          ))}
          <button type="button" onClick={() => setInZone(inZone === "" ? null : "")} className={cn(CHIP, inZone === "" ? "border-foreground/60 text-foreground" : "border-input text-muted-foreground")}>
            no zone
          </button>
        </div>
      )}

      {ticked.size > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-md border border-sky-500/30 bg-sky-500/10 px-3 py-1.5 text-sm">
          <span>{ticked.size} picked</span>
          <select
            value=""
            onChange={(e) => {
              const m = e.target.value as Mode;
              if (!m) return;
              setChannels(channels.map((x, i) => (ticked.has(i) ? { ...newChannel(m), name: x.name, rx: x.rx, zone: x.zone, width: NARROW.includes(m) ? 12500 : 25000 } : x)));
            }}
            className={cn(SELECT, "w-36")}
          >
            <option value="">change mode to...</option>
            {MODES.map((m) => (
              <option key={m} value={m}>
                {modeName(m)}
              </option>
            ))}
          </select>
          <input
            list="c62-zones"
            placeholder="put in zone..."
            className={cn(INPUT, "w-36")}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              const z = zoneName(e.currentTarget.value);
              setChannels(channels.map((x, i) => (ticked.has(i) ? { ...x, zone: z || undefined } : x)));
              e.currentTarget.value = "";
            }}
            title="a zone name, then enter; empty and enter: no zone"
          />
          <button type="button" className={BTN} onClick={() => removeMany([...ticked])}>
            <Trash2 className="size-3.5" />
            delete
          </button>
          <button type="button" className="ml-auto cursor-pointer text-muted-foreground hover:text-foreground" onClick={() => setTicked(new Set())}>
            clear
          </button>
        </div>
      )}

      <div className={cn("grid gap-4", channels.length > 0 && "lg:grid-cols-[minmax(0,1fr)_22rem]")}>
        {/* the list */}
        <div className="overflow-hidden rounded-md border">
          {shown.length === 0 && (
            <p className="px-4 py-6 text-center text-sm text-muted-foreground">
              {channels.length ? "no channel matches." : "no channels yet: pick a mode and add one."}
            </p>
          )}
          <ul>
            {shown.map((i) => {
              const ch = channels[i];
              const errs = channelErrors(ch);
              const keyed = keysFor(ch, list.keys).length > 0;
              const canDrag = !q && !only;
              return (
                <li
                  key={i}
                  draggable={canDrag}
                  onDragStart={(e) => {
                    setDrag({ from: i, over: i });
                    e.dataTransfer.effectAllowed = "move";
                  }}
                  onDragOver={(e) => {
                    if (!drag) return;
                    e.preventDefault();
                    if (drag.over !== i) setDrag({ ...drag, over: i });
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (drag) reorder(drag.from, drag.over);
                    setDrag(null);
                  }}
                  onDragEnd={() => setDrag(null)}
                  onClick={(e) => {
                    if (e.shiftKey && anchor.current !== null) {
                      tickRange(i, !ticked.has(i));
                      return;
                    }
                    setPicked(i);
                    if (window.innerWidth < 1024)
                      requestAnimationFrame(() => document.getElementById("c62-channel-panel")?.scrollIntoView({ behavior: "smooth", block: "start" }));
                  }}
                  className={cn(
                    "flex cursor-pointer items-center gap-2 border-b px-2 py-1.5 text-sm last:border-b-0 transition-colors",
                    picked === i ? "bg-muted" : "hover:bg-muted/50",
                    drag && drag.over === i && drag.from !== i && (drag.from < i ? "border-b-2 border-b-sky-400" : "border-t-2 border-t-sky-400"),
                  )}
                >
                  {canDrag && <GripVertical className="size-3.5 shrink-0 cursor-grab text-muted-foreground/50" />}
                  <input
                    type="checkbox"
                    className="cursor-pointer accent-foreground"
                    checked={ticked.has(i)}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (e.shiftKey && anchor.current !== null) {
                        tickRange(i, !ticked.has(i));
                        return;
                      }
                      const t = new Set(ticked);
                      if (t.has(i)) t.delete(i);
                      else t.add(i);
                      anchor.current = i;
                      setTicked(t);
                    }}
                    onChange={() => {}}
                    aria-label={`pick ${ch.name || "channel"}`}
                  />
                  <span className="w-8 shrink-0 font-mono text-xs text-muted-foreground">
                    {ch.mode[0]}
                    {numbers[i]}
                  </span>
                  <ModeBadge mode={ch.mode} />
                  <span className={cn("min-w-0 flex-1 truncate", !ch.name && "text-muted-foreground italic")}>{ch.name || "no name"}</span>
                  <span className={cn("w-20 shrink-0 text-right font-mono text-xs", errs.rx ? "text-red-300" : "")}>{ch.rx ? formatMhz(ch.rx) : "—"}</span>
                  <span className="hidden w-48 shrink-0 truncate text-xs text-muted-foreground md:inline">
                    {keyed && <KeyRound className="mr-1 inline size-3 text-amber-300" />}
                    {summary(ch, false)}
                  </span>
                  <span className={cn("size-1.5 shrink-0 rounded-full", Object.keys(errs).length ? "bg-red-400" : "bg-transparent")} />
                </li>
              );
            })}
          </ul>
        </div>

        {/* the panel */}
        <div id="c62-channel-panel" className="scroll-mt-20 lg:sticky lg:top-4 lg:self-start">
          {c && picked !== null ? (
            <ChannelPanel
              key={picked}
              c={c}
              number={`${c.mode[0]}${numbers[picked]}`}
              list={list}
              set={(v) => setChannel(picked, v)}
              setMode={(m) => changeMode(picked, m)}
              setKeys={(keys) => onChange({ ...list, keys })}
              duplicate={() => {
                const out = [...channels];
                out.splice(picked + 1, 0, { ...c, name: c.name ? `${c.name} 2`.slice(0, 16) : "" });
                setChannels(out);
                setPicked(picked + 1);
              }}
              remove={() => removeMany([picked])}
              close={() => setPicked(null)}
            />
          ) : channels.length ? (
            <p className="rounded-md border border-dashed px-4 py-10 text-center text-sm text-muted-foreground">pick a channel to edit it.</p>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function ChannelPanel({
  c,
  number,
  list,
  set,
  setMode,
  setKeys,
  duplicate,
  remove,
  close,
}: {
  c: Channel;
  number: string;
  list: ChannelList;
  set: (v: Partial<Channel>) => void;
  setMode: (m: Mode) => void;
  setKeys: (k: PrivacyKey[]) => void;
  duplicate: () => void;
  remove: () => void;
  close: () => void;
}) {
  const errs = channelErrors(c);
  const long = c.name.length > 12;
  const fmShift = (mhz: number) => set({ tx: c.rx ? c.rx + Math.round(mhz * 1e6) : 0 });

  return (
    <div className="rounded-md border bg-card lg:max-h-[calc(100vh-11rem)] lg:overflow-y-auto lg:overscroll-contain">
      <div className="sticky top-0 z-10 flex items-center gap-2 border-b bg-card px-4 py-2.5">
        <span className="font-mono text-xs text-muted-foreground">{number}</span>
        <ModeBadge mode={c.mode} />
        <span className={cn("min-w-0 flex-1 truncate text-sm", !c.name && "text-muted-foreground italic")}>{c.name || "no name"}</span>
        <div className="flex shrink-0 gap-1">
          <button type="button" className={cn(BTN, "px-2")} onClick={duplicate} title="duplicate">
            <Copy className="size-3.5" />
          </button>
          <button type="button" className={cn(BTN, "px-2")} onClick={remove} title="delete">
            <Trash2 className="size-3.5" />
          </button>
          <button type="button" className={cn(BTN, "px-2 lg:hidden")} onClick={close} title="close">
            <X className="size-3.5" />
          </button>
        </div>
      </div>

      <div className="space-y-5 p-4">
      <PanelGroup title="channel">
      <Field label="name" hint={long ? `the radio shows the first 12 characters (${c.name.length})` : undefined}>
        <input value={c.name} onChange={(e) => set({ name: e.target.value.replace(/[^\x20-\x7e]/g, "") })} placeholder="name" className={INPUT} />
      </Field>

      <Field label="zone" hint="long up and down on the radio go from zone to zone; empty: none">
        <input
          list="c62-zones"
          value={c.zone ?? ""}
          onChange={(e) => set({ zone: zoneName(e.target.value) || undefined })}
          placeholder="none"
          className={INPUT}
        />
      </Field>

      </PanelGroup>

      <PanelGroup title="tuning">
      <div className="grid grid-cols-2 gap-3">
        <Field label="mode">
          <select value={c.mode} onChange={(e) => setMode(e.target.value as Mode)} className={SELECT}>
            {MODES.map((m) => (
              <option key={m} value={m}>
                {modeName(m)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="receive MHz" error={errs.rx}>
          <NumberField value={c.rx} format={formatMhz} parse={parseMhz} onChange={(rx) => set({ rx })} placeholder="146.5200" bad={!!errs.rx} />
        </Field>
      </div>

      {c.mode === "FM" && (
        <>
          <Field label="transmit MHz" hint={c.tx ? undefined : "empty: receive only"}>
            <NumberField value={c.tx} format={formatMhz} parse={parseMhz} onChange={(tx) => set({ tx })} placeholder="receive only" />
          </Field>
          <div className="-mt-1.5 flex flex-wrap gap-1">
            {[
              ["simplex", () => set({ tx: c.rx })],
              ["+0.6", () => fmShift(0.6)],
              ["−0.6", () => fmShift(-0.6)],
              ["+5", () => fmShift(5)],
              ["−5", () => fmShift(-5)],
              ["rx only", () => set({ tx: 0 })],
            ].map(([label, fn]) => (
              <button key={label as string} type="button" onClick={fn as () => void} className={cn(CHIP, "border-input text-muted-foreground hover:text-foreground")}>
                {label as string}
              </button>
            ))}
          </div>
          <Field label="bandwidth">
            <select
              value={c.am ? "am" : c.width}
              onChange={(e) =>
                e.target.value === "am"
                  ? set({ am: true, width: 25000, tx: 0, rxTone: "", txTone: "" })
                  : set({ am: undefined, width: Number(e.target.value) as 12500 | 25000 })
              }
              className={SELECT}
            >
              <option value={25000}>wide, 25 kHz</option>
              <option value={12500}>narrow, 12.5 kHz</option>
              <option value="am">am, receive only (air band)</option>
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="receive tone">
              <ToneField value={c.rxTone} onChange={(rxTone) => set({ rxTone })} />
            </Field>
            <Field label="transmit tone">
              <ToneField value={c.txTone} onChange={(txTone) => set({ txTone })} />
            </Field>
          </div>
          <p className="-mt-1.5 text-xs text-muted-foreground/70">CTCSS in Hz (103.5) or DCS (D023N, D023I).</p>
        </>
      )}

      {DIGITAL_TX.includes(c.mode) && (
        <Check checked={c.dmrTx} onChange={(v) => set({ dmrTx: v, cps: false })}>
          transmit{c.mode === "P25" || c.mode === "YSF" ? "" : " (simplex)"}
        </Check>
      )}

      {c.mode === "NXDN" && (
        <Field label="rate">
          <select
            value={c.nxdn96 ? "96" : "48"}
            onChange={(e) => set(e.target.value === "96" ? { nxdn96: true, cps: false } : { nxdn96: undefined })}
            className={SELECT}
          >
            <option value="48">NXDN48, 4800 bit/s</option>
            <option value="96">NXDN96, 9600 bit/s</option>
          </select>
        </Field>
      )}

      {c.mode === "NXDN" && (
        <Field label="trunked system" hint="control channels are roamed between; traffic channels are where the calls go">
          <select value={c.trunk} onChange={(e) => set({ trunk: e.target.value as Channel["trunk"], ...(e.target.value ? { dmrTx: false } : {}) })} className={SELECT}>
            <option value="">no, a plain channel</option>
            <option value="CC">control channel</option>
            <option value="TRUNK">traffic channel</option>
          </select>
        </Field>
      )}

      {c.mode === "YSF" && c.dmrTx && (
        <Field label="transmit MHz" hint="a repeater's input; empty: simplex">
          <NumberField value={c.p25TxHz ?? 0} format={formatMhz} parse={parseMhz} onChange={(p25TxHz) => set({ p25TxHz })} placeholder="simplex" />
        </Field>
      )}

      {c.mode === "P25" && (
        <>
          <Field label="NAC (hex)" hint="empty: the one heard, else 293">
            <input
              value={c.p25Nac === undefined ? "" : c.p25Nac.toString(16).toUpperCase()}
              onChange={(e) => {
                const h = e.target.value.replace(/[^0-9a-fA-F]/g, "").slice(0, 3);
                set({ p25Nac: h ? Math.min(0xffe, parseInt(h, 16)) : undefined });
              }}
              placeholder="293"
              className={cn(INPUT, "font-mono")}
            />
          </Field>
          {c.dmrTx && (
            <>
              <Field label="transmit MHz" hint="a repeater's input; empty: simplex">
                <NumberField value={c.p25TxHz ?? 0} format={formatMhz} parse={parseMhz} onChange={(p25TxHz) => set({ p25TxHz })} placeholder="simplex" />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="talkgroup" hint="empty: Settings › P25">
                  <NumberField value={c.p25Tg ?? 0} format={plain} parse={int(65535)} onChange={(p25Tg) => set({ p25Tg })} placeholder="settings" />
                </Field>
                <Field label="radio ID" hint="empty: Settings › P25">
                  <NumberField value={c.p25Id ?? 0} format={plain} parse={int(16777215)} onChange={(p25Id) => set({ p25Id })} placeholder="settings" />
                </Field>
              </div>
            </>
          )}
        </>
      )}

      {c.mode === "DMR" && (
        <Field label="colour code" hint="received and sent on this channel; settings: Settings › DMR's">
          <select
            value={c.dmrCc ?? ""}
            onChange={(e) => set({ dmrCc: e.target.value === "" ? undefined : Number(e.target.value) })}
            className={SELECT}
          >
            <option value="">settings</option>
            {Array.from({ length: 16 }, (_, i) => (
              <option key={i} value={i}>
                CC {i}
              </option>
            ))}
          </select>
        </Field>
      )}

      {c.mode === "DMR" && (
        <Field label="rx timeslot" hint="heard on this channel; settings: Settings › DMR's slot">
          <select
            value={c.dmrRs ?? ""}
            onChange={(e) => set({ dmrRs: e.target.value === "" ? undefined : Number(e.target.value) })}
            className={SELECT}
          >
            <option value="">settings</option>
            <option value={1}>TS1 only</option>
            <option value={2}>TS2 only</option>
            <option value={3}>both</option>
          </select>
        </Field>
      )}

      {c.mode === "DMR" && c.dmrTx && (
        <Field label="tx timeslot" hint="sent on this channel; settings: Settings › DMR's. Only radios in dual capacity direct mode tell the slots apart">
          <select
            value={c.dmrTs ?? ""}
            onChange={(e) => set({ dmrTs: e.target.value === "" ? undefined : Number(e.target.value) })}
            className={SELECT}
          >
            <option value="">settings</option>
            <option value={1}>TS1</option>
            <option value={2}>TS2</option>
          </select>
        </Field>
      )}

      {c.mode === "DPMR" && (
        <Field label="channel code" hint="received only on this channel, and sent; settings: Settings › dPMR's">
          <select
            value={c.dpmrCc ?? ""}
            onChange={(e) => set({ dpmrCc: e.target.value === "" ? undefined : Number(e.target.value), cps: false })}
            className={SELECT}
          >
            <option value="">settings</option>
            {Array.from({ length: 64 }, (_, i) => (
              <option key={i} value={i}>
                CC {i}
              </option>
            ))}
          </select>
        </Field>
      )}

      {c.mode === "DPMR" && (
        <Check checked={c.dmrTx} onChange={(v) => set({ dmrTx: v, cps: false })}>
          transmit
        </Check>
      )}

      {c.mode === "DPMR" && c.dmrTx && (
        <>
          <Field label="transmit MHz" hint="a repeater's input; empty: simplex">
            <NumberField value={c.p25TxHz ?? 0} format={formatMhz} parse={parseMhz} onChange={(p25TxHz) => set({ p25TxHz })} placeholder="simplex" />
          </Field>
          <Field label="called ID" hint="seven digits, * at the end for a talkgroup (123456*), ******* for everyone; empty: Settings › dPMR's">
            <NumberField
              value={c.dpmrTo ?? 0}
              format={(v) => (v ? dpmrIdWord(v) : "")}
              parse={(t) => (t.trim() ? dpmrParseId(t) || null : 0)}
              onChange={(dpmrTo) => set({ dpmrTo })}
              placeholder="settings"
            />
          </Field>
        </>
      )}

      </PanelGroup>

      {(c.mode === "DMR" || c.mode === "NXDN" || c.mode === "DPMR") && (
        <PanelGroup title="privacy">
          {c.mode === "DMR" && (
            <Field label="enhanced privacy key (hex)" error={errs.key} hint="encrypts and decrypts this channel's calls (RC4); empty: none">
              <input
                value={c.key}
                onChange={(e) => set({ key: e.target.value.replace(/[^0-9a-fA-F]/g, "").slice(0, 10) })}
                placeholder="none"
                className={cn(INPUT, "font-mono", errs.key && "border-destructive")}
              />
            </Field>
          )}
          <KeysBox c={c} keys={list.keys} setKeys={setKeys} />
        </PanelGroup>
      )}
      </div>
    </div>
  );
}

/** A titled run of the panel's fields */
function PanelGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3 border-t pt-4 first:border-t-0 first:pt-0">
      <h3 className="text-xs font-medium text-foreground">{title}</h3>
      {children}
    </section>
  );
}

/** The scrambler and Basic Privacy keys that serve a channel, and its own to add */
function KeysBox({ c, keys, setKeys }: { c: Channel; keys: PrivacyKey[]; setKeys: (k: PrivacyKey[]) => void }) {
  const serving = keysFor(c, keys);
  const dmr = c.mode === "DMR";
  // dPMR's scrambler sends no key ID, as Basic Privacy
  const noId = dmr || c.mode === "DPMR";
  const [keyId, setKeyId] = useState(1);
  const [key, setKey] = useState(0);
  const okKey = dmr ? key >= 1 && key <= 255 : key >= 1 && key <= 32767;
  const clash = keys.some((k) => k.mode === c.mode && k.channel === c.name && (noId || k.keyId === keyId));

  return (
    <div className="space-y-2 rounded-md border border-amber-500/20 bg-amber-500/5 p-3">
      <div className="flex items-center gap-1.5 text-xs font-medium text-amber-200">
        <KeyRound className="size-3.5" />
        {dmr ? "basic privacy" : "scrambler"} keys
      </div>
      {serving.length ? (
        <ul className="space-y-1 text-xs">
          {serving.map(({ k, i }) => (
            <li key={i} className="flex items-center gap-2">
              <span className="font-mono">{noId ? `key ${k.key}` : `ID ${k.keyId} · key ${k.key}`}</span>
              <span className="text-muted-foreground">{k.channel === "" ? "every channel" : k.channel === c.name ? "this channel" : k.channel}</span>
              {k.channel === c.name && (
                <button type="button" className="ml-auto cursor-pointer text-muted-foreground hover:text-foreground" onClick={() => setKeys(keys.filter((_, j) => j !== i))} aria-label="remove key">
                  <X className="size-3.5" />
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-muted-foreground">none: scrambled calls stay scrambled.</p>
      )}
      {c.name ? (
        <div className="flex items-end gap-2">
          {!noId && (
            <Field label="key ID">
              <NumberField value={keyId} format={String} parse={int(255)} onChange={setKeyId} />
            </Field>
          )}
          <Field label={dmr ? "key (1 to 255)" : "key (1 to 32767)"}>
            <NumberField value={key} format={plain} parse={int(dmr ? 255 : 32767)} onChange={setKey} placeholder={dmr ? "7" : "1234"} />
          </Field>
          <button
            type="button"
            className={cn(BTN, "shrink-0")}
            disabled={!okKey || clash}
            title={clash ? "this channel has that key already" : undefined}
            onClick={() => {
              setKeys([...keys, { mode: c.mode as "DMR" | "NXDN" | "DPMR", keyId: noId ? 0 : keyId, key, channel: c.name }]);
              setKey(0);
            }}
          >
            add
          </button>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">name the channel to give it a key.</p>
      )}
      <p className="text-xs text-muted-foreground/70">keys for every channel or a group (GO*) are in the keys tab.</p>
    </div>
  );
}
