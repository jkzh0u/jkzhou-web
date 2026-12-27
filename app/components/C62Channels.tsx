"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ClipboardPaste,
  Copy,
  CopyPlus,
  Ellipsis,
  ListChecks,
  Plus,
  Redo2,
  Scissors,
  Search,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { BTN } from "./C62Ui";
import { formatMhz, withZones, zoneOrder, zonesIn, type Channel, type ChannelList, type Mode } from "@/lib/c62/chlistModel";
import C62ChannelBulk from "./C62ChannelBulk";
import C62Chirp, { type ChirpFile } from "./C62Chirp";
import { commit, dropOn, freshChannel, inMode, inOrder, insertAt, moveShown, openDoc, patched, removeIds, travel, type Move, type Rows, type Tab } from "./C62ChannelOps";
import ChannelPanel from "./C62ChannelPanel";
import { INPUT, MODE_COLOUR, MODE_ORDER, SELECT, modeName } from "./C62ChannelParts";
import { COLUMNS, ChannelRow, type RowApi } from "./C62ChannelRow";

export { channelErrors, keysFor } from "./C62ChannelParts";

/* The channels tab: a table edited in place, as radio programming software
   has it, a tab for each mode, and a panel with everything about one channel.
   The bookkeeping (ids, undo, moves) is in C62ChannelOps.tsx. */

/* px: checkbox, pencil, number; and the least a name or the details take */
const FIXED = [32, 28, 54];
const NAME_MIN = 150;
const SHARE_MIN = 120;

const TOOL = cn(BTN, "px-2 text-xs disabled:pointer-events-none disabled:opacity-40");
const SEPARATOR = <span aria-hidden className="mx-0.5 h-5 w-px bg-border" />;

const typing = (el: Element | null) => el instanceof HTMLInputElement && el.type !== "checkbox";

