"use client";

import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { dpmrIdWord, dpmrParseId } from "@/lib/c62/dpmrId";
import { rptWord, splitRpt } from "@/lib/c62/dstarRpt";
import { toneName, withZones, zonesIn, type Channel, type Mode, type PrivacyKey } from "@/lib/c62/chlistModel";

/* What the channels tab's table, bulk edit and panel share */

export const INPUT =
  "h-8 w-full min-w-0 rounded-md border border-input bg-transparent px-2 text-sm text-foreground shadow-xs outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30";
export const SELECT = `${INPUT} cursor-pointer pr-1`;
export const CHIP = "inline-flex h-7 cursor-pointer items-center rounded-full border px-2.5 text-xs transition-colors";

export const MODE_COLOUR: Record<Mode, string> = {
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
/** The modes as the tabs and menus list them */
export const MODE_ORDER: Mode[] = ["FM", "DMR", "P25", "NXDN", "TETRA", "DSTAR", "YSF", "M17", "DPMR"];
export const modeName = (m: Mode) => (m === "DSTAR" ? "D-STAR" : m === "DPMR" ? "dPMR" : m);
export const DIGITAL_TX: Mode[] = ["DMR", "NXDN", "P25", "DSTAR", "YSF", "M17", "DPMR"];

export function ModeBadge({ mode }: { mode: Mode }) {
  return (
    <span className={cn("inline-flex w-14 shrink-0 justify-center rounded border px-1 py-px font-mono text-[11px]", MODE_COLOUR[mode])}>
      {modeName(mode)}
    </span>
  );
}

/** Whole numbers up to max */
export const int = (max: number) => (s: string) => {
  const t = s.trim();
  if (!/^\d+$/.test(t)) return null;
  const v = Number(t);
  return v <= max ? v : null;
};
/** The same, and empty is 0 */
export const intOrNone = (max: number) => (s: string) => (s.trim() ? int(max)(s) : 0);
export const plain = (v: number) => (v ? String(v) : "");
export const nacText = (v: number | undefined) => (v === undefined ? "" : v.toString(16).toUpperCase());
export function parseNac(s: string): number | undefined | null {
  const t = s.trim().replace(/^0x/i, "");
  if (!t) return undefined;
  if (!/^[0-9a-f]{1,3}$/i.test(t)) return null;
  const v = parseInt(t, 16);
  return v <= 0xffe ? v : null;
}
export const dpmrText = (v: number) => (v ? dpmrIdWord(v) : "");
export const parseDpmr = (t: string) => (t.trim() ? dpmrParseId(t) || null : 0);

/** A zone name as the list takes it: printable ASCII, 15 characters */
export function zoneName(text: string): string {
  return text.replace(/[^\x20-\x7e]/g, "").replace(/"/g, "").slice(0, 15);
}
/** A channel's zones as typed: names with commas between */
export const zoneText = (c: Channel) => zonesIn(c).join(", ");
export const parseZones = (text: string) => [...new Set(text.split(",").map((z) => zoneName(z.trim()).trim()).filter(Boolean))].join(", ");
/** Those zones on a channel, "" for none */
export function zonePatch(c: Channel, text: string): Partial<Channel> {
  const { zone, alsoIn } = withZones(c, text.split(", "));
  return { zone: zone || undefined, alsoIn };
}
/** A D-STAR repeater as typed, "VE3YYZ B"; null: it doesn't read */
export function parseRpt(text: string): string | null {
  if (!text.trim()) return "";
  const r = splitRpt(text);
  return r && rptWord(r.call, r.module);
}
export const asciiName = (text: string) => text.replace(/[^\x20-\x7e]/g, "");

/** A value typed freely, taken as soon as it reads: for the panel */
export function LiveField<T>({
  value,
  format,
  parse,
  onChange,
  placeholder,
  bad: badOutside,
  list,
}: {
  value: T;
  format: (v: T) => string;
  /** null: it doesn't read */
  parse: (s: string) => T | null;
  onChange: (v: T) => void;
  placeholder?: string;
  bad?: boolean;
  list?: string;
}) {
  // The text typed, for the value it gave: an undo shows the value again
  const [draft, setDraft] = useState<{ text: string; of: T } | null>(null);
  const typed = draft && draft.of === value ? draft.text : null;
  const bad = badOutside || (typed !== null && parse(typed) === null);
  return (
    <input
      inputMode={list ? undefined : "decimal"}
      list={list}
      value={typed ?? format(value)}
      placeholder={placeholder}
      onBlur={() => setDraft(null)}
      onChange={(e) => {
        const v = parse(e.target.value);
        setDraft({ text: e.target.value, of: v === null ? value : v });
        if (v !== null) onChange(v);
      }}
      aria-invalid={bad || undefined}
      className={cn(INPUT, "font-mono", bad && "border-destructive")}
    />
  );
}

export function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs text-muted-foreground">{label}</span>
      {children}
      {error ? <span className="block text-xs text-red-300">{error}</span> : hint ? <span className="block text-xs text-muted-foreground/70">{hint}</span> : null}
    </label>
  );
}

