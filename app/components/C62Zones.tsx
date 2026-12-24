"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { BTN } from "./C62Ui";
import { FIELD, LINK, Panel, SMALL_BUTTON, SearchBox, cleanZone } from "./C62ListFields";
import { formatMhz, type Channel, type ChannelList } from "@/lib/c62/chlistModel";

/* The zones: a name on each channel. Their order is that of their first
   channels. The channels of a zone needn't follow each other: the list's
   builder adds to a zone named again (chlist.ts), so nothing is moved when a
   channel changes zone. */

/** What the radio takes */
const MAX_ZONES = 64;

export type Zone = { name: string; indexes: number[] };

/** The zones, in the order the radio goes through them */
export function zonesOf(channels: Channel[]): Zone[] {
  const by = new Map<string, number[]>();
  channels.forEach((c, i) => {
    if (!c.zone) return;
    const at = by.get(c.zone);
    if (at) at.push(i);
    else by.set(c.zone, [i]);
  });
  return [...by].map(([name, indexes]) => ({ name, indexes }));
}

/** Put channels in a zone, or in none ("") */
export function setZone(channels: Channel[], indexes: number[], zone: string): Channel[] {
  const pick = new Set(indexes);
  return channels.map((c, i) => (pick.has(i) ? { ...c, zone: zone || undefined } : c));
}

/** Rename a zone ("" deletes it); its channels stay */
export function renameZone(channels: Channel[], from: string, to: string): Channel[] {
  return channels.map((c) => (c.zone === from ? { ...c, zone: to || undefined } : c));
}

/** Move a zone one place: the later of the two goes, as a block, before the
 *  first channel of the other. Channels keep their order within a zone. */
export function moveZone(channels: Channel[], name: string, by: -1 | 1): Channel[] {
  const zones = zonesOf(channels);
  const at = zones.findIndex((z) => z.name === name);
  const later = zones[by < 0 ? at : at + 1];
  const earlier = zones[by < 0 ? at - 1 : at];
  if (at < 0 || !later || !earlier) return channels;
  const block = channels.filter((c) => c.zone === later.name);
  const first = earlier.indexes[0]; // all of the later zone comes after it
  return [...channels.slice(0, first), ...block, ...channels.slice(first).filter((c) => c.zone !== later.name)];
}

/** Move a channel one place within its zone: it changes places with the next one */
export function moveInZone(channels: Channel[], index: number, by: -1 | 1): Channel[] {
  const zone = zonesOf(channels).find((z) => z.indexes.includes(index));
  const other = zone?.indexes[zone.indexes.indexOf(index) + by];
  if (other === undefined) return channels;
  const out = [...channels];
  [out[index], out[other]] = [out[other], out[index]];
  return out;
}

const modeName = (c: Channel) => (c.mode === "DSTAR" ? "D-STAR" : c.mode === "DPMR" ? "dPMR" : c.mode);
/** Lines of the picker shown at once */
const PICK_ROWS = 200;

