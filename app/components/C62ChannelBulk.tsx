"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { BTN } from "./C62Ui";
import { parseTone, type Channel, type Mode } from "@/lib/c62/chlistModel";
import { inMode, patched, withTransmit } from "./C62ChannelOps";
import { INPUT, MODE_ORDER, SELECT, modeName, parseNac, parseZones, zonePatch } from "./C62ChannelParts";
import { withWidth } from "./C62ChannelRow";

/* Bulk edit: one bar of settings for every selected channel. A setting left
   alone changes nothing. */

type Setting = {
  key: string;
  label: string;
  applies: (c: Channel) => boolean;
  /** The value picked or typed (never empty), on a channel it applies to; null: it doesn't read */
  set: (c: Channel, v: string) => Partial<Channel> | null;
} & ({ options: [string, string][] } | { placeholder: string; list?: string; wrong: string });

const optional = (v: string) => (v === "settings" ? undefined : Number(v));
const codes = (n: number): [string, string][] => [["settings", "settings"], ...Array.from({ length: n }, (_, i): [string, string] => [String(i), `CC ${i}`])];
const tone = (key: "rxTone" | "txTone") => (_: Channel, v: string) => {
  const t = parseTone(v);
  return t === null ? null : { [key]: t };
};
const TONE = { placeholder: "no change", list: "c62-tones", wrong: "CTCSS in Hz, DCS (D023N) or none" };

/* In the order they are applied: what a later one applies to can hang on an
   earlier one (a transmit tone needs transmit) */
const SETTINGS: Setting[] = [
  { key: "width", label: "bandwidth", applies: (c) => c.mode === "FM", options: [["25000", "wide"], ["12500", "narrow"], ["am", "am, rx only"]], set: (_, v) => withWidth(v) },
  { key: "rate", label: "rate", applies: (c) => c.mode === "NXDN", options: [["48", "NXDN48"], ["96", "NXDN96"]], set: (_, v) => ({ nxdn96: v === "96" || undefined }) },
  {
    key: "trunk",
    label: "trunked",
    applies: (c) => c.mode === "NXDN",
    options: [["no", "no"], ["CC", "control"], ["TRUNK", "traffic"]],
    set: (_, v) => (v === "no" ? { trunk: "" } : { trunk: v as Channel["trunk"], dmrTx: false }),
  },
  {
    key: "transmit",
    label: "transmit",
    applies: (c) => c.mode !== "M17" && c.mode !== "TETRA" && !c.am && !(c.mode === "NXDN" && c.trunk),
    options: [["on", "on"], ["off", "off"]],
    set: (c, v) => withTransmit(c, v === "on"),
  },
  { key: "rxTone", label: "rx tone", applies: (c) => c.mode === "FM" && !c.am, set: tone("rxTone"), ...TONE },
  { key: "txTone", label: "tx tone", applies: (c) => c.mode === "FM" && !c.am && c.tx > 0, set: tone("txTone"), ...TONE },
  { key: "dmrCc", label: "colour code", applies: (c) => c.mode === "DMR", options: codes(16), set: (_, v) => ({ dmrCc: optional(v) }) },
  { key: "dmrRs", label: "rx slot", applies: (c) => c.mode === "DMR", options: [["settings", "settings"], ["1", "TS1"], ["2", "TS2"], ["3", "both"]], set: (_, v) => ({ dmrRs: optional(v) }) },
  { key: "dmrTs", label: "tx slot", applies: (c) => c.mode === "DMR" && c.dmrTx, options: [["settings", "settings"], ["1", "TS1"], ["2", "TS2"]], set: (_, v) => ({ dmrTs: optional(v) }) },
  {
    key: "nac",
    label: "NAC",
    applies: (c) => c.mode === "P25",
    placeholder: "no change",
    wrong: "hex, up to FFE, or none",
    set: (_, v) => {
      const nac = v.trim().toLowerCase() === "none" ? undefined : parseNac(v);
      return nac === null ? null : { p25Nac: nac };
    },
  },
  { key: "dpmrCc", label: "channel code", applies: (c) => c.mode === "DPMR", options: codes(64), set: (_, v) => ({ dpmrCc: optional(v) }) },
];

const NO_ZONE = "\0";

/** A channel with what was changed in the bar */
function applied(c: Channel, draft: Record<string, string>): Channel {
  let out = draft.mode ? inMode(c, draft.mode as Mode) : c;
  const zones = draft.zone === NO_ZONE ? "" : parseZones(draft.zone ?? "");
  if (zones || draft.zone === NO_ZONE) out = { ...out, ...zonePatch(out, zones) };
  for (const s of SETTINGS) {
    const v = draft[s.key] && s.applies(out) ? s.set(out, draft[s.key]) : null;
    if (v) out = patched(out, v);
  }
  return out;
}

