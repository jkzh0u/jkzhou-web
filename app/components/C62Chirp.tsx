"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { buildChannelList } from "@/lib/c62/chlist";
import { parseChirp, rowsText, type ChirpNote } from "@/lib/c62/chirpCsv";
import { formatMhz, withZones, writeList, type ChannelList } from "@/lib/c62/chlistModel";
import { BTN, Segmented } from "./C62Ui";
import { importRows, type Doc } from "./C62ChannelOps";
import { INPUT, ModeBadge, summary, zoneName } from "./C62ChannelParts";

/* A CHIRP CSV file opened: what it would add, what it can't, and where the
   channels go. Nothing is in the list before "add". */

export type ChirpFile = { name: string; text: string; nonce: number };

/** Channels the radio's own editor holds (openrtx core/chlist_edit.h) */
const RADIO_EDIT_MAX = 512;
/** Channels shown before adding them */
const SHOWN = 8;

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

const buildError = (list: ChannelList) => {
  try {
    buildChannelList(writeList(list), true);
    return "";
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
};

export default function C62Chirp({
  file,
  doc,
  zones,
  onAdd,
  onClose,
}: {
  file: ChirpFile;
  doc: Doc;
  /** The zones there are, to pick from */
  zones: string[];
  onAdd: (rows: ReturnType<typeof importRows>) => void;
  onClose: () => void;
}) {
  const [replace, setReplace] = useState(false);
  const [zone, setZone] = useState("");
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    // In braces: newer browsers return a promise here
    box.current?.scrollIntoView({ block: "nearest" });
  }, []);

  const read = useMemo(() => parseChirp(file.text), [file.text]);
  const found = read.channels.length;
  const there = doc.list.channels.filter((c) => c.mode === "FM").length;
  const name = zone.trim();
  const { rows, error } = useMemo(() => {
    const rows = importRows(doc, name ? read.channels.map((c) => withZones(c, [name])) : read.channels, replace);
    // What stops the list from building, unless it didn't before either
    const why = buildError({ ...doc.list, channels: rows.channels });
    return { rows, error: why && !buildError(doc.list) ? why : "" };
  }, [doc, read, name, replace]);
  const total = rows.channels.length;

  return (
    <section ref={box} data-own-undo aria-label="chirp import" className="scroll-mt-4 space-y-3 rounded-md border bg-muted/20 px-4 py-3 text-sm">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1" aria-live="polite">
          <p className="break-words text-foreground">
            {file.name}: {read.error || `${count(found, "channel")} to add${read.skipped.length ? `, ${count(read.skipped.reduce((n, s) => n + s.rows.length, 0), "row")} skipped` : ""}`}
          </p>
          {!read.error && <p className="mt-0.5 text-xs text-muted-foreground">row 1 is the headings. tuning steps aren&apos;t kept: a channel has none.</p>}
        </div>
        <button type="button" aria-label="close" title="close" onClick={onClose} className="cursor-pointer rounded p-1 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60">
          <X className="size-4" />
        </button>
      </div>

      {found > 0 && (
        <ul className="space-y-1 text-xs">
          {read.channels.slice(0, SHOWN).map((c) => (
            <li key={c.uid} className="flex min-w-0 items-center gap-2">
              <ModeBadge mode={c.mode} />
              <span className="min-w-0 truncate text-foreground">{c.name || "no name"}</span>
              <span className="shrink-0 font-mono text-muted-foreground">{formatMhz(c.rx)}</span>
              <span className="min-w-0 truncate text-muted-foreground">{summary(c)}</span>
            </li>
          ))}
          {found > SHOWN && <li className="text-muted-foreground">and {found - SHOWN} more</li>}
        </ul>
      )}

      <Notes title="skipped" notes={read.skipped} className="text-red-300" />
      <Notes title="not quite as in the file" notes={read.changed} className="text-amber-300" />

      {found > 0 && (
        <>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {there > 0 && (
              <Segmented
                label="where the channels go"
                value={replace ? "replace" : "end"}
                options={[
                  ["end", "add to the end"],
                  ["replace", `replace the ${there} FM`],
                ]}
                onChange={(v) => setReplace(v === "replace")}
              />
            )}
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              zone
              <input value={zone} onChange={(e) => setZone(zoneName(e.target.value))} list={zones.length ? "c62-zones" : undefined} placeholder="none" className={cn(INPUT, "w-36")} />
            </label>
          </div>
          {error && <p className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">this doesn&apos;t fit: {error}</p>}
          {!error && total > RADIO_EDIT_MAX && <p className="text-xs text-amber-300">{total} channels in all. the radio plays them, but its own programming menu only edits lists of up to {RADIO_EDIT_MAX}.</p>}
          <button type="button" className={BTN} disabled={!!error} onClick={() => onAdd(rows)}>
            {replace && there ? `replace ${there} with ${found}` : `add ${count(found, "channel")}`}
          </button>
        </>
      )}
    </section>
  );
}

function Notes({ title, notes, className }: { title: string; notes: ChirpNote[]; className: string }) {
  if (!notes.length) return null;
  return (
    <div className="text-xs">
      <p className={className}>
        {title} ({notes.length})
      </p>
      <ul className="mt-1 max-h-80 space-y-0.5 overflow-y-auto text-muted-foreground">
        {notes.map((n) => (
          <li key={n.text} className="break-words">
            <span className="text-foreground">{rowsText(n.rows)}</span>: {n.text}
          </li>
        ))}
      </ul>
    </div>
  );
}
