"use client";

import { memo, useState, type DragEvent, type KeyboardEvent, type ReactNode } from "react";
import { ChevronDown, GripVertical, KeyRound, Pencil } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatMhz, parseMhz, parseTone, toneName, type Channel, type Mode, type PrivacyKey } from "@/lib/c62/chlistModel";
import { TX_SPLIT, txOf, withTransmit, withTx, type Tab } from "./C62ChannelOps";
import {
  MODE_COLOUR,
  MODE_ORDER,
  asciiName,
  channelErrors,
  dpmrText,
  intOrNone,
  keysFor,
  modeName,
  nacText,
  p25PairError,
  parseDpmr,
  parseNac,
  plain,
  summary,
  zoneName,
} from "./C62ChannelParts";

/* One line of the channel table, its cells edited in place */

type ColKey =
  | "mode" | "rx" | "tx" | "details" | "zone" | "width" | "rxTone" | "txTone" | "transmit" | "dmrCc" | "dmrRs" | "dmrTs"
  | "key" | "nac" | "p25Tg" | "p25Id" | "rate" | "trunk" | "dpmrCc" | "dpmrTo";
export type Col = { key: ColKey; label: string; /** px; none: a share of what is left */ width?: number; title?: string };

const MODE: Col = { key: "mode", label: "mode", width: 82 };
const RX: Col = { key: "rx", label: "rx MHz", width: 96 };
const TX: Col = { key: "tx", label: "tx MHz", width: 96, title: "empty: receive only. = for simplex, +5 or -0.6 for a shift" };
const TRANSMIT: Col = { key: "transmit", label: "transmit", width: 88, title: "on the receive frequency" };
const ZONE: Col = { key: "zone", label: "zone", width: 112 };

/** Each tab's columns, after the name */
export const COLUMNS: Record<Tab, Col[]> = {
  all: [MODE, RX, TX, { key: "details", label: "details" }, ZONE],
  FM: [RX, TX, { key: "width", label: "bandwidth", width: 92 }, { key: "rxTone", label: "rx tone", width: 80 }, { key: "txTone", label: "tx tone", width: 80 }, ZONE],
  DMR: [
    RX,
    TRANSMIT,
    { key: "dmrCc", label: "colour", width: 78, title: "colour code" },
    { key: "dmrRs", label: "rx slot", width: 78 },
    { key: "dmrTs", label: "tx slot", width: 78 },
    { key: "key", label: "key", width: 100, title: "enhanced privacy key, hex" },
    ZONE,
  ],
  P25: [RX, TX, { key: "nac", label: "NAC", width: 60, title: "hex; empty: the one heard, else 293" }, { key: "p25Tg", label: "talkgroup", width: 84 }, { key: "p25Id", label: "radio ID", width: 88 }, ZONE],
  NXDN: [RX, TRANSMIT, { key: "rate", label: "rate", width: 92 }, { key: "trunk", label: "trunked", width: 92, title: "its part in a trunked system" }, ZONE],
  DPMR: [RX, TX, { key: "dpmrCc", label: "code", width: 78, title: "channel code" }, { key: "dpmrTo", label: "called ID", width: 92 }, ZONE],
  YSF: [RX, TX, ZONE],
  DSTAR: [RX, TRANSMIT, ZONE],
  M17: [RX, ZONE],
  TETRA: [RX, ZONE],
};

/** Whether a column says anything about a channel; if not its cell is hatched */
function applies(c: Channel, key: ColKey): boolean {
  switch (key) {
    case "tx":
      return c.mode === "FM" ? !c.am : c.mode !== "M17" && c.mode !== "TETRA" && !(c.mode === "NXDN" && c.trunk);
    case "transmit":
      return !(c.mode === "NXDN" && c.trunk);
    case "rxTone":
      return !c.am;
    case "txTone":
      return !c.am && c.tx > 0;
    case "dmrTs":
    case "p25Tg":
    case "p25Id":
    case "dpmrTo":
      return c.dmrTx;
    default:
      return true;
  }
}

