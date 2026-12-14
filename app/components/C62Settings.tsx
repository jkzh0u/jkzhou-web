"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/app/components/ui/button";
import { Switch } from "@/app/components/ui/switch";

// The radio's settings menus, over the PC link (Super62
// platform/targets/c62/pclink_settings_c62.c): the radio sends every
// setting it has, the page shows those, and a change goes back as
// "@s key value". The radio checks the value and saves it as a change in its
// own menus would, so it stays after a power cycle.

type Option = [value: number, label: string];
type Setting =
  | { key: string; label: string; kind: "options"; options: Option[] }
  | { key: string; label: string; kind: "on" }
  | { key: string; label: string; kind: "number"; min: number; max: number; hint?: string }
  | { key: string; label: string; kind: "text"; max: number; upper?: boolean };

const range = (from: number, to: number, label: (v: number) => string): Option[] =>
  Array.from({ length: to - from + 1 }, (_, i) => [from + i, label(from + i)]);

const TIMERS = ["off", "5 s", "10 s", "15 s", "20 s", "25 s", "30 s", "1 min", "2 min", "3 min", "4 min", "5 min", "15 min", "30 min", "45 min", "1 hour"];
const timers: Option[] = TIMERS.map((t, i) => [i, t]);
const ROGER = ["off", "classic", "single", "double", "chirp", "bloop", "Morse K", "sweep", "Moto MDC"];
const PERMIT = ["off", "beep", "double", "Motorola", "triple", "melody", "chime"];
const VOX_DELAYS = ["0.5 s", "1 s", "1.5 s", "2 s", "3 s"];
const vox = range(0, 10, (v) => (v === 0 ? "off" : String(v)));
const voxDelay: Option[] = VOX_DELAYS.map((d, i) => [i, d]);

const GROUPS: { title: string; items: Setting[] }[] = [
  {
    title: "display",
    items: [
      { key: "bri", label: "brightness", kind: "number", min: 5, max: 100, hint: "%" },
      { key: "tmr", label: "screen off timer", kind: "options", options: timers },
      { key: "dimt", label: "dim timer", kind: "options", options: timers },
      {
        key: "diml",
        label: "dim level",
        kind: "options",
        options: [[0, "20% (default)"], [5, "5%"], ...range(1, 9, (v) => `${v * 10}%`).map(([v, l]): Option => [v * 10, l])],
      },
      { key: "bat", label: "battery", kind: "options", options: [[0, "icon and %"], [1, "icon"], [2, "%"], [3, "% in the icon"]] },
    ],
  },
  {
    title: "radio",
    items: [
      { key: "spk", label: "speaker boost", kind: "options", options: [[0, "1"], [1, "2"], [2, "3"]] },
      { key: "tp", label: "talk permit", kind: "options", options: PERMIT.map((p, i): Option => [i, p]) },
      { key: "rog", label: "roger beep", kind: "options", options: ROGER.map((r, i): Option => [i, r]) },
      { key: "vox", label: "VOX", kind: "options", options: vox },
      { key: "voxd", label: "VOX delay", kind: "options", options: voxDelay },
      { key: "scanr", label: "scan resume", kind: "options", options: [[0, "carrier"], [1, "time"], [2, "stop"]] },
      { key: "scanall", label: "scan", kind: "options", options: [[0, "this mode"], [1, "all modes"]] },
      { key: "mon", label: "M17 mode", kind: "on" },
      { key: "ton", label: "TETRA mode", kind: "on" },
      { key: "don", label: "DMR mode", kind: "on" },
      { key: "non", label: "NXDN mode", kind: "on" },
      { key: "pon", label: "P25 mode", kind: "on" },
    ],
  },
  {
    title: "FM",
    items: [
      // Opens above -127 + level * 66 / 15 dBm, as the menu shows it
      { key: "sql", label: "squelch", kind: "options", options: range(0, 15, (v) => (v === 0 ? "off" : `${-127 + Math.trunc((v * 66) / 15)} dBm`)) },
      { key: "hash", label: "# in TX", kind: "options", options: [[0, "DTMF #"], [1, "1750 Hz"]] },
      { key: "fmsave", label: "save calls", kind: "on" },
    ],
  },
  {
    title: "M17",
    items: [
      { key: "call", label: "callsign", kind: "text", max: 9, upper: true },
      { key: "meta", label: "meta text", kind: "text", max: 52 },
      { key: "can", label: "CAN", kind: "number", min: 0, max: 15 },
      { key: "canrx", label: "CAN RX check", kind: "on" },
      { key: "m17save", label: "save calls", kind: "on" },
    ],
  },
  {
    title: "TETRA",
    items: [
      { key: "tfol", label: "follow calls", kind: "on" },
      { key: "tjoin", label: "late join", kind: "on" },
      { key: "troam", label: "cell tracking", kind: "on" },
      { key: "talarm", label: "alarm beep", kind: "on" },
      { key: "tkeep", label: "keep filter", kind: "on" },
      { key: "tlast", label: "last call", kind: "on" },
      { key: "tsave", label: "save calls", kind: "options", options: [[0, "off"], [1, "all"], [2, "marked"], [3, "in the filter"]] },
      { key: "tafc", label: "frequency correction", kind: "on" },
    ],
  },
  {
    title: "DMR",
    items: [
      { key: "slot", label: "RX timeslot", kind: "options", options: [[0, "both"], [1, "TS1"], [2, "TS2"]] },
      { key: "cc", label: "RX colour code", kind: "options", options: [[0, "any"], ...range(1, 16, (v) => String(v - 1))] },
      { key: "dsave", label: "save calls", kind: "on" },
      { key: "dtxcc", label: "TX colour code", kind: "options", options: [[0, "1 (built in)"], ...range(1, 16, (v) => String(v - 1))] },
      { key: "dtxtg", label: "talkgroup", kind: "number", min: 0, max: 16777215, hint: "0: the built-in one" },
      { key: "dtxid", label: "radio ID", kind: "number", min: 0, max: 16777215, hint: "0: the built-in one" },
    ],
  },
  {
    title: "NXDN",
    items: [
      { key: "nran", label: "RAN", kind: "options", options: [[0, "any"], ...range(1, 64, (v) => String(v - 1))] },
      { key: "nfol", label: "follow calls", kind: "on" },
      { key: "nhide", label: "hide encrypted", kind: "on" },
      { key: "ntxran", label: "TX RAN", kind: "options", options: [[0, "1 (built in)"], ...range(1, 64, (v) => String(v - 1))] },
      { key: "ntxtg", label: "talkgroup", kind: "number", min: 0, max: 65535, hint: "0: talkgroup 1" },
      { key: "ntxid", label: "unit ID", kind: "number", min: 0, max: 65535, hint: "0: unit 1" },
      { key: "nsave", label: "save calls", kind: "on" },
    ],
  },
  {
    title: "P25",
    items: [
      { key: "pfol", label: "follow calls", kind: "on" },
      { key: "phide", label: "hide encrypted", kind: "on" },
      { key: "plist", label: "talkgroups", kind: "options", options: [[0, "all"], [1, "listed"]] },
      { key: "psave", label: "save calls", kind: "on" },
    ],
  },
  {
    title: "accessibility",
    items: [
      { key: "latch", label: "macro latch", kind: "on" },
      { key: "vp", label: "voice", kind: "options", options: [[0, "off"], [1, "beep"], [2, "1"], [3, "2"], [4, "3"]] },
      { key: "phon", label: "phonetic", kind: "on" },
    ],
  },
];