export default function C62Channels({
  list,
  onChange,
  focus: goTo,
  chirp,
  onChirpClose,
}: {
  list: ChannelList;
  onChange: (l: ChannelList) => void;
  /** Show this channel; again when nonce changes */
  focus?: { index: number; nonce: number } | null;
  /** A CHIRP CSV file to add channels from */
  chirp?: ChirpFile | null;
  onChirpClose: () => void;
}) {
  const [kept, setDoc] = useState(() => openDoc(list));
  const [tab, setTab] = useState<Tab>("all");
  const [query, setQuery] = useState("");
  /** null: every zone; "": the channels in none */
  const [inZone, setInZone] = useState<string | null>(null);
  const [tickedIds, setTicked] = useState<Set<number>>(new Set());
  // The last channel ticked: shift-click ticks (or unticks) the run from it
  const [anchor, setAnchor] = useState<number | null>(null);
  // The row last worked in: the toolbar's when none is ticked, and the panel's
  const [current, setCurrent] = useState<number | null>(null);
  // A row that stays shown while it is worked in, though an edit made it not match the filters
  const [held, setHeld] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const [bulk, setBulk] = useState(false);
  const [clipboard, setClipboard] = useState<Channel[]>([]);
  const [drag, setDrag] = useState<{ from: number; over: number } | null>(null);
  const [seen, setSeen] = useState<number | null>(null);

  // A list that isn't the one last sent out from here: a file opened, another tab's edit
  let doc = kept;
  if (kept.list !== list) {
    doc = openDoc(list, kept);
    setDoc(doc);
  }
  const { ids } = doc;
  const channels = list.channels;

  const nonce = goTo?.nonce;
  if (goTo && goTo.nonce !== seen) {
    setSeen(goTo.nonce);
    setTab("all");
    setQuery("");
    setInZone(null);
    setHeld(null);
    setCurrent(ids[goTo.index] ?? null);
    setOpen(true);
  }

  const box = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  /** A row to go to once it is drawn: its name's cell, or just into view */
  const pending = useRef<{ id: number; name: boolean } | null>(null);
  useEffect(() => {
    const to = pending.current;
    if (!to) return;
    pending.current = null;
    const row = box.current?.querySelector(`tr[data-id="${to.id}"]`);
    if (to.name) row?.querySelector<HTMLElement>('[data-col="name"]')?.focus();
    else row?.scrollIntoView({ block: "nearest" });
  });
  useEffect(() => {
    if (nonce !== undefined) box.current?.querySelector("tr[data-current]")?.scrollIntoView({ block: "center" });
  }, [nonce]);

  /* The number each channel has in its mode, as the radio shows it */
  const { numbers, counts } = useMemo(() => {
    const n: Partial<Record<Mode, number>> = {};
    const numbers = channels.map((c) => `${c.mode[0]}${(n[c.mode] = (n[c.mode] ?? 0) + 1)}`);
    return { numbers, counts: n };
  }, [channels]);
  const zones = useMemo(() => zoneOrder(channels, list.zones), [channels, list.zones]);
  const zone = inZone && !zones.includes(inZone) ? null : inZone;

  const q = query.trim().toLowerCase();
  const matches = (c: Channel) =>
    (zone === null || (zone ? zonesIn(c).includes(zone) : !c.zone)) && (!q || c.name.toLowerCase().includes(q) || formatMhz(c.rx).includes(q) || zonesIn(c).some((z) => z.toLowerCase().includes(q)));
  const rows = channels.map((c, i) => ({ c, id: ids[i], number: numbers[i] })).filter(({ c, id }) => (tab === "all" || c.mode === tab) && (id === held || matches(c)));
  const shown = rows.map((r) => r.id);
  const filtered = zone !== null || !!q;
  const canDrag = tab === "all" && !filtered;

  // Ticks on rows a filter hides wait there: nothing is done to a row out of sight
  const picks = shown.filter((id) => tickedIds.has(id));
  const targets = picks.length ? picks : current !== null && shown.includes(current) ? [current] : [];
  const targetSet = new Set(targets);
  const none = targets.length === 0;
  const at = current === null ? -1 : ids.indexOf(current);

  /* -- changes: all go through save, one undo step each -- */

  const save = (next: ChannelList, nextIds: number[], tag: string | null = null) => {
    setDoc(commit(doc, next, nextIds, tab, tag));
    onChange(next);
  };
  const saveRows = (r: Rows) => save({ ...list, channels: r.channels }, r.ids);
  const change = (which: Set<number>, f: (c: Channel) => Channel, tag: string | null = null) =>
    save({ ...list, channels: channels.map((c, i) => (which.has(ids[i]) ? f(c) : c)) }, ids, tag);

  const go = (to: Tab) => {
    setTab(to);
    setHeld(null);
  };
  /** A tab picked: the panel closes when its channel isn't on it */
  const pickTab = (to: Tab) => {
    go(to);
    if (to !== "all" && at >= 0 && channels[at].mode !== to) setOpen(false);
  };
  const setMode = (which: number[], mode: Mode) => {
    change(new Set(which), (c) => inMode(c, mode));
    // On a mode's tab they would be gone from sight: go along
    if (tab !== "all") go(mode);
  };
  /** Put channels in, and show them */
  const insert = (where: number, cs: Channel[], name = false) => {
    const r = insertAt(doc, where, cs);
    saveRows(r);
    if (tab !== "all" && cs.some((c) => c.mode !== tab)) setTab("all");
    if (!cs.every(matches)) {
      setQuery("");
      setInZone(null);
    }
    setTicked(new Set(cs.length > 1 ? r.added : []));
    setCurrent(r.added[0]);
    setHeld(r.added[0]);
    pending.current = { id: r.added[0], name };
  };
  /** A CHIRP file's channels, one undo step; they are ticked, to edit them together */
  const addChirp = (r: Rows & { added: number[] }) => {
    saveRows(r);
    setTab("all");
    clearFilters();
    setTicked(new Set(r.added));
    setCurrent(r.added[0]);
    pending.current = { id: r.added[0], name: false };
    onChirpClose();
  };
  const firstAt = () => ids.indexOf(targets[0]);
  const lastAt = () => ids.indexOf(targets[targets.length - 1]);

  const add = (mode: Mode) => insert(channels.length, [freshChannel(mode, zone || undefined)], true);
  const insertBeside = (below: boolean) => {
    const by = channels[below ? lastAt() : firstAt()];
    insert(below ? lastAt() + 1 : firstAt(), [withZones(freshChannel(by.mode), zonesIn(by))], true);
  };
  const channelsOf = (which: number[]) => which.map((id) => channels[ids.indexOf(id)]);
  const duplicate = (which: number[]) =>
    insert(
      ids.indexOf(which[which.length - 1]) + 1,
      channelsOf(which).map((c) => ({ ...c, name: c.name ? `${c.name} 2`.slice(0, 16) : "" })),
    );
  const remove = (which: number[]) => {
    const drop = new Set(which);
    saveRows(removeIds(doc, drop));
    // On to the row after the last one gone, or the one before
    const last = shown.indexOf(which[which.length - 1]);
    const next = shown.slice(last + 1).find((id) => !drop.has(id)) ?? shown.slice(0, Math.max(last, 0)).findLast((id) => !drop.has(id));
    setCurrent(next ?? null);
    setHeld(null);
    setTicked(new Set([...tickedIds].filter((id) => !drop.has(id))));
    setBulk(false);
  };
  const paste = () => insert(none ? channels.length : firstAt(), clipboard);
  const canMove = (move: Move) => !none && moveShown(ids, shown, targetSet, move).some((id, i) => id !== ids[i]);
  const moveRows = (move: Move) => {
    saveRows(inOrder(doc, moveShown(ids, shown, targetSet, move)));
    pending.current = { id: move === "up" || move === "top" ? targets[0] : targets[targets.length - 1], name: false };
  };
  const undo = (way: "undo" | "redo") => {
    const r = travel(doc, tab, way);
    if (!r) return;
    setDoc(r.doc);
    if (r.tab !== tab) go(r.tab);
    onChange(r.doc.list);
  };

  /* -- ticks -- */

  const setTicks = (t: Set<number>) => {
    setTicked(t);
    if (!shown.some((id) => t.has(id))) setBulk(false);
  };
  /** Tick (or untick) a row, or every one shown from the last ticked to it */
  const tick = (id: number, range: boolean) => {
    const on = !tickedIds.has(id);
    const a = range && anchor !== null ? shown.indexOf(anchor) : -1;
    const b = shown.indexOf(id);
    const t = new Set(tickedIds);
    for (const x of a < 0 ? [id] : shown.slice(Math.min(a, b), Math.max(a, b) + 1)) {
      if (on) t.add(x);
      else t.delete(x);
    }
    setAnchor(id);
    setTicks(t);
  };

  const openPanel = (id: number) => {
    if (open && current === id) {
      setOpen(false);
      return;
    }
    setCurrent(id);
    setHeld(id);
    setOpen(true);
    // On a small screen it is below the table: go to it
    requestAnimationFrame(() => {
      const [t, p] = [box.current?.getBoundingClientRect(), panel.current];
      if (t && p && p.getBoundingClientRect().top >= t.bottom) p.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  const rowActions: RowApi = {
    edit: (id, v) => change(new Set([id]), (c) => patched(c, v)),
    setMode: (id, m) => setMode([id], m),
    focus: (id) => {
      setCurrent(id);
      setHeld(id);
    },
    tick,
    open: openPanel,
    dragStart: (id) => setDrag({ from: id, over: id }),
    dragOver: (id) => {
      if (drag && drag.over !== id) setDrag({ ...drag, over: id });
    },
    drop: () => {
      if (drag && drag.from !== drag.over) {
        // A ticked row takes the other ticked ones along
        const next = dropOn(ids, tickedIds.has(drag.from) ? new Set(picks) : new Set([drag.from]), drag.from, drag.over);
        if (next !== ids) saveRows(inOrder(doc, next));
      }
      setDrag(null);
    },
    dragEnd: () => setDrag(null),
  };
  // The rows get one object that never changes, and so are drawn again only for their own channel
  const actions = useRef(rowActions);
  useLayoutEffect(() => {
    actions.current = rowActions;
  });
  const [api] = useState<RowApi>(() => ({
    edit: (...a) => actions.current.edit(...a),
    setMode: (...a) => actions.current.setMode(...a),
    focus: (...a) => actions.current.focus(...a),
    tick: (...a) => actions.current.tick(...a),
    open: (...a) => actions.current.open(...a),
    dragStart: (...a) => actions.current.dragStart(...a),
    dragOver: (...a) => actions.current.dragOver(...a),
    drop: () => actions.current.drop(),
    dragEnd: () => actions.current.dragEnd(),
  }));

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const key = e.key.toLowerCase();
    if (!(e.metaKey || e.ctrlKey) || e.altKey || (key !== "z" && key !== "y")) return;
    // The filter, bulk edit and new keys aren't the list yet: the browser's undo there
    if ((e.target as Element).closest("[data-own-undo]")) return;
    e.preventDefault();
    undo(key === "y" || e.shiftKey ? "redo" : "undo");
  };

  const clearFilters = () => {
    setQuery("");
    setInZone(null);
    setHeld(null);
  };

  const cols = COLUMNS[tab];
  const width = FIXED.reduce((a, b) => a + b) + NAME_MIN + cols.reduce((a, col) => a + (col.width ?? SHARE_MIN), 0);
  const showPanel = open && channels.length > 0;

  const addButton = (text: string) =>
    tab === "all" ? (
      <Menu
        label="add a channel"
        button={
          <>
            <Plus className="size-3.5" />
            {text}
            <ChevronDown className="size-3 opacity-60" />
          </>
        }
        items={MODE_ORDER.map((m) => ({ text: modeName(m), run: () => add(m) }))}
      />
    ) : (
      <button type="button" className={TOOL} onClick={() => add(tab)} title={`add ${modeName(tab)} channel at the end`}>
        <Plus className="size-3.5" />
        {text}
      </button>
    );

  return (
    <div className="@container/channels" onKeyDown={onKeyDown}>
      <datalist id="c62-zones">
        {zones.map((z) => (
          <option key={z} value={z} />
        ))}
      </datalist>

      <div className="space-y-3">
        {chirp && <C62Chirp key={chirp.nonce} file={chirp} doc={doc} zones={zones} onAdd={addChirp} onClose={onChirpClose} />}

        {/* modes */}
        <div role="group" aria-label="mode shown" className="flex flex-wrap gap-1">
          {(["all", ...MODE_ORDER] as Tab[]).map((m) => {
            const n = m === "all" ? channels.length : (counts[m] ?? 0);
            return (
              <button
                key={m}
                type="button"
                aria-pressed={tab === m}
                onClick={() => pickTab(m)}
                className={cn(
                  "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring/60",
                  tab === m
                    ? m === "all"
                      ? "border-foreground/50 bg-muted text-foreground"
                      : MODE_COLOUR[m]
                    : cn("border-transparent text-muted-foreground hover:bg-muted hover:text-foreground", n === 0 && "opacity-50"),
                )}
              >
                {m === "all" ? "all" : modeName(m)}
                <span className="font-mono text-xs opacity-70">{n}</span>
              </button>
            );
          })}
        </div>

        {/* tools */}
        <div role="toolbar" aria-label="channel tools" className="flex flex-wrap items-center gap-1">
          {addButton("add")}
          <Tool icon={<CopyPlus />} text="duplicate" onClick={() => duplicate(targets)} disabled={none} />
          {SEPARATOR}
          <Tool icon={<Scissors />} text="cut" fold onClick={() => { setClipboard(channelsOf(targets)); remove(targets); }} disabled={none} />
          <Tool icon={<Copy />} text="copy" fold onClick={() => setClipboard(channelsOf(targets))} disabled={none} />
          <Tool
            icon={<ClipboardPaste />}
            text="paste"
            fold
            title={clipboard.length ? `paste ${clipboard.length} ${none ? "at the end" : "before the selected row"}` : "nothing copied yet"}
            onClick={paste}
            disabled={!clipboard.length}
          />
          {SEPARATOR}
          <Tool icon={<ArrowUp />} title="move up" onClick={() => moveRows("up")} disabled={!canMove("up")} />
          <Tool icon={<ArrowDown />} title="move down" onClick={() => moveRows("down")} disabled={!canMove("down")} />
          {SEPARATOR}
          <Tool icon={<ListChecks />} text="bulk edit" title={picks.length ? undefined : "tick some channels first"} pressed={bulk && picks.length > 0} onClick={() => setBulk(!bulk)} disabled={!picks.length} />
          <Tool icon={<Trash2 />} text="delete" onClick={() => remove(targets)} disabled={none} className="border-red-500/50 text-red-300 hover:bg-red-500/10 hover:text-red-200 dark:border-red-500/50 dark:hover:bg-red-500/10" />
          {SEPARATOR}
          <Tool icon={<Undo2 />} title="undo" onClick={() => undo("undo")} disabled={!doc.past.length} />
          <Tool icon={<Redo2 />} title="redo" onClick={() => undo("redo")} disabled={!doc.future.length} />
          <Menu
            label="more"
            button={<Ellipsis className="size-3.5" />}
            items={[
              { text: "insert above", run: () => insertBeside(false), disabled: none },
              { text: "insert below", run: () => insertBeside(true), disabled: none },
              { text: "move to top", run: () => moveRows("top"), disabled: !canMove("top") },
              { text: "move to bottom", run: () => moveRows("bottom"), disabled: !canMove("bottom") },
            ]}
          />
        </div>

        {/* what is selected, and the filters */}
        <div className="flex flex-wrap items-center gap-2">
          <p className="flex min-h-8 items-center gap-2 text-sm text-muted-foreground" aria-live="polite">
            {picks.length ? (
              <>
                <span className="text-sky-300">{picks.length} selected</span>
                <button type="button" className="cursor-pointer rounded underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring/60" onClick={() => setTicks(new Set())}>
                  clear
                </button>
              </>
            ) : filtered ? (
              `${rows.length} of ${tab === "all" ? channels.length : (counts[tab] ?? 0)} shown`
            ) : null}
          </p>
          <div data-own-undo className="ml-auto flex w-full gap-2 @xl/channels:w-auto">
            <div className="relative min-w-0 flex-1 @xl/channels:w-52 @xl/channels:flex-none">
              <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setHeld(null);
                }}
                aria-label="filter by name, MHz or zone"
                placeholder="name, MHz or zone"
                className={cn(INPUT, "px-7")}
              />
              {query && (
                <button type="button" aria-label="clear the filter" onClick={() => setQuery("")} className="absolute top-1/2 right-1.5 -translate-y-1/2 cursor-pointer rounded p-0.5 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60">
                  <X className="size-3.5" />
                </button>
              )}
            </div>
            <select
              value={zone === null ? "all" : `=${zone}`}
              onChange={(e) => {
                setInZone(e.target.value === "all" ? null : e.target.value.slice(1));
                setHeld(null);
              }}
              aria-label="zone shown"
              className={cn(SELECT, "w-32 shrink-0", zone !== null && "border-sky-500/60")}
            >
              <option value="all">all zones</option>
              {zones.map((z) => (
                <option key={z} value={`=${z}`}>
                  {z}
                </option>
              ))}
              <option value="=">no zone</option>
            </select>
          </div>
        </div>

        {bulk && picks.length > 0 && (
          <C62ChannelBulk
            channels={channelsOf(picks)}
            close={() => setBulk(false)}
            onApply={(f, mode) => {
              change(new Set(picks), f);
              if (mode && tab !== "all") go(mode);
            }}
          />
        )}

        <div className={cn("grid grid-cols-[minmax(0,1fr)] gap-4", showPanel && "@2xl/channels:grid-cols-[minmax(0,1fr)_19rem] @4xl/channels:grid-cols-[minmax(0,1fr)_21rem]")}>
          {/* It scrolls both ways in its box: a header can only stay put in the box that scrolls */}
          <div ref={box} className="max-h-[max(20rem,calc(100vh-11rem))] scroll-pt-9 self-start overflow-auto rounded-md border">
            {rows.length > 0 ? (
              <table className="w-full table-fixed border-separate border-spacing-0 text-sm [&_tbody_td]:h-8 [&_tbody_td]:border-b [&_tbody_td]:border-border/60 [&_tbody_tr:last-child_td]:border-b-0" style={{ minWidth: width }}>
                <colgroup>
                  {FIXED.map((w, i) => (
                    <col key={i} style={{ width: w }} />
                  ))}
                  <col />
                  {cols.map((col) => (
                    <col key={col.key} style={{ width: col.width }} />
                  ))}
                </colgroup>
                <thead>
                  <tr className="[&>th]:sticky [&>th]:top-0 [&>th]:z-20 [&>th]:h-9 [&>th]:border-b [&>th]:bg-muted [&>th]:px-2 [&>th]:text-left [&>th]:text-xs [&>th]:font-medium [&>th]:whitespace-nowrap [&>th]:text-muted-foreground">
                    <th scope="col" className="pl-2.5!">
                      <input
                        type="checkbox"
                        ref={(el) => {
                          if (el) el.indeterminate = picks.length > 0 && picks.length < shown.length;
                        }}
                        checked={picks.length === shown.length}
                        onChange={() => {
                          const t = new Set(tickedIds);
                          for (const id of shown) {
                            if (picks.length === shown.length) t.delete(id);
                            else t.add(id);
                          }
                          setTicks(t);
                        }}
                        aria-label="select every channel shown"
                        className="block cursor-pointer accent-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
                      />
                    </th>
                    <th scope="col">
                      <span className="sr-only">edit</span>
                    </th>
                    <th scope="col" title="its number in its mode, as the radio shows it">
                      #
                    </th>
                    <th scope="col" className="left-0 z-30!">
                      name
                    </th>
                    {cols.map((col) => (
                      <th key={col.key} scope="col" title={col.title}>
                        {col.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map(({ c, id, number }) => (
                    <ChannelRow
                      key={id}
                      id={id}
                      c={c}
                      number={number}
                      cols={cols}
                      keys={list.keys}
                      ticked={tickedIds.has(id)}
                      current={id === current}
                      editing={showPanel && id === current}
                      canDrag={canDrag}
                      mark={drag && drag.over === id && drag.from !== id ? (ids.indexOf(drag.from) < ids.indexOf(id) ? "below" : "above") : null}
                      api={api}
                    />
                  ))}
                </tbody>
              </table>
            ) : (
              <div className="flex min-h-48 flex-col items-center justify-center gap-3 px-4 py-10 text-sm text-muted-foreground">
                {filtered && (tab === "all" ? channels.length : counts[tab]) ? (
                  <>
                    no channel matches.
                    <button type="button" className={TOOL} onClick={clearFilters}>
                      clear the filter
                    </button>
                  </>
                ) : (
                  <>
                    {tab === "all" ? "no channels yet." : `no ${modeName(tab)} channels yet.`}
                    {addButton(tab === "all" ? "add a channel" : `add ${modeName(tab)} channel`)}
                  </>
                )}
              </div>
            )}
          </div>

          {showPanel && (
            <div
              ref={panel}
              id="c62-channel-panel"
              // Typing in a field again later is another undo step
              onBlur={() => setDoc((d) => (d.tag === null ? d : { ...d, tag: null }))}
              className="scroll-mt-20 @2xl/channels:sticky @2xl/channels:top-4 @2xl/channels:self-start"
            >
              {at >= 0 && current !== null ? (
                <ChannelPanel
                  key={current}
                  c={channels[at]}
                  number={numbers[at]}
                  list={list}
                  set={(v) => change(new Set([current]), (c) => patched(c, v), typing(document.activeElement) ? `${current}:${Object.keys(v).join()}` : null)}
                  setMode={(m) => setMode([current], m)}
                  setKeys={(keys) => save({ ...list, keys }, ids)}
                  duplicate={() => duplicate([current])}
                  remove={() => remove([current])}
                  close={() => setOpen(false)}
                />
              ) : (
                <div className="flex items-center justify-between rounded-md border border-dashed px-4 py-6 text-sm text-muted-foreground">
                  pick a channel to edit it.
                  <button type="button" aria-label="close" title="close" onClick={() => setOpen(false)} className="cursor-pointer rounded p-1 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60">
                    <X className="size-4" />
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** A toolbar button: an icon, and its name where there is room */
function Tool({
  icon,
  text,
  title,
  fold = false,
  pressed,
  className,
  ...rest
}: {
  icon: ReactNode;
  text?: string;
  title?: string;
  /** The icon alone when the table is narrow */
  fold?: boolean;
  pressed?: boolean;
  className?: string;
  onClick: () => void;
  disabled: boolean;
}) {
  return (
    <button type="button" title={title ?? text} aria-label={text ?? title} aria-pressed={pressed} className={cn(TOOL, "[&>svg]:size-3.5", pressed && "border-sky-500/60 text-sky-300", className)} {...rest}>
      {icon}
      {text && <span className={cn(fold && "hidden @3xl/channels:inline")}>{text}</span>}
    </button>
  );
}

/** A button with a short list of actions under it */
function Menu({ label, button, items }: { label: string; button: ReactNode; items: { text: string; run: () => void; disabled?: boolean }[] }) {
  const [side, setSide] = useState<"left" | "right" | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <div
      className="relative"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setSide(null);
      }}
      onKeyDown={(e) => {
        if (!side) return;
        if (e.key === "Escape") {
          setSide(null);
          trigger.current?.focus();
        } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          const all = [...e.currentTarget.querySelectorAll<HTMLElement>("[role=menuitem]:not(:disabled)")];
          const i = all.indexOf(document.activeElement as HTMLElement);
          all[(i + (e.key === "ArrowDown" ? 1 : -1) + all.length) % all.length]?.focus();
        }
      }}
    >
      <button
        ref={trigger}
        type="button"
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={!!side}
        // While it is open, the click that closes it mustn't close it first by taking the focus
        onMouseDown={(e) => side && e.preventDefault()}
        onClick={(e) => setSide(side ? null : e.currentTarget.getBoundingClientRect().left + 176 > window.innerWidth - 16 ? "right" : "left")}
        className={TOOL}
      >
        {button}
      </button>
      {side && (
        <div
          role="menu"
          aria-label={label}
          tabIndex={-1}
          ref={focusFirst}
          onMouseDown={(e) => e.preventDefault()}
          className={cn("absolute top-full z-40 mt-1 w-40 rounded-md border bg-popover p-1 text-popover-foreground shadow-md outline-none", side === "left" ? "left-0" : "right-0")}
        >
          {items.map((it) => (
            <button
              key={it.text}
              type="button"
              role="menuitem"
              disabled={it.disabled}
              onClick={() => {
                setSide(null);
                it.run();
              }}
              className="block w-full cursor-pointer rounded px-2 py-1.5 text-left text-sm outline-none hover:bg-muted focus-visible:bg-muted disabled:pointer-events-none disabled:opacity-40"
            >
              {it.text}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Into a menu as it opens: out of a cell being typed in, which takes its text */
function focusFirst(menu: HTMLDivElement | null) {
  if (menu) (menu.querySelector<HTMLElement>("[role=menuitem]:not(:disabled)") ?? menu).focus();
}
