"use client";

import { useMemo, useState, type ReactNode } from "react";
import { Check, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { BTN, Segmented } from "./C62Ui";
import { AREA, FIELD, LINK, Panel, PastePreview, cleanZone, mergeNames, parseNames, plainText, type PastedName } from "./C62ListFields";
import { formatMhz, newChannel, zonesIn, type Channel, type ChannelList } from "@/lib/c62/chlistModel";

/* Trunked systems. The firmware has no record of one: its control channels
   are channels, and the radio follows the calls from there. */

export type SystemType = "P25" | "NXDN" | "TETRA";

/* ---- what the radio can receive ---- */

const mhz = (hz: number) => `${formatMhz(hz)} MHz`;

/** Why this radio won't hear a frequency, or "" */
export function outOfReach(hz: number, mode: string): string {
  if (hz >= 660e6 && hz <= 1000e6) return "this radio can't receive 660 to 1000 MHz";
  if (mode === "P25" && hz > 574e6) return "this radio receives P25 up to about 574 MHz";
  return "";
}

/* ---- frequencies, as typed or pasted ---- */

/** mark: RadioReference's c (control) or a (alternate control) after a frequency */
export type SiteFreq = { hz: number; site: string; mark: "" | "c" | "a" };

/**
 * Frequencies in MHz, one per line or separated by commas or tabs, each with
 * an optional site name after it (or before the first of its line, as in a
 * row of RadioReference's site table).
 */
export function parseFrequencies(text: string): { entries: SiteFreq[]; bad: string[] } {
  const entries: SiteFreq[] = [];
  const bad: string[] = [];
  for (const line of text.split(/\r\n?|\n/)) {
    if (!line.trim()) continue;
    const mine: SiteFreq[] = [];
    let before = "";
    // Whole numbers are frequencies only in a line without decimals: "102" may be a site's number
    const start = /\d\.\d/.test(line) ? /^(\d{1,4}\.\d+)([ca](?![a-z0-9]))?\s*(?:MHz\b)?\s*(.*)$/i : /^(\d{8,10}|\d{2,4})([ca](?![a-z0-9]))?\s*(?:MHz\b)?\s*(.*)$/i;
    for (const token of line.split(/[,;\t]+/)) {
      let t = token.trim();
      for (let m = start.exec(t); m; m = start.exec(t)) {
        const v = Number(m[1]);
        const hz = Math.round(m[1].length >= 8 && !m[1].includes(".") ? v : v * 1e6);
        const last: SiteFreq = { hz, site: "", mark: (m[2]?.toLowerCase() ?? "") as SiteFreq["mark"] };
        if (hz >= 1e6 && hz < 2e9) mine.push(last);
        else bad.push(m[1]);
        t = m[3].trim();
      }
      t = plainText(t.replace(/^[\s:–-]+/, "").replace(/^\((.*)\)$/, "$1"));
      if (!/[a-z0-9]/i.test(t)) continue;
      if (mine.length) mine[mine.length - 1].site ||= t;
      else if (!before && /[a-z]/i.test(t) && !/^\d+ *\([0-9a-f]+\)$/i.test(t)) before = t;
    }
    for (const f of mine) f.site ||= before;
    if (!mine.length) bad.push(line.trim());
    entries.push(...mine);
  }
  return { entries, bad };
}

/** With some marked c or a (a pasted site table), the unmarked ones are voice channels */
export function splitMarked(entries: SiteFreq[]): { control: SiteFreq[]; voice: SiteFreq[] } {
  if (!entries.some((e) => e.mark)) return { control: entries, voice: [] };
  return { control: entries.filter((e) => e.mark), voice: entries.filter((e) => !e.mark) };
}

/* ---- building a system ---- */

export type SystemPlan = {
  type: SystemType;
  name: string;
  /** "" for none */
  zone: string;
  control: SiteFreq[];
  /** NXDN: the traffic channels */
  traffic: SiteFreq[];
  nxdn96: boolean;
  /** P25 */
  talkgroups: PastedName[];
};

export type BuiltSystem = {
  list: ChannelList;
  /** The channels added, with where they are in the new list */
  added: { c: Channel; index: number }[];
  /** Frequencies left out: already a channel of this mode */
  there: Channel[];
  talkgroupsAdded: number;
  talkgroupsThere: number;
  notes: string[];
};

/** Characters of a channel's name the radio shows */
const NAME_SHOWN = 12;

/** Names for the channels of a system: "GO Union", "GO CC1", "OnQ CNT 2" */
function channelNames(system: string, control: SiteFreq[], traffic: SiteFreq[], type: SystemType): Map<SiteFreq, string> {
  const parts = new Map<SiteFreq, { site: string; end: string }>();
  const number = (freqs: SiteFreq[], word: string, always: boolean) => {
    const of = new Map<string, number>();
    for (const f of freqs) of.set(f.site, (of.get(f.site) ?? 0) + 1);
    const at = new Map<string, number>();
    for (const f of freqs) {
      const n = (at.get(f.site) ?? 0) + 1;
      at.set(f.site, n);
      const several = (of.get(f.site) ?? 0) > 1;
      parts.set(f, { site: f.site, end: several || always ? `${word}${n}` : f.site ? "" : word });
    }
  };
  number(control, type === "TETRA" ? "" : "CC", type === "TETRA" && control.some((f) => !f.site));
  number(traffic, "", true);
  const join = (...words: string[]) => words.filter(Boolean).join(" ");
  // The system's name in front while every one still fits the screen
  const fits = [...parts.values()].every((p) => join(system, p.site, p.end).length <= NAME_SHOWN);
  const out = new Map<SiteFreq, string>();
  for (const [f, { site, end }] of parts) {
    if (fits) out.set(f, join(system, site, end));
    else {
      const room = end ? NAME_SHOWN - end.length - 1 : 31;
      out.set(f, join((site || system).slice(0, room).trim(), end));
    }
  }
  return out;
}

/** The list with a system added, and what that did */
export function buildSystem(list: ChannelList, plan: SystemPlan): BuiltSystem {
  const { type } = plan;
  const notes: string[] = [];
  const there: Channel[] = [];
  const channels = [...list.channels];
  const fresh = new Set<Channel>();
  const system = plainText(plan.name);
  const zone = cleanZone(plan.zone).trim();

  const taken = new Set<number>();
  const unique = (freqs: SiteFreq[]) =>
    freqs.filter((f) => {
      if (taken.has(f.hz)) return false;
      taken.add(f.hz);
      return true;
    });
  const control = unique(plan.control);
  const traffic = type === "NXDN" ? unique(plan.traffic) : [];
  const names = channelNames(system, control, traffic, type);

  // A name the list has already goes on counting: "OnQ CNT CC3"
  const used = new Set(list.channels.filter((c) => c.mode === type).map((c) => c.name));
  const free = (name: string) => {
    let n = name;
    while (used.has(n)) n = /\d+$/.test(n) ? n.replace(/\d+$/, (d) => String(Number(d) + 1)) : `${n} 2`;
    used.add(n);
    return n;
  };
  const make = (f: SiteFreq, trunk: Channel["trunk"]): Channel => ({
    ...newChannel(type),
    name: free(names.get(f) ?? system),
    rx: f.hz,
    ...(type === "TETRA" ? { cps: true } : { width: 12500 as const }),
    ...(type === "P25" ? { p25Tg: 0, p25Id: 0, p25TxHz: 0 } : {}),
    trunk,
    ...(type === "NXDN" && plan.nxdn96 ? { nxdn96: true } : {}),
    ...(zone ? { zone } : {}),
  });
  /** Those not in the list yet, as channels */
  const missing = (freqs: SiteFreq[], trunk: Channel["trunk"]) => {
    const out: Channel[] = [];
    for (const f of freqs) {
      const old = list.channels.find((c) => c.rx === f.hz && c.mode === type);
      if (old) there.push(old);
      else {
        const c = make(f, trunk);
        fresh.add(c);
        out.push(c);
      }
    }
    return out;
  };

  if (type !== "NXDN") channels.push(...missing(control, ""));
  else {
    // The radio takes a site to be its CC lines, then its TRUNK lines, up to
    // the next CC. Sites with traffic channels of their own come first, then
    // the other control channels, then the traffic channels naming no site.
    const sites = [...new Set(control.map((f) => f.site))];
    const own = (s: string) => traffic.filter((f) => f.site === s);
    const withTraffic = sites.filter((s) => own(s).length > 0);
    const rest = control.filter((f) => !withTraffic.includes(f.site));
    const loose = traffic.filter((f) => !sites.includes(f.site));
    const groups = withTraffic.map((s) => ({ cc: control.filter((f) => f.site === s), tr: own(s) }));
    if (rest.length || loose.length) groups.push({ cc: rest, tr: loose });
    for (const g of groups) {
      const cc = missing(g.cc, "CC");
      const tr = missing(g.tr, "TRUNK");
      // A site the list has part of: its new channels go beside the old ones
      const at = channels.findIndex((c) => c.mode === "NXDN" && g.cc.some((f) => f.hz === c.rx) && !fresh.has(c));
      if (at < 0) channels.push(...cc, ...tr);
      else {
        let lastCc = at;
        let end = at;
        for (let i = at + 1; i < channels.length; i++) {
          const c = channels[i];
          if (c.mode !== "NXDN" || !!c.nxdn96 !== !!channels[at].nxdn96) continue;
          if (c.trunk === "CC") {
            if (end !== lastCc) break; // the next site
            lastCc = end = i;
          } else if (c.trunk === "TRUNK") end = i;
          else break;
        }
        channels.splice(end + 1, 0, ...tr);
        channels.splice(lastCc + 1, 0, ...cc);
      }
    }
    if (control.length && !traffic.length) notes.push("no traffic channels: the radio can't follow calls without them.");
    if (loose.length && sites.length > 1)
      notes.push(`${loose.length} traffic ${loose.length === 1 ? "channel names" : "channels name"} no site above: write the site after the frequency to keep each site's calls apart.`);
    const unmarked = there.filter((c) => !c.trunk);
    if (unmarked.length) notes.push(`already listed but not marked as part of a trunked system: ${unmarked.map((c) => c.name || mhz(c.rx)).join(", ")}. open them and set control or traffic.`);
    if (fresh.size && !list.channels.some((c) => c.mode === "NXDN" && c.trunk) && list.channels.some((c) => c.mode === "NXDN" && !there.includes(c)))
      notes.push("your other NXDN channels now count as conventional: only marked ones are used to follow calls.");
  }

  const far = [...control, ...traffic].filter((f) => outOfReach(f.hz, type));
  for (const why of new Set(far.map((f) => outOfReach(f.hz, type))))
    notes.unshift(`${why}: ${far.filter((f) => outOfReach(f.hz, type) === why).map((f) => formatMhz(f.hz)).join(", ")}.`);

  const tg =
    type === "P25"
      ? mergeNames(list.p25Talkgroups, plan.talkgroups, false, (p) => ({ id: p.id, name: p.name, priority: 0, skip: false, enc: p.enc }))
      : null;
  return {
    list: { ...list, channels, p25Talkgroups: tg?.added ? tg.rows : list.p25Talkgroups },
    added: channels.flatMap((c, index) => (fresh.has(c) ? [{ c, index }] : [])),
    there,
    talkgroupsAdded: tg?.added ?? 0,
    talkgroupsThere: tg?.there ?? 0,
    notes,
  };
}

/* ---- the systems a list has ---- */

export type FoundSystem = { type: SystemType; zone: string; indexes: number[]; control: number; traffic: number };

/** Channels that are, or may be, a trunked system's, by mode and zone */
export function systemsOf(channels: Channel[]): FoundSystem[] {
  const by = new Map<string, FoundSystem>();
  channels.forEach((c, i) => {
    if (c.mode !== "TETRA" && !(c.mode === "NXDN" && c.trunk) && !(c.mode === "P25" && !c.dmrTx)) return;
    const type = c.mode as SystemType;
    const zone = c.zone ?? "";
    const key = `${type} ${zone}`;
    let s = by.get(key);
    if (!s) by.set(key, (s = { type, zone, indexes: [], control: 0, traffic: 0 }));
    s.indexes.push(i);
    if (c.trunk === "CC") s.control++;
    if (c.trunk === "TRUNK") s.traffic++;
  });
  return [...by.values()];
}

/* ---- the view ---- */

/** What is typed in the form: kept by the editor while other parts are shown */
export type SystemDraft = {
  type: SystemType;
  name: string;
  /** null: the system's name */
  zone: string | null;
  control: string;
  traffic: string;
  nxdn96: boolean;
  talkgroups: string;
};
export const emptySystem = (type: SystemType = "P25"): SystemDraft => ({
  type,
  name: "",
  zone: null,
  control: "",
  traffic: "",
  nxdn96: false,
  talkgroups: "",
});

const TYPE_NAME: Record<SystemType, string> = { P25: "P25", NXDN: "NXDN Type-C", TETRA: "TETRA" };
const CONTROL_HINT: Record<SystemType, string> = {
  P25: "only the control channels: the system tells the radio its voice channels.",
  NXDN: "each site's control channels. its traffic channels go in the next box.",
  TETRA: "each site's main carrier. the radio finds the other carriers itself.",
};
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

function Labelled({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="block min-w-0 space-y-1.5">
      <span className="block text-sm text-foreground">{label}</span>
      {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
      {children}
    </label>
  );
}

export default function C62Systems({
  list,
  onChange,
  onOpen,
  draft,
  onDraft,
}: {
  list: ChannelList;
  onChange: (l: ChannelList) => void;
  onOpen: (index: number) => void;
  draft: SystemDraft;
  onDraft: (d: SystemDraft) => void;
}) {
  const systems = useMemo(() => systemsOf(list.channels), [list.channels]);
  const typed = !!(draft.name || draft.control || draft.traffic || draft.talkgroups);
  const [open, setOpen] = useState<boolean | null>(null);
  const [done, setDone] = useState("");
  const showForm = open ?? (typed || systems.length === 0);

  return (
    <div className="space-y-4">
      <Panel
        title="trunked systems"
        help="on a trunked system, calls move between channels and a control channel says where. add each site's control channel and tune to it: the radio follows the calls and moves between sites itself."
        action={
          !showForm && (
            <button
              type="button"
              className={BTN}
              onClick={() => {
                setOpen(true);
                setDone("");
              }}
            >
              <Plus className="size-3.5" />
              add a system
            </button>
          )
        }
      >
        {done && (
          <p role="status" className="flex items-start gap-2 border-b bg-emerald-500/10 px-4 py-2.5 text-sm text-emerald-300 last:border-b-0">
            <Check className="mt-0.5 size-4 shrink-0" />
            {done}
          </p>
        )}
        {showForm ? (
          <SystemForm
            list={list}
            draft={draft}
            onDraft={(d) => {
              setDone("");
              onDraft(d);
            }}
            onAdd={(built, text) => {
              onChange(built.list);
              onDraft(emptySystem(draft.type));
              setOpen(false);
              setDone(text);
            }}
            onCancel={
              systems.length > 0
                ? () => {
                    onDraft(emptySystem(draft.type));
                    setOpen(false);
                  }
                : undefined
            }
          />
        ) : (
          !done && <p className="px-4 py-3 text-xs text-muted-foreground">P25, NXDN Type-C and TETRA.</p>
        )}
      </Panel>

      {systems.length > 0 && (
        <Panel title="in this list" help="channels that belong, or may belong, to a trunked system, by zone. pick one to edit it.">
          <ul>
            {systems.map((s) => (
              <FoundRow
                key={`${s.type} ${s.zone}`}
                s={s}
                channels={list.channels}
                onOpen={onOpen}
                onExtend={() => {
                  onDraft({ ...emptySystem(s.type), name: s.zone, zone: s.zone, nxdn96: s.type === "NXDN" && !!list.channels[s.indexes[0]].nxdn96 });
                  setOpen(true);
                  setDone("");
                }}
              />
            ))}
          </ul>
        </Panel>
      )}
    </div>
  );
}

/** Channels of a system shown before "show all" */
const FEW = 12;

function FoundRow({ s, channels, onOpen, onExtend }: { s: FoundSystem; channels: Channel[]; onOpen: (i: number) => void; onExtend: () => void }) {
  const [all, setAll] = useState(false);
  const shown = all ? s.indexes : s.indexes.slice(0, FEW);
  const about =
    s.type === "NXDN"
      ? `${s.control} control, ${s.traffic} traffic`
      : s.type === "TETRA"
        ? plural(s.indexes.length, "carrier")
        : `${plural(s.indexes.length, "channel")}, receive only`;
  const note =
    s.type === "P25"
      ? "may be conventional: the radio decides by what it hears."
      : s.type === "NXDN" && !s.control
        ? "no control channel here: the radio needs one to follow calls."
        : s.type === "NXDN" && !s.traffic
          ? "no traffic channels here: the radio can't follow calls without them."
          : "";
  return (
    <li className="space-y-2 border-t px-4 py-3 first:border-t-0">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className={cn("text-sm font-medium", !s.zone && "text-muted-foreground")}>{s.zone || "no zone"}</span>
        <span className="text-xs text-muted-foreground">
          {TYPE_NAME[s.type]} · {about}
        </span>
        <button type="button" className={cn(LINK, "ml-auto text-xs text-sky-300")} onClick={onExtend}>
          add sites
        </button>
      </div>
      {note && <p className={cn("text-xs", s.type === "NXDN" ? "text-amber-300" : "text-muted-foreground")}>{note}</p>}
      <div className="flex flex-wrap gap-1.5">
        {shown.map((i) => {
          const c = channels[i];
          return (
            <button
              key={i}
              type="button"
              onClick={() => onOpen(i)}
              title={`open ${mhz(c.rx)}`}
              className="inline-flex max-w-full cursor-pointer items-center gap-1.5 rounded-md border border-input px-2 py-1 text-xs outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50"
            >
              <span className="truncate">{c.name || "no name"}</span>
              <span className="font-mono text-muted-foreground">{formatMhz(c.rx) || "—"}</span>
              {c.trunk === "CC" && <span className="text-sky-300">control</span>}
            </button>
          );
        })}
        {s.indexes.length > FEW && (
          <button type="button" className={cn(LINK, "px-1 text-xs text-muted-foreground")} onClick={() => setAll(!all)}>
            {all ? "show fewer" : `show all ${s.indexes.length}`}
          </button>
        )}
      </div>
    </li>
  );
}

function SystemForm({
  list,
  draft,
  onDraft,
  onAdd,
  onCancel,
}: {
  list: ChannelList;
  draft: SystemDraft;
  onDraft: (d: SystemDraft) => void;
  onAdd: (built: BuiltSystem, text: string) => void;
  onCancel?: () => void;
}) {
  const { type } = draft;
  const set = (v: Partial<SystemDraft>) => onDraft({ ...draft, ...v });
  const zone = draft.zone ?? cleanZone(plainText(draft.name)).trim();
  const inZone = zone.trim() ? list.channels.filter((c) => zonesIn(c).includes(zone.trim())).length : 0;

  const freqs = useMemo(() => parseFrequencies(draft.control), [draft.control]);
  const more = useMemo(() => parseFrequencies(type === "NXDN" ? draft.traffic : ""), [type, draft.traffic]);
  const pasted = useMemo(() => parseNames(type === "P25" ? draft.talkgroups : "", 65535), [type, draft.talkgroups]);
  const { control, voice } = splitMarked(freqs.entries);
  const built = buildSystem(list, {
    type,
    name: draft.name,
    zone,
    control,
    traffic: [...voice, ...more.entries],
    nxdn96: draft.nxdn96,
    talkgroups: pasted.rows,
  });

  const bad = [...freqs.bad, ...more.bad];
  const named = plainText(draft.name) !== "";
  const something = built.added.length > 0 || built.talkgroupsAdded > 0;
  const missing = !named
    ? "give the system a name."
    : !control.length
      ? "add at least one control channel."
      : !something
        ? "all of it is in the list already."
        : "";
  const parts = [built.added.length ? plural(built.added.length, "channel") : "", built.talkgroupsAdded ? plural(built.talkgroupsAdded, "talkgroup") : ""].filter(Boolean).join(" and ");

  return (
    <form
      className="space-y-5 px-4 py-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (missing) return;
        onAdd(built, `added ${parts}${zone.trim() && built.added.length ? ` to the zone ${zone.trim()}` : ""}. on the radio, pick a control channel and wait for a call.`);
      }}
    >
      <Segmented
        label="kind of system"
        value={type}
        options={[
          ["P25", "P25"],
          ["NXDN", "NXDN Type-C"],
          ["TETRA", "TETRA"],
        ]}
        onChange={(t) => set({ type: t })}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Labelled label="system name">
          <input value={draft.name} onChange={(e) => set({ name: e.target.value })} placeholder={type === "TETRA" ? "TTC" : "GO"} className={FIELD} />
        </Labelled>
        <Labelled label="zone">
          <input value={zone} onChange={(e) => set({ zone: cleanZone(e.target.value) })} placeholder="no zone" className={FIELD} />
          {inZone > 0 && <span className="block text-xs text-muted-foreground">joins the {plural(inZone, "channel")} already in this zone.</span>}
        </Labelled>
      </div>
      <Labelled label={type === "TETRA" ? "control carriers, MHz" : "control channels, MHz"} hint={`${CONTROL_HINT[type]} one per line, with a site name after it if you like.`}>
        <textarea
          value={draft.control}
          onChange={(e) => set({ control: e.target.value })}
          rows={4}
          spellCheck={false}
          placeholder={type === "P25" ? "410.2125 Union\n410.4625 Barrie" : type === "NXDN" ? "422.2000 CNT\n422.4250 BAR" : "390.0125 Site 1\n390.4625 Site 2"}
          className={AREA}
        />
      </Labelled>
      {type === "NXDN" && (
        <>
          <Labelled
            label="traffic channels, MHz"
            hint="the radio needs these to follow calls. write the same site name after each, so a call is looked for only on its own site."
          >
            <textarea
              value={draft.traffic}
              onChange={(e) => set({ traffic: e.target.value })}
              rows={4}
              spellCheck={false}
              placeholder={"422.20625 CNT\n422.2250 BAR"}
              className={AREA}
            />
          </Labelled>
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm">
            <input type="checkbox" className="cursor-pointer accent-foreground" checked={draft.nxdn96} onChange={(e) => set({ nxdn96: e.target.checked })} />
            9600 bit/s (NXDN96)
          </label>
        </>
      )}
      {type === "P25" && (
        <div className="space-y-2">
          <Labelled label="talkgroups (optional)" hint="number, name[, enc] on each line, or a table copied from RadioReference.">
            <textarea
              value={draft.talkgroups}
              onChange={(e) => set({ talkgroups: e.target.value })}
              rows={4}
              spellCheck={false}
              placeholder={"102, GO Bus West\n301, GO TS OPS 1, enc"}
              className={AREA}
            />
          </Labelled>
          {draft.talkgroups.trim() && <PastePreview pasted={pasted} max={65535} encryption />}
          <p className="text-xs text-muted-foreground">
            to hear only the talkgroups you name, set settings &gt; P25 &gt; talkgroups to listed on the radio. it listens only: it doesn&apos;t transmit on trunked systems.
          </p>
        </div>
      )}
      {type !== "P25" && <p className="text-xs text-muted-foreground">the radio listens only: it doesn&apos;t transmit on trunked systems.</p>}

      {(control.length > 0 || bad.length > 0) && (
        <div className="space-y-2 rounded-md border bg-muted/20 px-3 py-2.5 text-xs text-muted-foreground" aria-live="polite">
          {built.added.length > 0 && (
            <>
              <p className="text-foreground">will add</p>
              <ul className="max-h-60 overflow-y-auto">
                {built.added.map(({ c, index }) => (
                  <li key={index} className="flex items-center gap-3 py-0.5">
                    <span className="min-w-0 flex-1 truncate text-foreground sm:max-w-48">{c.name}</span>
                    <span className="shrink-0 font-mono">{formatMhz(c.rx)}</span>
                    <span className={cn("w-20 shrink-0", outOfReach(c.rx, c.mode) && "text-amber-300")}>
                      {outOfReach(c.rx, c.mode) ? "out of reach" : c.trunk === "TRUNK" ? "traffic" : "control"}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
          {built.there.length > 0 && <p>already in the list, left as they are: {built.there.map((c) => c.name || mhz(c.rx)).join(", ")}.</p>}
          {voice.length > 0 &&
            (type === "NXDN" ? (
              <p>those not marked c or a are taken as traffic channels.</p>
            ) : (
              <p>{plural(voice.length, "frequency").replace("frequencys", "frequencies")} not marked c or a left out: the radio learns the voice channels itself.</p>
            ))}
          {bad.length > 0 && <p className="text-amber-300">not a frequency: {bad.slice(0, 5).join("; ")}{bad.length > 5 ? "; ..." : ""}</p>}
          {built.notes.map((n) => (
            <p key={n} className="text-amber-300">
              {n}
            </p>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={!!missing} className={cn(BTN, "bg-sky-500 text-sky-950 hover:bg-sky-400 hover:text-sky-950 dark:bg-sky-500 dark:hover:bg-sky-400")}>
          {something && !missing ? `add ${parts}` : "add"}
        </button>
        {onCancel && (
          <button type="button" className={cn(LINK, "text-sm text-muted-foreground")} onClick={onCancel}>
            cancel
          </button>
        )}
        {missing && (named || !!draft.control) && <span className="text-xs text-muted-foreground">{missing}</span>}
      </div>
    </form>
  );
}
