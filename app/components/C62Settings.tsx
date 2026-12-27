"use client";

import { useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { readBackup, writeBackup } from "@/lib/c62/settingsBackup";
import { Button } from "@/app/components/ui/button";
import { Switch } from "@/app/components/ui/switch";
import { dpmrIdWord, dpmrParseId } from "@/lib/c62/dpmrId";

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
  // a frequency: typed in MHz, sent to the radio in Hz (0: empty)
  | { key: string; label: string; kind: "mhz"; hint?: string }
  // a dPMR ID: typed as it is dialled, sent to the radio as its 24 bits (0: empty)
  | { key: string; label: string; kind: "dpmr"; own?: boolean; hint?: string }
  | { key: string; label: string; kind: "text"; max: number; upper?: boolean; hint?: string };

const range = (from: number, to: number, label: (v: number) => string): Option[] =>
  Array.from({ length: to - from + 1 }, (_, i) => [from + i, label(from + i)]);

const TIMERS = ["off", "5 s", "10 s", "15 s", "20 s", "25 s", "30 s", "1 min", "2 min", "3 min", "4 min", "5 min", "15 min", "30 min", "45 min", "1 hour"];
const timers: Option[] = TIMERS.map((t, i) => [i, t]);
const ROGER = ["off", "classic", "single", "double", "chirp", "bloop", "Morse K", "sweep", "Moto MDC"];
const PERMIT = ["off", "beep", "double", "Motorola", "triple", "melody", "chime"];
const VOX_DELAYS = ["0.5 s", "1 s", "1.5 s", "2 s", "3 s"];
/** Voice scrambler codes 1 to 10: the BK4819 inversion frequency, Hz */
const SCRAMBLER_HZ = [2560, 2658, 2757, 2855, 2954, 3052, 3151, 3249, 3347, 3446];
/** The programmable keys' actions (enum p2Key in settings.h) */
const keyActions: Option[] = [
  "replay", "monitor", "reverse", "scan", "dual-watch", "power", "key lock", "spectrum", "nothing", "torch", "tg hold", "dual-watch a/b", "step size", "zones", "keep freq", "chan/vfo", "tetra finder", "tone scan", "skip in scan",
].map((n, i): Option => [i, n]);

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
      { key: "kpl", label: "keypad light", kind: "options", options: [[0, "auto (dims with the screen)"], [1, "full"], [2, "off"]] },
    ],
  },
  {
    title: "general",
    items: [
      { key: "call", label: "callsign", kind: "text", max: 9, upper: true },
      { key: "dsrpt", label: "D-STAR repeater", kind: "text", max: 8, upper: true, hint: "VE3YYZ B, empty: direct" },
      { key: "dsur", label: "D-STAR to", kind: "text", max: 8, upper: true, hint: "empty: CQCQCQ" },
      { key: "bmsg", label: "boot message", kind: "text", max: 16 },
      { key: "kfq", label: "mode change (vfo)", kind: "options", options: [[0, "each mode's own frequency"], [1, "keep the frequency"]] },
      { key: "lowbat", label: "low battery warning", kind: "number", min: 0, max: 50, hint: "%, 0: off" },
      { key: "mon", label: "M17 mode", kind: "on" },
      { key: "ton", label: "TETRA mode", kind: "on" },
      { key: "don", label: "DMR mode", kind: "on" },
      { key: "non", label: "NXDN mode", kind: "on" },
      { key: "pon", label: "P25 mode", kind: "on" },
      { key: "son", label: "D-STAR mode", kind: "on" },
      { key: "yon", label: "YSF mode", kind: "on" },
      { key: "ron", label: "dPMR mode", kind: "on" },
    ],
  },
  {
    title: "sound",
    items: [
      { key: "spk", label: "speaker boost", kind: "options", options: [[0, "1"], [1, "2"], [2, "3"]] },
      {
        key: "bsnd",
        label: "boot sound",
        kind: "options",
        options: ["motorola", "arpeggio", "data burst", "three beeps", "beep", "off"].map((n, i): Option => [i, n]),
      },
      { key: "kbeep", label: "key beep", kind: "on" },
      { key: "tp", label: "talk permit", kind: "options", options: PERMIT.map((p, i): Option => [i, p]) },
      { key: "rog", label: "roger beep", kind: "options", options: ROGER.map((r, i): Option => [i, r]) },
      { key: "scr", label: "scrambler", kind: "options", options: [[0, "off"], ...SCRAMBLER_HZ.map((h, i): Option => [i + 1, `${i + 1}: ${h} Hz`])] },
      { key: "vsc", label: "voice squelch", kind: "on" },
    ],
  },
  {
    title: "custom keys",
    items: [
      { key: "p1s", label: "p1 short", kind: "options", options: keyActions },
      { key: "p1l", label: "p1 long", kind: "options", options: keyActions },
      { key: "p2", label: "p2 short", kind: "options", options: keyActions },
      { key: "p2l", label: "p2 long", kind: "options", options: keyActions },
      { key: "rds", label: "red short", kind: "options", options: keyActions },
      { key: "rdl", label: "red long", kind: "options", options: keyActions },
      { key: "alock", label: "auto lock", kind: "number", min: 0, max: 255, hint: "seconds, 0: off" },
    ],
  },
  {
    title: "transmit",
    items: [
      { key: "txoff", label: "transmit", kind: "options", options: [[0, "on"], [1, "off, every mode"]] },
      { key: "bcl", label: "busy lockout", kind: "on" },
      {
        key: "micg",
        label: "mic gain",
        kind: "options",
        options: range(-4, 4, (v) => (v === 0 ? "normal" : `${v > 0 ? "+" : ""}${v * 3} dB`)),
      },
      { key: "vox", label: "VOX", kind: "options", options: vox },
      { key: "voxd", label: "VOX delay", kind: "options", options: voxDelay },
      {
        key: "txto",
        label: "TX timeout",
        kind: "options",
        options: ["off", "30 s", "1 min", "2 min", "3 min", "5 min"].map((n, i): Option => [i, n]),
      },
    ],
  },
  {
    title: "scan",
    items: [
      { key: "scanr", label: "scan resume", kind: "options", options: [[0, "carrier"], [1, "time"], [2, "stop"]] },
      { key: "scanall", label: "scan", kind: "options", options: [[0, "this mode"], [1, "all modes"]] },
      { key: "scanlo", label: "scan from", kind: "mhz", hint: "MHz, empty: the band's start" },
      { key: "scanhi", label: "scan to", kind: "mhz", hint: "MHz, empty: the band's end" },
      {
        key: "scanst",
        label: "scan step",
        kind: "options",
        options: [[0, "VFO step"], ...["1", "5", "6.25", "7.5", "10", "12.5", "15", "20", "25", "50", "100", "3.125", "8.33"].map((k, i): Option => [i + 1, `${k} kHz`])],
      },
      { key: "dw", label: "dual-watch", kind: "on" },
      { key: "dwf", label: "watch freq", kind: "mhz", hint: "MHz, empty: not set" },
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
      { key: "tfrq", label: "show freq (off: in vfo only, on: always)", kind: "on" },
      { key: "tcc", label: "cell country", kind: "on" },
      { key: "tcn", label: "cell network", kind: "options", options: [[0, "auto"], [1, "mnc only"], [2, "off"]] },
      { key: "tcl", label: "cell LA", kind: "on" },
      { key: "tauto", label: "auto find", kind: "on" },
      { key: "tspan", label: "find span (nearby and auto find)", kind: "options", options: [[1, "+-2 MHz"], [0, "+-5 MHz"], [2, "+-10 MHz"]] },
      { key: "thlo", label: "finder: scan range from", kind: "mhz", hint: "MHz, 18 to 600, empty: auto" },
      { key: "thhi", label: "finder: scan range to", kind: "mhz", hint: "MHz, 18 to 600, empty: auto" },
    ],
  },
  {
    title: "DMR",
    items: [
      { key: "slot", label: "RX timeslot", kind: "options", options: [[0, "both"], [1, "TS1"], [2, "TS2"]] },
      { key: "cc", label: "RX colour code", kind: "options", options: [[0, "any"], ...range(1, 16, (v) => String(v - 1))] },
      { key: "dsave", label: "save calls", kind: "on" },
      { key: "dtxcc", label: "TX colour code", kind: "options", options: [[0, "1 (built in)"], ...range(1, 16, (v) => String(v - 1))] },
      { key: "dtxts", label: "TX timeslot", kind: "options", options: [[0, "TS1"], [1, "TS2"]] },
      { key: "dtxtg", label: "talkgroup", kind: "number", min: 0, max: 16777215, hint: "0: the built-in one" },
      { key: "dtxid", label: "radio ID", kind: "number", min: 0, max: 16777215, hint: "0: the built-in one" },
    ],
  },
  {
    title: "NXDN",
    items: [
      { key: "nrate", label: "VFO rate", kind: "options", options: [[0, "NXDN48"], [1, "NXDN96"]] },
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
      { key: "ptxtg", label: "talkgroup", kind: "number", min: 0, max: 65535, hint: "0: the built-in one" },
      { key: "ptxid", label: "radio ID", kind: "number", min: 0, max: 16777215, hint: "0: the built-in one" },
      { key: "psave", label: "save calls", kind: "on" },
    ],
  },
  {
    title: "dPMR",
    items: [
      { key: "rcc", label: "channel code", kind: "options", options: [[0, "any"], ...range(1, 64, (v) => String(v - 1))] },
      { key: "rtxcc", label: "TX code", kind: "options", options: [[0, "auto (from the frequency)"], ...range(1, 64, (v) => String(v - 1))] },
      { key: "rtxto", label: "called ID", kind: "dpmr", hint: "123456*: a talkgroup, *******: everyone, empty: 000000*" },
      { key: "rtxid", label: "own ID", kind: "dpmr", own: true, hint: "seven digits, empty: 0000001" },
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
  if (s.kind === "mhz") return /^\d+$/.test(v) && Number(v) <= 999999999;
  if (s.kind === "dpmr") return /^\d+$/.test(v) && Number(v) <= 0xffffff;
  if (s.kind === "text") return v.length <= s.max && (s.key !== "call" || v.length > 0);
  return true;
}

/** Hz as the radio has it, to MHz as typed: 0 is empty */
function mhzText(hz: string) {
  if (hz === "" || hz === "0") return "";
  return (Number(hz) / 1e6).toFixed(6).replace(/0+$/, "").replace(/\.$/, "");
}

/** MHz as typed, to Hz for the radio: "" if it isn't a frequency */
function mhzToHz(text: string) {
  const t = text.trim();
  if (t === "") return "0";
  if (!/^\d{1,3}(\.\d{0,6})?$/.test(t)) return "";
  return String(Math.round(parseFloat(t) * 1e6));
}

/** A frequency box: keeps what's typed ("462.") while the radio gets Hz */
function MhzInput({
  hz,
  disabled,
  bad,
  className,
  onHz,
}: {
  hz: string;
  disabled: boolean;
  bad: boolean;
  className: string;
  onHz: (hz: string) => void;
}) {
  const [text, setText] = useState(() => mhzText(hz));
  return (
    <input
      value={text}
      disabled={disabled}
      inputMode="decimal"
      placeholder="—"
      onChange={(e) => {
        const t = e.target.value.replace(/[^\d.]/g, "");
        setText(t);
        onHz(mhzToHz(t));
      }}
      aria-invalid={bad || undefined}
      className={className}
    />
  );
}

/** A dPMR ID box: keeps what's typed while the radio gets the ID's 24 bits */
function DpmrInput({
  id,
  own,
  disabled,
  bad,
  className,
  onId,
}: {
  id: string;
  own?: boolean;
  disabled: boolean;
  bad: boolean;
  className: string;
  onId: (id: string) => void;
}) {
  const [text, setText] = useState(() => (Number(id) ? dpmrIdWord(Number(id)) : ""));
  return (
    <input
      value={text}
      disabled={disabled}
      maxLength={7}
      placeholder="—"
      onChange={(e) => {
        const t = e.target.value.toUpperCase().replace(/[^0-9A-F*#]/g, "");
        setText(t);
        // Not an ID: something valid() turns down
        onId(t === "" ? "0" : String(dpmrParseId(t, own) || "?"));
      }}
      aria-invalid={bad || undefined}
      className={className}
    />
  );
}

const ALL = GROUPS.flatMap((g) => g.items);
const byKey = new Map(ALL.map((s) => [s.key, s]));

/** Would the radio take this value? For one that comes from a file */
function takes(s: Setting, v: string) {
  if (s.kind === "options") return s.options.some(([o]) => String(o) === v);
  if (s.kind === "on") return v === "0" || v === "1";
  if (s.kind === "number") return /^\d+$/.test(v) && valid(s, v);
  if (s.kind === "text") return /^[\x20-\x7e]*$/.test(v) && valid(s, v);
  return valid(s, v);
}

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
  // A backup opened: what came of it, and how many were (the boxes that keep
  // what's typed start over with each)
  const [opened, setOpened] = useState<{ text: string; bad: boolean } | null>(null);
  const [loads, setLoads] = useState(0);
  const file = useRef<HTMLInputElement>(null);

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
    setOpened(null);
    setSent(changes);
    onSave(changes);
  };

  const download = () => {
    const known = Object.fromEntries(Object.entries(values).filter(([k]) => byKey.has(k)));
    const url = URL.createObjectURL(new Blob([writeBackup(known, new Date())], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `super62-settings-${new Date().toLocaleDateString("en-CA")}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const restore = async (f: File) => {
    const back = readBackup(f.size > 100_000 ? "" : await f.text());
    if (!back) {
      setOpened({ text: `${f.name} isn't a settings backup from this page.`, bad: true });
      return;
    }
    const next: Record<string, string> = {};
    const left: string[] = [];
    for (const [k, v] of Object.entries(back)) {
      const s = byKey.get(k);
      if (!s || !(k in values) || !takes(s, v)) left.push(s?.label ?? k);
      else if (values[k] !== v) next[k] = v;
    }
    const n = Object.keys(next).length;
    setSent(null);
    setDraft(next);
    setLoads(loads + 1);
    setOpened({
      text:
        (n ? `${n} ${n === 1 ? "setting differs" : "settings differ"} from the radio: look them over, then save.` : "the radio already has these settings.") +
        (left.length ? ` left out, not for this radio: ${left.join(", ")}.` : ""),
      bad: false,
    });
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
    if (s.kind === "mhz")
      return (
        // remounted when the radio's value changes, to show it
        <MhzInput
          key={`${loads} ${values[s.key]}`}
          hz={value}
          disabled={busy}
          bad={bad}
          onHz={(hz) => edit(s.key, hz)}
          className={cn(INPUT, "font-mono aria-invalid:border-destructive aria-invalid:ring-2 aria-invalid:ring-destructive/20")}
        />
      );
    if (s.kind === "dpmr")
      return (
        <DpmrInput
          key={`${loads} ${values[s.key]}`}
          id={value}
          own={s.own}
          disabled={busy}
          bad={bad}
          onId={(id) => edit(s.key, id)}
          className={cn(INPUT, "font-mono aria-invalid:border-destructive aria-invalid:ring-2 aria-invalid:ring-destructive/20")}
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
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" onClick={download} className="h-9 cursor-pointer px-4 text-sm">
          download a backup
        </Button>
        <Button variant="outline" disabled={saving} onClick={() => file.current?.click()} className="h-9 cursor-pointer px-4 text-sm">
          open a backup
        </Button>
        <input
          ref={file}
          type="file"
          accept=".json,application/json"
          aria-label="settings backup"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void restore(f);
          }}
        />
        <span className="text-xs text-muted-foreground">settings only: channels are in the channel list.</span>
      </div>
      {opened && (
        <p role="status" className={cn("rounded-lg px-4 py-2 ring-1", opened.bad ? "bg-red-500/10 text-red-200 ring-red-500/40" : "bg-sky-500/10 text-sky-200 ring-sky-500/40")}>
          {opened.text}
        </p>
      )}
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
                    {s.kind !== "options" && s.kind !== "on" && s.hint && <span className="ml-2 text-xs text-muted-foreground/60">{s.hint}</span>}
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
            <Button variant="outline" disabled={saving} onClick={() => { setDraft({}); setOpened(null); setLoads(loads + 1); }} className="h-9 cursor-pointer px-4 text-sm">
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