const HATCH = {
  backgroundImage: "repeating-linear-gradient(135deg, transparent 0 5px, color-mix(in oklab, var(--foreground) 9%, transparent) 5px 6px)",
};
/* Quiet until hovered or focused */
const CELL =
  "h-7 w-full min-w-0 rounded border border-transparent bg-transparent px-1.5 text-[13px] text-foreground outline-none transition-colors placeholder:text-muted-foreground/50 hover:border-input focus-visible:border-ring focus-visible:bg-background focus-visible:ring-2 focus-visible:ring-ring/30";
const BAD = "border-red-500/60 bg-red-500/10 text-red-300 placeholder:text-red-300/60";

/** The same column's cell in the next row (or the one before) that has it */
function step(el: HTMLElement, way: 1 | -1): boolean {
  let row = el.closest("tr");
  while (row) {
    row = (way === 1 ? row.nextElementSibling : row.previousElementSibling) as HTMLTableRowElement | null;
    const to = row?.querySelector<HTMLElement>(`[data-col="${el.dataset.col}"]`);
    if (to) {
      to.focus();
      if (to instanceof HTMLInputElement && to.type !== "checkbox") to.select();
      return true;
    }
  }
  return false;
}

/** A cell typed in. The text is kept here until enter, tab or a click
 *  elsewhere takes it, so half a frequency is never a channel's. */
function TextCell<T>({
  col,
  label,
  value,
  format,
  parse,
  onCommit,
  placeholder,
  error,
  wrong = "doesn't read",
  title,
  list,
  mono = true,
}: {
  col: string;
  label: string;
  value: T;
  format: (v: T) => string;
  /** null: it doesn't read */
  parse: (s: string) => T | null;
  onCommit: (v: T) => void;
  placeholder?: string;
  error?: string;
  /** What to say of text that doesn't read */
  wrong?: string;
  title?: string;
  list?: string;
  mono?: boolean;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const unread = draft !== null && parse(draft) === null;
  const take = () => {
    if (draft === null) return;
    const v = parse(draft);
    if (v !== null && format(v) !== format(value)) onCommit(v);
    setDraft(null);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    const el = e.currentTarget;
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Enter") {
      e.preventDefault();
      // Leaving the cell takes the text; the last row has nowhere to go
      if (!unread && !step(el, e.shiftKey ? -1 : 1)) take();
    } else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && !list && !unread) {
      e.preventDefault();
      step(el, e.key === "ArrowUp" ? -1 : 1);
    } else if (e.key === "Escape" && draft !== null) {
      e.preventDefault();
      setDraft(null);
    } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z" && draft !== null) {
      // What is being typed goes first, then the undo steps
      e.preventDefault();
      e.stopPropagation();
      setDraft(null);
    }
  };
  const problem = unread ? wrong : draft === null ? error : undefined;
  return (
    <input
      data-col={col}
      aria-label={label}
      aria-invalid={problem ? true : undefined}
      title={problem ?? title}
      list={list}
      spellCheck={false}
      autoComplete="off"
      value={draft ?? format(value)}
      placeholder={placeholder}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={take}
      onKeyDown={onKeyDown}
      className={cn(CELL, mono && "font-mono text-xs", problem && BAD)}
    />
  );
}

function SelectCell({
  col,
  label,
  value,
  options,
  onChange,
  className,
}: {
  col: string;
  label: string;
  value: string;
  options: [string, string][];
  onChange: (v: string) => void;
  className?: string;
}) {
  return (
    <span className="relative block">
      <select
        data-col={col}
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          e.preventDefault();
          step(e.currentTarget, e.shiftKey ? -1 : 1);
        }}
        className={cn(CELL, "cursor-pointer appearance-none truncate pr-4 text-xs [&>option]:bg-background [&>option]:text-foreground", value === "" && "text-muted-foreground/60", className)}
      >
        {options.map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute top-1/2 right-1 size-3 -translate-y-1/2 opacity-30 group-hover:opacity-70" />
    </span>
  );
}

const codes = (n: number): [string, string][] => [["", "settings"], ...Array.from({ length: n }, (_, i): [string, string] => [String(i), `CC ${i}`])];
const DMR_CODES = codes(16);
const DPMR_CODES = codes(64);
const MODE_OPTIONS = MODE_ORDER.map((m): [string, string] => [m, modeName(m)]);
const RX_SLOTS: [string, string][] = [["", "settings"], ["1", "TS1"], ["2", "TS2"], ["3", "both"]];
const TX_SLOTS: [string, string][] = [["", "settings"], ["1", "TS1"], ["2", "TS2"]];
const optional = (v: string) => (v === "" ? undefined : Number(v));