export default function C62Zones({ list, onChange, onOpen }: { list: ChannelList; onChange: (l: ChannelList) => void; onOpen: (index: number) => void }) {
  const channels = list.channels;
  const zones = zonesOf(channels);
  /** Zones named here with no channel yet: the list can't hold them */
  const [drafts, setDrafts] = useState<string[]>([]);
  const [picked, setPicked] = useState<string | null>(null);
  const [name, setName] = useState("");

  const waiting = drafts.filter((d) => !zones.some((z) => z.name === d));
  const shown: Zone[] = [...zones, ...waiting.map((d) => ({ name: d, indexes: [] }))];
  const zone = shown.find((z) => z.name === picked) ?? shown[0];
  const setChannels = (cs: Channel[]) => onChange({ ...list, channels: cs });

  const wanted = cleanZone(name).trim();
  const taken = shown.some((z) => z.name === wanted);
  const full = shown.length >= MAX_ZONES;
  const create = () => {
    if (!wanted || full) return;
    if (!taken) setDrafts([...waiting, wanted]);
    setPicked(wanted);
    setName("");
  };
  const rename = (from: string, to: string) => {
    setDrafts(drafts.map((d) => (d === from ? to : d)));
    setPicked(to);
    setChannels(renameZone(channels, from, to));
  };
  const remove = (z: Zone) => {
    setDrafts(drafts.filter((d) => d !== z.name));
    setPicked(null);
    if (z.indexes.length) setChannels(renameZone(channels, z.name, ""));
  };
  const put = (indexes: number[], to: string) => {
    // A zone left empty stays here as a draft, not to vanish under the pointer
    if (!to && zone && zone.indexes.every((i) => indexes.includes(i))) setDrafts([...waiting, zone.name]);
    setChannels(setZone(channels, indexes, to));
  };

  return (
    <Panel
      title="zones"
      help="groups of channels. on the radio, a long up or down goes from zone to zone in this order; a channel is in one zone or in none."
      action={
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            create();
          }}
        >
          <input value={name} onChange={(e) => setName(cleanZone(e.target.value))} placeholder="new zone name" aria-label="new zone name" className={cn(FIELD, "w-36")} />
          <button type="submit" className={BTN} disabled={!wanted || full} title={full ? `at most ${MAX_ZONES} zones` : undefined}>
            <Plus className="size-3.5" />
            add
          </button>
        </form>
      }
    >
      {!zone ? (
        <p className="px-4 py-8 text-center text-sm text-muted-foreground">
          no zones yet: name one above, then pick its channels.
        </p>
      ) : (
        <div className="grid md:grid-cols-[13rem_minmax(0,1fr)]">
          <ul className="max-h-56 overflow-y-auto border-b p-2 md:max-h-[40rem] md:border-r md:border-b-0">
            {shown.map((z, i) => (
              <li key={z.name} className={cn("group flex items-center rounded-md", z === zone ? "bg-muted" : "hover:bg-muted/50")}>
                <button
                  type="button"
                  aria-current={z === zone || undefined}
                  onClick={() => setPicked(z.name)}
                  className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                >
                  <span className="min-w-0 flex-1 truncate">{z.name}</span>
                  <span className={cn("font-mono text-xs", z.indexes.length ? "text-muted-foreground" : "text-amber-300")}>{z.indexes.length || "empty"}</span>
                </button>
                {z === zone && z.indexes.length > 0 && zones.length > 1 && (
                  <span className="flex gap-1 pr-1">
                    <button type="button" className={SMALL_BUTTON} disabled={i === 0} onClick={() => setChannels(moveZone(channels, z.name, -1))} aria-label={`move ${z.name} up`}>
                      <ArrowUp className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      className={SMALL_BUTTON}
                      disabled={i >= zones.length - 1}
                      onClick={() => setChannels(moveZone(channels, z.name, 1))}
                      aria-label={`move ${z.name} down`}
                    >
                      <ArrowDown className="size-3.5" />
                    </button>
                  </span>
                )}
              </li>
            ))}
          </ul>
          <ZoneDetail
            key={zone.name}
            zone={zone}
            others={shown.map((z) => z.name).filter((n) => n !== zone.name)}
            channels={channels}
            onRename={(to) => rename(zone.name, to)}
            onDelete={() => remove(zone)}
            onPut={(indexes, on) => put(indexes, on ? zone.name : "")}
            onMove={(i, by) => setChannels(moveInZone(channels, i, by))}
            onOpen={onOpen}
          />
        </div>
      )}
    </Panel>
  );
}