export default function C62ChannelBulk({
  channels,
  onApply,
  close,
}: {
  /** The selected ones */
  channels: Channel[];
  onApply: (change: (c: Channel) => Channel, mode: Mode | undefined) => void;
  close: () => void;
}) {
  const [draft, setDraft] = useState<Record<string, string>>({});
  const put = (key: string, v: string) => setDraft({ ...draft, [key]: v });
  // As they will be, so that turning transmit on brings the tx settings up
  const after = channels.map((c) => applied(c, draft));
  const n = channels.length;
  const shown = SETTINGS.map((s) => ({ s, on: after.filter(s.applies) })).filter(({ on }) => on.length > 0);
  const unread = (s: Setting, on: Channel[]) => !!draft[s.key]?.trim() && s.set(on[0], draft[s.key]) === null;
  const changed = !!draft.mode || !!draft.zone?.trim() || shown.some(({ s }) => draft[s.key]?.trim());
  const bad = shown.some(({ s, on }) => unread(s, on));

  const apply = () => {
    if (!changed || bad) return;
    // Text of spaces is no change either
    const set = Object.fromEntries(Object.entries(draft).filter(([, v]) => v.trim()));
    onApply((c) => applied(c, set), set.mode as Mode | undefined);
    setDraft({});
  };
  const lit = (key: string) => (draft[key]?.trim() ? "border-sky-500/60" : "text-muted-foreground");

  return (
    <form
      data-own-undo
      aria-label="bulk edit"
      className="rounded-md border border-sky-500/30 bg-sky-500/5 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        apply();
      }}
    >
      <div className="mb-2.5 flex items-center gap-2 text-sm">
        <span>
          bulk edit, {n} {n === 1 ? "channel" : "channels"}
        </span>
        <span className="hidden text-xs text-muted-foreground sm:inline">only what you change here is set</span>
        <button type="button" onClick={close} aria-label="close bulk edit" title="close" className="ml-auto cursor-pointer rounded p-1 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60">
          <X className="size-4" />
        </button>
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-x-3 gap-y-2.5">
        <label className="block space-y-1">
          <span className="text-xs text-muted-foreground">mode</span>
          <select value={draft.mode ?? ""} onChange={(e) => put("mode", e.target.value)} className={cn(SELECT, lit("mode"))} title="name, receive frequency and zone stay; the rest starts over">
            <option value="">no change</option>
            {MODE_ORDER.map((m) => (
              <option key={m} value={m}>
                {modeName(m)}
              </option>
            ))}
          </select>
        </label>
        <div className="space-y-1">
          <span className="flex justify-between text-xs text-muted-foreground">
            <label htmlFor="c62-bulk-zone">zone</label>
            <label className="inline-flex cursor-pointer items-center gap-1">
              <input type="checkbox" checked={draft.zone === NO_ZONE} onChange={(e) => put("zone", e.target.checked ? NO_ZONE : "")} className="size-3 cursor-pointer accent-foreground" />
              no zone
            </label>
          </span>
          <input
            id="c62-bulk-zone"
            list="c62-zones"
            disabled={draft.zone === NO_ZONE}
            value={draft.zone === NO_ZONE ? "" : (draft.zone ?? "")}
            onChange={(e) => put("zone", e.target.value)}
            title="commas between, for more than one"
            placeholder={draft.zone === NO_ZONE ? "none" : "no change"}
            className={cn(INPUT, "disabled:opacity-50", lit("zone"))}
          />
        </div>
        {shown.map(({ s, on }) => (
          <label key={s.key} className="block space-y-1">
            <span className="flex justify-between gap-1 text-xs text-muted-foreground">
              {s.label}
              {on.length < n && (
                <span className="text-muted-foreground/60" title="how many of the selected channels have this">
                  {on.length} of {n}
                </span>
              )}
            </span>
            {"options" in s ? (
              <select value={draft[s.key] ?? ""} onChange={(e) => put(s.key, e.target.value)} className={cn(SELECT, lit(s.key))}>
                <option value="">no change</option>
                {s.options.map(([v, text]) => (
                  <option key={v} value={v}>
                    {text}
                  </option>
                ))}
              </select>
            ) : (
              <input
                value={draft[s.key] ?? ""}
                list={s.list}
                onChange={(e) => put(s.key, e.target.value)}
                placeholder={s.placeholder}
                aria-invalid={unread(s, on) || undefined}
                title={unread(s, on) ? s.wrong : "none: takes it off"}
                className={cn(INPUT, "font-mono", lit(s.key), unread(s, on) && "border-destructive")}
              />
            )}
          </label>
        ))}
      </div>
      <div className="mt-3 flex items-center gap-3">
        <button type="submit" className={BTN} disabled={!changed || bad}>
          apply to {n}
        </button>
        {draft.mode && <span className="text-xs text-muted-foreground">a new mode keeps name, receive frequency and zone.</span>}
      </div>
    </form>
  );
}