/** shadcn's Input look, for the native selects too */
const INPUT =
  "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm text-foreground shadow-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 disabled:opacity-50";

/** Is this draft value one the radio will take? */
function valid(s: Setting, v: string) {
  if (s.kind === "number") return v !== "" && Number(v) >= s.min && Number(v) <= s.max;
  if (s.kind === "text") return v.length <= s.max && (s.key !== "call" || v.length > 0);
  return true;
}

const ALL = GROUPS.flatMap((g) => g.items);
const byKey = new Map(ALL.map((s) => [s.key, s]));

export default function C62Settings({
  values,
  draft,
  setDraft,
  pending,
  saving,
  connected,
  onSave,
  onRefresh,
}: {
  /** What the radio last said, null before it has */
  values: Record<string, string> | null;
  /** Changes made here, not sent yet */
  draft: Record<string, string>;
  setDraft: (d: Record<string, string>) => void;
  /** Changes sent, until the radio's settings answer */
  pending: Record<string, string>;
  saving: boolean;
  connected: boolean;
  onSave: (changes: Record<string, string>) => void;
  onRefresh: () => void;
}) {
  // The last changes sent: what the radio didn't take, once it has answered
  const [sent, setSent] = useState<Record<string, string> | null>(null);

  if (!connected)
    return <p className="py-10 text-center text-muted-foreground/60">connect the radio to see and change its settings</p>;
  if (!values)
    return (
      <div className="py-10 text-center text-muted-foreground">
        <p>asking the radio for its settings…</p>
        <p className="mt-2 text-xs text-muted-foreground/60">it needs a Super62 build that takes commands over the cable.</p>
        <Button variant="outline" onClick={onRefresh} className="mt-4 h-9 cursor-pointer px-4 text-sm">
          ask again
        </Button>
      </div>
    );

  const shown = GROUPS.map((g) => ({ ...g, items: g.items.filter((s) => s.key in values) })).filter((g) => g.items.length);
  const unknown = Object.keys(values).filter((k) => !byKey.has(k));
  // Only real changes: a value put back as it was isn't one
  const changes = Object.fromEntries(Object.entries(draft).filter(([k, v]) => k in values && values[k] !== v));
  const changed = Object.keys(changes);
  const invalid = changed.filter((k) => !valid(byKey.get(k)!, changes[k]));
  const answered = sent && !saving && Object.keys(pending).length === 0;
  const refused = answered ? Object.keys(sent).filter((k) => values[k] !== sent[k]) : [];

  const edit = (key: string, v: string) => {
    setSent(null);
    const next = { ...draft, [key]: v };
    if (values[key] === v) delete next[key];
    setDraft(next);
  };
  const save = () => {
    setSent(changes);
    onSave(changes);
  };

  const control = (s: Setting) => {
    const value = draft[s.key] ?? pending[s.key] ?? values[s.key];
    const busy = saving || s.key in pending;
    const bad = s.key in changes && !valid(s, value);
    if (s.kind === "on")
      return (
        <Switch
          checked={value === "1"}
          disabled={busy}
          onCheckedChange={(on) => edit(s.key, on ? "1" : "0")}
          aria-label={s.label}
          className="cursor-pointer"
        />
      );
    if (s.kind === "options")
      return (
        <select value={value} disabled={busy} onChange={(e) => edit(s.key, e.target.value)} className={INPUT}>
          {s.options.map(([v, label]) => (
            <option key={v} value={String(v)}>
              {label}
            </option>
          ))}
          {!s.options.some(([v]) => String(v) === value) && <option value={value}>{value}</option>}
        </select>
      );
    return (
      <input
        value={value}
        disabled={busy}
        inputMode={s.kind === "number" ? "numeric" : undefined}
        maxLength={s.kind === "text" ? s.max : undefined}
        onChange={(e) => {
          let v = e.target.value;
          if (s.kind === "number") v = v.replace(/\D/g, "");
          // printable ASCII: the radio takes nothing else
          else v = (s.upper ? v.toUpperCase() : v).replace(/[^\x20-\x7e]/g, "");
          edit(s.key, v);
        }}
        aria-invalid={bad || undefined}
        className={cn(INPUT, "font-mono aria-invalid:border-destructive aria-invalid:ring-2 aria-invalid:ring-destructive/20")}
      />
    );
  };

  return (
    <div className="space-y-4 pb-20">
      <p className="max-w-3xl text-muted-foreground">
        the radio&apos;s own settings, as in its menus. change what you like, then save: the radio stores it and keeps it
        after turning it off. changes made on the radio show up here too.
      </p>
      {refused.length > 0 && (
        <p className="rounded-lg bg-amber-500/10 px-4 py-2 text-amber-200 ring-1 ring-amber-500/40">
          the radio didn&apos;t take: {refused.map((k) => byKey.get(k)?.label ?? k).join(", ")}. it shows what it has.
        </p>
      )}
      {answered && refused.length === 0 && Object.keys(sent).length > 0 && changed.length === 0 && (
        <p className="rounded-lg bg-emerald-500/10 px-4 py-2 text-emerald-200 ring-1 ring-emerald-500/40">
          saved on the radio: {Object.keys(sent).length} {Object.keys(sent).length === 1 ? "setting" : "settings"}.
        </p>
      )}
      <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
        {shown.map((g) => (
          <section key={g.title} className="overflow-hidden rounded-xl border bg-card shadow-sm">
            <p className="px-5 pt-5 pb-3 text-sm leading-none font-semibold text-foreground">{g.title}</p>
            <div className="divide-y">
              {g.items.map((s) => (
                <label key={s.key} className={`flex items-center gap-4 px-5 py-3 ${s.key in changes ? "bg-sky-500/5" : ""}`}>
                  <span className="min-w-0 flex-1">
                    <span className={s.key in changes ? "text-sky-200" : "text-foreground"}>{s.label}</span>
                    {s.kind === "number" && s.hint && <span className="ml-2 text-xs text-muted-foreground/60">{s.hint}</span>}
                    {s.key in changes && <span className="ml-2 text-xs text-sky-400">changed</span>}
                    {s.key in pending && <span className="ml-2 text-xs text-amber-300">saving</span>}
                  </span>
                  <span className={s.kind === "on" ? "" : "w-48 shrink-0"}>{control(s)}</span>
                </label>
              ))}
            </div>
          </section>
        ))}
      </div>
      {unknown.length > 0 && (
        <p className="text-xs text-muted-foreground/60">this page doesn&apos;t know some of the radio&apos;s settings yet: {unknown.join(", ")}</p>
      )}

      {/* the save bar, while there is something to save */}
      {(changed.length > 0 || saving) && (
        <div className="sticky bottom-0 flex flex-wrap items-center gap-3 rounded-xl border bg-card/95 px-5 py-3 shadow-lg backdrop-blur">
          <span className="text-foreground">
            {saving
              ? "saving on the radio…"
              : `${changed.length} ${changed.length === 1 ? "change" : "changes"} not saved`}
          </span>
          {invalid.length > 0 && (
            <span className="text-sm text-red-300">
              out of range: {invalid.map((k) => byKey.get(k)?.label ?? k).join(", ")}
            </span>
          )}
          <span className="ml-auto flex gap-2">
            <Button variant="outline" disabled={saving} onClick={() => setDraft({})} className="h-9 cursor-pointer px-4 text-sm">
              discard
            </Button>
            <Button
              disabled={saving || invalid.length > 0 || changed.length === 0}
              onClick={save}
              className="h-9 cursor-pointer px-4 text-sm"
            >
              save to the radio
            </Button>
          </span>
        </div>
      )}
    </div>
  );
}