function ZoneDetail({
  zone,
  others,
  channels,
  onRename,
  onDelete,
  onPut,
  onMove,
  onOpen,
}: {
  zone: Zone;
  others: string[];
  channels: Channel[];
  onRename: (to: string) => void;
  onDelete: () => void;
  onPut: (indexes: number[], on: boolean) => void;
  onMove: (index: number, by: -1 | 1) => void;
  onOpen: (index: number) => void;
}) {
  const [name, setName] = useState(zone.name);
  const [picking, setPicking] = useState(zone.indexes.length === 0);
  const [query, setQuery] = useState("");
  const [free, setFree] = useState(false);

  const to = cleanZone(name).trim();
  const clash = others.includes(to);
  const q = query.trim().toLowerCase();
  const found = channels
    .map((_, i) => i)
    .filter((i) => {
      const c = channels[i];
      if (free && c.zone && c.zone !== zone.name) return false;
      return !q || c.name.toLowerCase().includes(q) || formatMhz(c.rx).includes(q) || modeName(c).toLowerCase() === q;
    });
  const addable = found.filter((i) => channels[i].zone !== zone.name);

  return (
    <div className="min-w-0 space-y-3 p-4">
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (to && to !== zone.name && !clash) onRename(to);
        }}
      >
        <input value={name} onChange={(e) => setName(cleanZone(e.target.value))} aria-label="zone name" className={cn(FIELD, "w-40")} />
        {to !== zone.name && (
          <button type="submit" className={BTN} disabled={!to || clash}>
            rename
          </button>
        )}
        <button type="button" className={cn(BTN, "ml-auto")} onClick={onDelete} title="its channels stay, in no zone">
          <Trash2 className="size-3.5" />
          delete zone
        </button>
        {clash && <p className="basis-full text-xs text-red-300">there is already a zone with this name.</p>}
      </form>

      {zone.indexes.length === 0 ? (
        <p className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
          empty: a zone is saved once it has a channel. tick some below.
        </p>
      ) : (
        <ol className="rounded-md border">
          {zone.indexes.map((i, at) => (
            <li key={i} className="flex items-center gap-2 border-t px-2 py-1 text-sm first:border-t-0">
              <span className="w-6 shrink-0 text-right font-mono text-xs text-muted-foreground">{at + 1}</span>
              <button type="button" onClick={() => onOpen(i)} title="open this channel" className={cn(LINK, "min-w-0 flex-1 truncate", !channels[i].name && "text-muted-foreground italic")}>
                {channels[i].name || "no name"}
              </button>
              <span className="hidden w-14 shrink-0 text-xs text-muted-foreground sm:inline">{modeName(channels[i])}</span>
              <span className="shrink-0 font-mono text-xs text-muted-foreground">{formatMhz(channels[i].rx) || "—"}</span>
              <span className="flex shrink-0 gap-1">
                <button type="button" className={SMALL_BUTTON} disabled={at === 0} onClick={() => onMove(i, -1)} aria-label="move up">
                  <ArrowUp className="size-3.5" />
                </button>
                <button type="button" className={SMALL_BUTTON} disabled={at === zone.indexes.length - 1} onClick={() => onMove(i, 1)} aria-label="move down">
                  <ArrowDown className="size-3.5" />
                </button>
                <button type="button" className={SMALL_BUTTON} onClick={() => onPut([i], false)} aria-label="take out of the zone" title="take out of the zone">
                  <X className="size-3.5" />
                </button>
              </span>
            </li>
          ))}
        </ol>
      )}

      <button type="button" className={BTN} aria-expanded={picking} onClick={() => setPicking(!picking)}>
        <Plus className="size-3.5" />
        pick channels
      </button>
      {picking && (
        <div className="rounded-md border">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b px-3 py-2">
            <SearchBox value={query} onChange={setQuery} placeholder="search name, MHz or mode" className="w-full sm:w-56" />
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
              <input type="checkbox" className="cursor-pointer accent-foreground" checked={free} onChange={(e) => setFree(e.target.checked)} />
              hide those in other zones
            </label>
            {(q || free) && addable.length > 0 && (
              <button type="button" className={cn(LINK, "ml-auto text-xs text-sky-300")} onClick={() => onPut(addable, true)}>
                add all {addable.length}
              </button>
            )}
          </div>
          {found.length === 0 && (
            <p className="px-3 py-6 text-center text-sm text-muted-foreground">{channels.length ? "no channel matches." : "the list has no channels yet."}</p>
          )}
          <ul className="max-h-80 overflow-y-auto overscroll-contain">
            {found.slice(0, PICK_ROWS).map((i) => {
              const c = channels[i];
              return (
                <li key={i}>
                  <label className="flex cursor-pointer items-center gap-2 px-3 py-1.5 text-sm hover:bg-muted/50">
                    <input
                      type="checkbox"
                      className="cursor-pointer accent-foreground"
                      checked={c.zone === zone.name}
                      onChange={(e) => onPut([i], e.target.checked)}
                    />
                    <span className={cn("min-w-0 flex-1 truncate", !c.name && "text-muted-foreground italic")}>{c.name || "no name"}</span>
                    {c.zone && c.zone !== zone.name && <span className="max-w-28 shrink-0 truncate text-xs text-amber-300">moves from {c.zone}</span>}
                    <span className="hidden w-14 shrink-0 text-xs text-muted-foreground sm:inline">{modeName(c)}</span>
                    <span className="shrink-0 font-mono text-xs text-muted-foreground">{formatMhz(c.rx) || "—"}</span>
                  </label>
                </li>
              );
            })}
          </ul>
          {found.length > PICK_ROWS && <p className="border-t px-3 py-2 text-xs text-muted-foreground">the first {PICK_ROWS} of {found.length}: search to see others.</p>}
        </div>
      )}
    </div>
  );
}