/** A transmit frequency as typed: MHz, = for the receive one, or a shift from it */
const parseTx = (rx: number) => (s: string) => {
  const t = s.trim();
  if (!t) return 0;
  if (t === "=" || t.toLowerCase() === "simplex") return rx || null;
  const shift = /^([+\-−])\s*(.+)$/.exec(t);
  if (!shift) return parseMhz(t);
  const by = parseMhz(shift[2].replace(/^\./, "0."));
  if (by === null || !rx) return null;
  const hz = shift[1] === "+" ? rx + by : rx - by;
  return hz > 0 ? hz : null;
};

/** What a row can ask for. One object for as long as the table lives, so that
 *  typing in a row doesn't draw the others again. */
export type RowApi = {
  edit: (id: number, v: Partial<Channel>) => void;
  setMode: (id: number, m: Mode) => void;
  focus: (id: number) => void;
  tick: (id: number, range: boolean) => void;
  open: (id: number) => void;
  dragStart: (id: number) => void;
  dragOver: (id: number) => void;
  drop: () => void;
  dragEnd: () => void;
};

export const ChannelRow = memo(function ChannelRow({
  id,
  c,
  number,
  cols,
  keys,
  ticked,
  current,
  editing,
  canDrag,
  mark,
  api,
}: {
  id: number;
  c: Channel;
  /** As the radio shows it: D3 */
  number: string;
  cols: Col[];
  keys: PrivacyKey[];
  ticked: boolean;
  /** The row the toolbar acts on when none is ticked */
  current: boolean;
  /** Its details are open */
  editing: boolean;
  canDrag: boolean;
  /** Where a dragged row would land */
  mark: "above" | "below" | null;
  api: RowApi;
}) {
  const errs = channelErrors(c);
  const keyed = keysFor(c, keys).length > 0;
  const who = c.name || number;
  const set = (v: Partial<Channel>) => api.edit(id, v);

  const cell = (key: ColKey): ReactNode => {
    const label = (what: string) => `${what}, ${who}`;
    switch (key) {
      case "mode":
        return <SelectCell col={key} label={label("mode")} value={c.mode} options={MODE_OPTIONS} onChange={(m) => api.setMode(id, m as Mode)} className={cn("h-6 font-mono text-[11px]", MODE_COLOUR[c.mode])} />;
      case "rx":
        return (
          <TextCell
            col={key}
            label={label("receive MHz")}
            value={c.rx}
            format={formatMhz}
            parse={(s) => (s.trim() ? parseMhz(s) : 0)}
            // A simplex FM channel stays one
            onCommit={(rx) => set(c.mode === "FM" && c.tx && c.tx === c.rx && rx ? { rx, tx: rx } : { rx })}
            placeholder="MHz"
            error={errs.rx}
            wrong="not a frequency in MHz"
          />
        );
      case "tx":
        return TX_SPLIT.includes(c.mode) ? (
          <TextCell
            col={key}
            label={label("transmit MHz")}
            value={txOf(c)}
            format={formatMhz}
            parse={parseTx(c.rx)}
            onCommit={(hz) => set(withTx(c, hz))}
            placeholder="rx only"
            error={errs.tx}
            wrong="MHz, = for simplex, or a shift such as +5"
            title="empty: receive only. = for simplex, +5 or -0.6 for a shift"
          />
        ) : (
          transmit(label("transmit"))
        );
      case "transmit":
        return transmit(label("transmit"));
      case "details": {
        const text = summary(c);
        return (
          <span className="block truncate px-1.5 text-xs text-muted-foreground" title={text || undefined}>
            {text}
          </span>
        );
      }
      case "zone":
        return <TextCell col={key} label={label("zone")} value={c.zone ?? ""} format={String} parse={(s) => zoneName(s).trim()} onCommit={(z) => set({ zone: z || undefined })} placeholder="–" list="c62-zones" mono={false} />;
      case "width":
        return (
          <SelectCell
            col={key}
            label={label("bandwidth")}
            value={c.am ? "am" : String(c.width)}
            options={[["25000", "wide"], ["12500", "narrow"], ["am", "am, rx only"]]}
            onChange={(v) => set(withWidth(v))}
          />
        );
      case "rxTone":
      case "txTone":
        return (
          <TextCell
            col={key}
            label={label(key === "rxTone" ? "receive tone" : "transmit tone")}
            value={c[key]}
            format={toneName}
            parse={parseTone}
            onCommit={(v) => set({ [key]: v })}
            placeholder="none"
            wrong="CTCSS in Hz (103.5) or DCS (D023N, D023I)"
            list="c62-tones"
          />
        );
      case "dmrCc":
      case "dpmrCc":
        return <SelectCell col={key} label={label(key === "dmrCc" ? "colour code" : "channel code")} value={String(c[key] ?? "")} options={key === "dmrCc" ? DMR_CODES : DPMR_CODES} onChange={(v) => set({ [key]: optional(v) })} />;
      case "dmrRs":
        return <SelectCell col={key} label={label("receive timeslot")} value={String(c.dmrRs ?? "")} options={RX_SLOTS} onChange={(v) => set({ dmrRs: optional(v) })} />;
      case "dmrTs":
        return <SelectCell col={key} label={label("transmit timeslot")} value={String(c.dmrTs ?? "")} options={TX_SLOTS} onChange={(v) => set({ dmrTs: optional(v) })} />;
      case "key":
        return (
          <TextCell
            col={key}
            label={label("enhanced privacy key")}
            value={c.key}
            format={String}
            parse={(s) => (/^[0-9a-f]{0,10}$/i.test(s.trim()) ? s.trim() : null)}
            onCommit={(k) => set({ key: k })}
            placeholder="none"
            error={errs.key}
            wrong="1 to 10 hex digits"
          />
        );
      case "nac":
        return <TextCell col={key} label={label("NAC")} value={c.p25Nac} format={nacText} parse={parseNac} onCommit={(v) => set({ p25Nac: v })} placeholder="any" wrong="hex, up to FFE" />;
      case "p25Tg":
        return <TextCell col={key} label={label("talkgroup")} value={c.p25Tg ?? 0} format={plain} parse={intOrNone(65535)} onCommit={(v) => set({ p25Tg: v })} placeholder="settings" error={p25PairError(c, "p25Tg")} wrong="up to 65535" />;
      case "p25Id":
        return <TextCell col={key} label={label("radio ID")} value={c.p25Id ?? 0} format={plain} parse={intOrNone(16777215)} onCommit={(v) => set({ p25Id: v })} placeholder="settings" error={p25PairError(c, "p25Id")} wrong="up to 16777215" />;
      case "rate":
        return <SelectCell col={key} label={label("rate")} value={c.nxdn96 ? "96" : "48"} options={[["48", "NXDN48"], ["96", "NXDN96"]]} onChange={(v) => set({ nxdn96: v === "96" || undefined })} />;
      case "trunk":
        return (
          <SelectCell
            col={key}
            label={label("part in a trunked system")}
            value={c.trunk}
            options={[["", "no"], ["CC", "control"], ["TRUNK", "traffic"]]}
            onChange={(v) => set({ trunk: v as Channel["trunk"], ...(v ? { dmrTx: false } : {}) })}
          />
        );
      case "dpmrTo":
        return <TextCell col={key} label={label("called ID")} value={c.dpmrTo ?? 0} format={dpmrText} parse={parseDpmr} onCommit={(v) => set({ dpmrTo: v })} placeholder="settings" wrong="seven digits, * at the end for a talkgroup" />;
    }
  };

  const transmit = (label: string) => (
    <label className="flex h-7 cursor-pointer items-center gap-1.5 px-1.5 text-xs text-muted-foreground">
      <input
        type="checkbox"
        data-col="transmit"
        aria-label={label}
        checked={c.dmrTx}
        onChange={(e) => set(withTransmit(c, e.target.checked))}
        className="cursor-pointer accent-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
      />
      {c.dmrTx ? "simplex" : "rx only"}
    </label>
  );

  return (
    <tr
      data-id={id}
      data-current={current || undefined}
      onFocus={() => api.focus(id)}
      onMouseDown={(e) => {
        // A shift-click ticks a run of rows: it shouldn't select their text
        if (e.shiftKey && e.target !== document.activeElement) e.preventDefault();
      }}
      onClick={(e) => {
        const el = e.target as HTMLElement;
        if (el.closest("button, label, input[type=checkbox]")) return;
        if (e.shiftKey && el !== document.activeElement) api.tick(id, true);
        else api.focus(id);
      }}
      onDragOver={(e) => {
        if (!canDrag) return;
        e.preventDefault();
        api.dragOver(id);
      }}
      onDrop={(e) => {
        e.preventDefault();
        api.drop();
      }}
      // Solid colours: the name's cell stays put over the others as they scroll
      className={cn(
        "group bg-background",
        ticked ? "bg-[color-mix(in_oklab,var(--color-sky-500)_12%,var(--background))]" : current ? "bg-muted" : "hover:bg-[color-mix(in_oklab,var(--muted)_50%,var(--background))]",
        mark === "above" && "[&>td]:shadow-[inset_0_2px_0_var(--color-sky-400)]",
        mark === "below" && "[&>td]:shadow-[inset_0_-2px_0_var(--color-sky-400)]",
      )}
    >
      <td className="pl-2.5">
        <input
          type="checkbox"
          checked={ticked}
          onChange={(e) => api.tick(id, (e.nativeEvent as MouseEvent).shiftKey)}
          aria-label={`select ${who}`}
          className="block cursor-pointer accent-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
        />
      </td>
      <td>
        <button
          type="button"
          onClick={() => api.open(id)}
          aria-label={`edit ${who}`}
          aria-pressed={editing}
          title="every detail"
          className={cn(
            "flex size-6 cursor-pointer items-center justify-center rounded outline-none hover:bg-foreground/10 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60",
            editing ? "text-sky-300" : "text-muted-foreground",
          )}
        >
          <Pencil className="size-3.5" />
        </button>
      </td>
      <td className="cursor-default whitespace-nowrap select-none" onDoubleClick={() => !editing && api.open(id)}>
        <span className="flex items-center font-mono text-xs text-muted-foreground">
          {canDrag && (
            <span
              draggable
              title="drag to reorder"
              onDragStart={(e: DragEvent<HTMLElement>) => {
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", who);
                const row = e.currentTarget.closest("tr");
                if (row) e.dataTransfer.setDragImage(row, 60, 14);
                api.dragStart(id);
              }}
              onDragEnd={() => api.dragEnd()}
              className="-ml-0.5 cursor-grab py-1.5 opacity-40 group-hover:opacity-100"
            >
              <GripVertical className="size-3.5" />
            </span>
          )}
          {number}
        </span>
      </td>
      <td className="sticky left-0 z-10 bg-inherit px-0.5">
        <span className="flex items-center gap-1">
          <TextCell
            col="name"
            label={`name, ${number}`}
            value={c.name}
            format={String}
            parse={asciiName}
            onCommit={(name) => set({ name })}
            placeholder="no name"
            title={c.name.length > 12 ? `the radio shows the first 12 characters (${c.name.length})` : undefined}
            mono={false}
          />
          {keyed && (
            <span title="a key serves this channel" className="shrink-0 pr-1 text-amber-300">
              <KeyRound className="size-3" aria-label="has a key" />
            </span>
          )}
        </span>
      </td>
      {cols.map(({ key }) =>
        applies(c, key) ? (
          <td key={key} className="px-0.5" onDoubleClick={key === "details" && !editing ? () => api.open(id) : undefined}>
            {cell(key)}
          </td>
        ) : (
          <td key={key} style={HATCH} title="doesn't apply to this channel">
            <span className="sr-only">doesn&apos;t apply</span>
          </td>
        ),
      )}
    </tr>
  );
});

/** Bandwidth as picked: 25000, 12500 or am, which only receives */
export function withWidth(v: string): Partial<Channel> {
  return v === "am" ? { am: true, width: 25000, tx: 0, rxTone: "", txTone: "" } : { am: undefined, width: Number(v) as 12500 | 25000 };
}