/** The keys that serve a channel: its own, its name's or group's (name*), every channel's */
export function keysFor(c: Channel, keys: PrivacyKey[]) {
  return keys
    .map((k, i) => ({ k, i }))
    .filter(({ k }) => k.mode === c.mode && (k.ref !== undefined ? k.ref === c.uid : k.channel === "" || k.channel === c.name || (k.channel.endsWith("*") && c.name.startsWith(k.channel.slice(0, -1)))));
}

/** A channel's problems, by field */
export function channelErrors(c: Channel): Partial<Record<"rx" | "key" | "tx", string>> {
  const e: Partial<Record<"rx" | "key" | "tx", string>> = {};
  if (!c.rx) e.rx = "needs a frequency";
  if (c.mode === "DMR" && c.key && !/^[0-9A-Fa-f]{1,10}$/.test(c.key)) e.key = "1 to 10 hex digits";
  return e;
}

/** A channel's mode settings in a few words, for the table of every mode */
export function summary(c: Channel): string {
  const bits: string[] = [];
  if (c.mode === "FM") {
    if (c.am) bits.push("am");
    else if (c.width === 12500) bits.push("narrow");
    if (c.rxTone || c.txTone) bits.push(c.rxTone === c.txTone ? toneName(c.rxTone) : `${toneName(c.rxTone) || "–"}/${toneName(c.txTone) || "–"}`);
  } else if (c.mode === "DMR") {
    if (c.dmrCc !== undefined) bits.push(`CC${c.dmrCc}`);
    if (c.dmrRs !== undefined) bits.push(`RS${c.dmrRs === 3 ? "both" : c.dmrRs}`);
    if (c.dmrTx && c.dmrTs !== undefined) bits.push(`TS${c.dmrTs}`);
    if (c.key) bits.push("EP");
  } else if (c.mode === "NXDN") {
    if (c.nxdn96) bits.push("NXDN96");
    if (c.trunk) bits.push(c.trunk === "CC" ? "control" : "traffic");
  } else if (c.mode === "P25") {
    if (c.p25Nac !== undefined) bits.push(`NAC ${nacText(c.p25Nac)}`);
    if (c.dmrTx && c.p25Tg) bits.push(`TG ${c.p25Tg}`);
  } else if (c.mode === "DSTAR") {
    if (c.dmrTx && c.rpt) bits.push(`via ${c.rpt}`);
  } else if (c.mode === "DPMR") {
    if (c.dpmrCc !== undefined) bits.push(`CC${c.dpmrCc}`);
    if (c.dmrTx && c.dpmrTo) bits.push(`to ${dpmrIdWord(c.dpmrTo)}`);
  }
  return bits.join(" · ");
}
