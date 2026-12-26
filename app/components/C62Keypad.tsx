"use client";

import { useRef, type ReactNode } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from "lucide-react";
import { cn } from "@/lib/utils";

// The radio's keys, pressed from the page ("@k", pclink_c62.h): a click is a
// short press, a click held for 2/3 s a long one, as on the radio. The star
// and hash keys, and the red key, are named by what they do in each mode
// (Super62 manual: the keys, and each mode's page).

/** One key: what it sends, its label, and what holding it does */
type Key = { send: string; label: ReactNode; hold?: string; long?: boolean; tone?: "green" | "red" };

const HOLD_MS = 650;

const RED: Record<string, Key> = {
  F: { send: "red", label: "VFO / channels", tone: "red" },
  T: { send: "red", label: "best signal", hold: "VFO / channels", tone: "red" },
  D: { send: "red", label: "stop call", tone: "red" },
  N: { send: "red", label: "stop call", tone: "red" },
  M: { send: "red", label: "back", tone: "red" },
};

const STAR: Record<string, Key> = {
  F: { send: "star", label: "*" },
  T: { send: "star", label: "◀ filter", hold: "line 1" },
  D: { send: "star", label: "colour code" },
  N: { send: "star", label: "*" },
  M: { send: "star", label: "*" },
};

const HASH: Record<string, Key> = {
  F: { send: "hash", label: "#", hold: "1750 Hz in TX" },
  T: { send: "hash", label: "filter ▶", hold: "hold TG" },
  D: { send: "hash", label: "timeslot" },
  N: { send: "hash", label: "#" },
  M: { send: "hash", label: "destination" },
};

/** What holding a number does: the shortcuts (side key + number) */
const NUMBER_HOLD: Record<string, string> = {
  "5": "mode",
  "6": "power",
  "7": "dimmer",
  "8": "brighter",
  "9": "lock",
};
const FM_HOLD: Record<string, string> = { "1": "tone on/off", "2": "tone −", "3": "tone +", "4": "12.5 / 25k" };
const ZERO_HOLD: Record<string, string> = { F: "scan", T: "best signal", M: "scan", D: "", N: "" };

/** Named actions, each a key or a long press */
function actions(mode: string): Key[] {
  const common: Key[] = [
    { send: "0", label: "call history" },
    { send: "p2", label: "replay" },
    { send: "p2", label: "stop replay", long: true },
    { send: "p1", label: "torch" },
  ];
  const byMode: Record<string, Key[]> = {
    F: [
      { send: "0", label: "scan", long: true },
      { send: "side+0", label: "spectrum" },
      { send: "star", label: "fast copy", long: true },
      { send: "red", label: "VFO / channels" },
    ],
    T: [
      { send: "0", label: "best signal now", long: true },
      { send: "hash", label: "hold talkgroup", long: true },
      { send: "star", label: "line 1: call / signal", long: true },
      { send: "red", label: "VFO / channels", long: true },
    ],
    D: [
      { send: "hash", label: "timeslot filter" },
      { send: "star", label: "colour code filter" },
    ],
    M: [{ send: "hash", label: "set destination" }],
    N: [{ send: "hash", label: "strongest channel" }],
  };
  return [...common, ...(byMode[mode] ?? []), { send: "9", label: "lock keys", long: true }];
}

/** The RT-950 Pro's other actions: no replay or torch, and no transmitting */
function rt950Actions(mode: string): Key[] {
  return actions(mode).filter((a) => a.send !== "p1" && a.send !== "p2");
}

export default function C62Keypad({
  rt950,
  mode,
  enabled,
  onPress,
}: {
  /** Its keys, not the C62's */
  rt950?: boolean;
  mode: string;
  enabled: boolean;
  onPress: (keys: string, long: boolean) => void;
}) {
  const downAt = useRef(0);

  const keyButton = (k: Key, className = "", children?: ReactNode) => (
    <button
      type="button"
      disabled={!enabled}
      onPointerDown={() => (downAt.current = Date.now())}
      onClick={() => {
        // Held: a long press; a keyboard click has no pointer down
        const held = downAt.current && Date.now() - downAt.current >= HOLD_MS;
        downAt.current = 0;
        onPress(k.send, k.long || !!held);
      }}
      title={k.hold ? `hold: ${k.hold}` : undefined}
      className={cn(
        "flex min-h-11 cursor-pointer flex-col items-center justify-center rounded-md border bg-transparent px-1.5 py-1 text-sm shadow-sm transition-colors select-none hover:bg-muted active:translate-y-px active:bg-muted disabled:cursor-not-allowed disabled:opacity-40",
        k.tone === "green" && "border-emerald-600/50 text-emerald-300",
        k.tone === "red" && "border-red-600/50 text-red-300",
        className,
      )}
    >
      {children ?? <span className="leading-tight">{k.label}</span>}
    </button>
  );

  const m = RED[mode] ? mode : "F";
  const numberKey = (d: string) => {
    const hold = (mode === "F" && FM_HOLD[d]) || NUMBER_HOLD[d] || (d === "0" ? ZERO_HOLD[m] : "");
    return keyButton(
      { send: d, label: d, hold: hold || undefined },
      "",
      <span className="font-mono text-base leading-tight">{d}</span>,
    );
  };

  return (
    <div className="space-y-3">
      {rt950 ? (
        <>
          <div className="grid grid-cols-4 gap-2">
            {keyButton({ send: "kl", label: "◀ knob" })}
            {keyButton({ send: "kr", label: "knob ▶" })}
            {keyButton({ send: "side", label: "side 1" })}
            {keyButton({ send: "p2", label: "side 2" })}
          </div>
          <div className="grid grid-cols-4 gap-2">
            {keyButton({ send: "green", label: "menu", tone: "green" })}
            {keyButton({ send: "up", label: "up" }, "", <ChevronUp className="size-4" aria-label="up" />)}
            {keyButton({ send: "down", label: "down" }, "", <ChevronDown className="size-4" aria-label="down" />)}
            {keyButton({ ...RED[m], label: "back · V/M" })}
            {keyButton({ send: "p1", label: "A/B/C" }, "col-span-2")}
            {keyButton({ send: "left", label: "left" }, "", <ChevronLeft className="size-4" aria-label="left" />)}
            {keyButton({ send: "right", label: "right" }, "", <ChevronRight className="size-4" aria-label="right" />)}
          </div>
        </>
      ) : (
        <div className="grid grid-cols-3 gap-2">
          {keyButton({ send: "green", label: "menu · ok", tone: "green" })}
          {keyButton({ send: "up", label: "up" }, "", <ChevronUp className="size-4" aria-label="up" />)}
          {keyButton(RED[m])}
          {keyButton({ send: "p1", label: "torch" })}
          {keyButton({ send: "down", label: "down" }, "", <ChevronDown className="size-4" aria-label="down" />)}
          {keyButton({ send: "p2", label: "replay", hold: "stop" })}
        </div>
      )}
      <div className="grid grid-cols-3 gap-2">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
          <div key={d} className="contents">
            {numberKey(d)}
          </div>
        ))}
        {keyButton(STAR[m])}
        {numberKey("0")}
        {keyButton(HASH[m])}
      </div>
      <div>
        <p className="mb-2 text-xs font-medium text-muted-foreground">actions</p>
        <div className="flex flex-wrap gap-1.5">
          {(rt950 ? rt950Actions(m) : actions(m)).map((a) => (
            <button
              key={`${a.send}-${a.long ? "l" : "s"}-${a.label}`}
              type="button"
              disabled={!enabled}
              onClick={() => onPress(a.send, !!a.long)}
              className="h-8 cursor-pointer rounded-md border bg-transparent px-3 text-xs shadow-sm transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40"
            >
              {a.label}
            </button>
          ))}
        </div>
      </div>
      {!enabled && (
        <p className="text-xs text-muted-foreground">the keys need a Super62 build that takes commands from the computer.</p>
      )}
    </div>
  );
}
