"use client";

import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { ArrowDown, ArrowUp, ClipboardPaste, Plus, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { BTN } from "./C62Ui";

/* What the parts of the channel list editor share: inputs, the table every
   part but the channels uses, and the reader of pasted lists. */

export const FIELD =
  "h-8 w-full min-w-0 rounded-md border border-input bg-transparent px-2 text-sm text-foreground shadow-xs outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30";
export const PICK = `${FIELD} cursor-pointer pr-1`;
export const AREA = `${FIELD} h-auto min-h-20 resize-y py-2 font-mono text-xs leading-relaxed`;
export const SMALL_BUTTON =
  "inline-flex h-7 min-w-7 cursor-pointer items-center justify-center gap-1 rounded-md border border-input px-1.5 text-xs text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 disabled:cursor-default disabled:opacity-30 disabled:hover:bg-transparent";
export const LINK =
  "cursor-pointer rounded-sm text-left underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/50";

/** Somewhere to go: a new nonce goes there again */
export type Jump = { index: number; nonce: number };

/** Printable ASCII only, as the list takes; accents and curly quotes made plain */
export function plainText(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\s+/g, " ")
    .replace(/[^\x20-\x7e]/g, "")
    .trim();
}

/** A zone name as the list takes it: printable ASCII, no quote, 15 characters */
export function cleanZone(text: string): string {
  return text.replace(/[^\x20-\x7e]/g, "").replace(/"/g, "").slice(0, 15);
}

/* ---- a pasted list of names ---- */

export type PastedName = { id: number; name: string; enc: boolean };
export type PastedNames = {
  rows: PastedName[];
  /** Lines with something in them that gave no entry */
  skipped: string[];
  /** Numbers given again: the first is kept */
  repeats: number;
  /** The columns used, by their headings; empty without a heading line */
  columns: string;
  /** Stopped at MAX_PASTE */
  capped: boolean;
};

/** More than the radio's 64 KB holds */
export const MAX_PASTE = 4000;

const ID_HEADS = ["dec", "decimal", "tgid", "talkgroupid", "talkgroup", "tg", "radioid", "dmrid", "unitid", "ssi", "id", "number"];
const NAME_HEADS = ["alphatag", "alpha", "name", "talkgroupname", "groupname", "label", "callsign"];
const DESC_HEADS = ["description", "desc"];
const HEX_HEADS = ["hex", "hexadecimal"];
const MODE_HEADS = ["mode"];
const ENC_HEADS = ["enc", "encrypted", "encryption"];
const OTHER_HEADS = ["tag", "group", "category", "priority"];
const ALL_HEADS = [ID_HEADS, NAME_HEADS, DESC_HEADS, HEX_HEADS, MODE_HEADS, ENC_HEADS, OTHER_HEADS].flat();

/** RadioReference's modes: A, D, T..., with E for encrypted (e: some calls only) */
const MODE_CELL = /^(?:[ADMTP][Ee]?|[Ee])$/;
const MODE_ENC = /^[ADMTP]?E$/;
const ENC_WORD = /^(?:enc|encrypted|p25_enc)$/i;

/** One line of CSV, with "quoted" cells */
function splitLine(line: string, by: string): string[] {
  const out: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (line[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (c === '"' && !cell.trim()) {
      cell = "";
      quoted = true;
    } else if (c === by) {
      out.push(cell.trim());
      cell = "";
    } else cell += c;
  }
  out.push(cell.trim());
  return out;
}

const isNumber = (s: string) => /^\d{1,9}$/.test(s);
const isHexOf = (s: string, id: number) => /^[0-9a-f]{1,6}$/i.test(s) && parseInt(s, 16) === id;

/** "101 065 D GO Bus West enc": a line with nothing but spaces between */
function splitSpaces(line: string): string[] {
  const m = /^(\d{1,9})\s+(.+)$/.exec(line.trim());
  if (!m) return [line.trim()];
  let rest = m[2];
  const cells = [m[1]];
  const table = /^([0-9a-f]{3,6})\s+([ADMTP]?[Ee]?)\s+(\S.*)$/i.exec(rest);
  if (table && isHexOf(table[1], Number(m[1])) && MODE_CELL.test(table[2])) {
    cells.push(table[1], table[2]);
    rest = table[3];
  }
  const enc = /^(.*\S)\s+(enc|encrypted)$/i.exec(rest);
  cells.push(enc ? enc[1] : rest);
  if (enc) cells.push(enc[2]);
  return cells;
}

/**
 * Read a pasted list of numbers and names: "number, name[, enc]" lines, a CSV
 * file, or a table copied from a web page such as RadioReference's (DEC, HEX,
 * Mode, Alpha Tag, Description, Tag), with or without its headings.
 */
export function parseNames(text: string, max: number): PastedNames {
  const out: PastedNames = { rows: [], skipped: [], repeats: 0, columns: "", capped: false };
  const by = text.includes("\t") ? "\t" : (text.match(/;/g)?.length ?? 0) > (text.match(/,/g)?.length ?? 0) ? ";" : ",";
  const seen = new Set<number>();
  let heads: { id: number; name: number; desc: number; mode: number; enc: number } | null = null;
  for (const line of text.replace(/^\ufeff/, "").split(/\r\n?|\n/)) {
    if (!line.trim()) continue;
    if (out.rows.length >= MAX_PASTE) {
      out.capped = true;
      break;
    }
    let cells = splitLine(line, by);
    if (cells.filter(Boolean).length === 1) cells = splitSpaces(cells.find(Boolean) ?? "");

    // A heading line, which may come again before each group of a page
    const keys = cells.map((c) => c.toLowerCase().replace(/[^a-z0-9]/g, ""));
    if (!cells.some(isNumber) && keys.filter((k) => ALL_HEADS.includes(k)).length >= 2 && keys.some((k) => ID_HEADS.includes(k))) {
      const find = (names: string[]) => {
        for (const n of names) if (keys.includes(n)) return keys.indexOf(n);
        return -1;
      };
      heads = { id: find(ID_HEADS), name: find(NAME_HEADS), desc: find(DESC_HEADS), mode: find(MODE_HEADS), enc: find(ENC_HEADS) };
      const used = [heads.id, heads.name >= 0 ? heads.name : heads.desc, heads.mode, heads.enc].filter((i) => i >= 0);
      out.columns = used.map((i) => cells[i]).join(", ");
      continue;
    }

    let id = NaN;
    let name = "";
    let enc = false;
    if (heads && isNumber(cells[heads.id] ?? "")) {
      id = Number(cells[heads.id]);
      name = cells[heads.name] || cells[heads.desc] || "";
      enc = MODE_ENC.test(cells[heads.mode] ?? "") || /^(?:y|yes|true|1|x|full|enc|encrypted|[ADMTP]?E)$/i.test(cells[heads.enc] ?? "");
    } else {
      const at = cells.findIndex(isNumber);
      if (at >= 0) {
        id = Number(cells[at]);
        let rest = cells.filter((c, i) => i !== at && c);
        enc = rest.some((c) => ENC_WORD.test(c));
        rest = rest.filter((c) => !ENC_WORD.test(c));
        // The hex and mode columns, while something is left for the name
        const hex = rest.findIndex((c) => isHexOf(c, id));
        if (hex >= 0 && rest.length > 1) rest.splice(hex, 1);
        const mode = rest.findIndex((c) => MODE_CELL.test(c));
        if (mode >= 0 && rest.length > 1) {
          enc = enc || MODE_ENC.test(rest[mode]);
          rest.splice(mode, 1);
        }
        name = rest[0] ?? "";
      }
    }
    name = plainText(name);
    if (!(id >= 1 && id <= max) || !name) out.skipped.push(line.trim());
    else if (seen.has(id)) out.repeats++;
    else {
      seen.add(id);
      out.rows.push({ id, name, enc });
    }
  }
  return out;
}

/** Pasted names into a list's: new numbers added, ones already there kept or renamed */
export function mergeNames<T extends { id: number; name: string }>(
  rows: T[],
  pasted: PastedName[],
  rename: boolean,
  make: (p: PastedName) => T,
  update: (row: T, p: PastedName) => T = (row, p) => ({ ...row, name: p.name }),
): { rows: T[]; added: number; there: number } {
  const byId = new Map(pasted.map((p) => [p.id, p]));
  const have = new Set(rows.map((r) => r.id));
  const kept = rows
    .filter((r) => r.id || r.name)
    .map((r) => {
      const p = byId.get(r.id);
      return p && rename ? update(r, p) : r;
    });
  const fresh = pasted.filter((p) => !have.has(p.id));
  return { rows: [...kept, ...fresh.map(make)], added: fresh.length, there: pasted.length - fresh.length };
}

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** What was read from a paste: a few of the entries, and the lines that gave none */
export function PastePreview({ pasted, max, encryption = false }: { pasted: PastedNames; max: number; encryption?: boolean }) {
  const { rows, skipped, repeats, columns, capped } = pasted;
  const encrypted = rows.filter((r) => r.enc).length;
  const long = rows.filter((r) => r.name.length > 16).length;
  return (
    <div className="space-y-2 rounded-md border bg-muted/20 px-3 py-2 text-xs text-muted-foreground" aria-live="polite">
      <p>
        <span className="text-foreground">{rows.length ? `read ${count(rows.length, "name")}` : "nothing read yet"}</span>
        {encryption && encrypted > 0 && `, ${encrypted} encrypted`}
        {columns && `, from the columns ${columns}`}
        {repeats > 0 && `. ${count(repeats, "number")} given twice: the first is kept`}
        {long > 0 && `. the radio shows the first 16 characters of ${count(long, "long name")}`}
        {capped && `. stopped at ${MAX_PASTE}: more doesn't fit in the radio`}
      </p>
      {rows.length > 0 && (
        <ul className="grid gap-x-4 gap-y-0.5 sm:grid-cols-2">
          {rows.slice(0, 6).map((r) => (
            <li key={r.id} className="flex min-w-0 gap-2">
              <span className="w-16 shrink-0 text-right font-mono">{r.id}</span>
              <span className="truncate text-foreground">{r.name}</span>
              {encryption && r.enc && <span className="shrink-0 text-amber-300">enc</span>}
            </li>
          ))}
        </ul>
      )}
      {rows.length > 6 && <p>and {rows.length - 6} more</p>}
      {skipped.length > 0 && (
        <details>
          <summary className="cursor-pointer text-amber-300">
            {count(skipped.length, "line")} left out (no name, or no number from 1 to {max})
          </summary>
          <ul className="mt-1 max-h-32 overflow-y-auto font-mono">
            {skipped.slice(0, 50).map((s, i) => (
              <li key={i} className="truncate">
                {s}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

/** The "paste a list" box of a table of names */
export function PasteNames({
  max,
  existing,
  encryption,
  onAdd,
  onClose,
}: {
  max: number;
  /** The numbers already listed */
  existing: { id: number }[];
  encryption?: boolean;
  onAdd: (rows: PastedName[], rename: boolean) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState("");
  const [rename, setRename] = useState(false);
  const pasted = useMemo(() => parseNames(text, max), [text, max]);
  const there = useMemo(() => {
    const ids = new Set(existing.map((e) => e.id));
    return pasted.rows.filter((r) => ids.has(r.id)).length;
  }, [existing, pasted]);
  const fresh = pasted.rows.length - there;
  return (
    <div className="space-y-2 border-b bg-muted/20 px-4 py-3">
      <label className="block space-y-1.5">
        <span className="text-xs text-muted-foreground">
          one per line: number, name{encryption ? "[, enc]" : ""}. a csv file or a table copied from a web page works too.
        </span>
        <textarea
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value)}
          spellCheck={false}
          rows={5}
          placeholder={encryption ? "102, GO Bus West\n301, GO TS OPS 1, enc" : "3020, Ontario\n3023, Toronto"}
          className={AREA}
        />
      </label>
      {text.trim() && <PastePreview pasted={pasted} max={max} encryption={encryption} />}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <button type="button" className={BTN} disabled={!fresh && !(rename && there)} onClick={() => onAdd(pasted.rows, rename)}>
          {rename && there ? `add ${fresh}, update ${there}` : `add ${fresh}`}
        </button>
        <button type="button" className={cn(LINK, "text-sm text-muted-foreground")} onClick={onClose}>
          cancel
        </button>
        {there > 0 && (
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
            <input type="checkbox" className="cursor-pointer accent-foreground" checked={rename} onChange={(e) => setRename(e.target.checked)} />
            {there} already listed: use the pasted names
          </label>
        )}
      </div>
    </div>
  );
}

/* ---- inputs ---- */

/** A text box for a number: typed freely, kept when it reads */
export function ParsedInput({
  value,
  format,
  parse,
  onChange,
  placeholder,
  label,
}: {
  value: number;
  format: (v: number) => string;
  parse: (s: string) => number | null;
  onChange: (v: number) => void;
  placeholder?: string;
  label: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const bad = draft !== null && draft.trim() !== "" && parse(draft) === null;
  return (
    <input
      inputMode="decimal"
      value={draft ?? format(value)}
      placeholder={placeholder}
      aria-label={label}
      aria-invalid={bad || undefined}
      onFocus={() => setDraft(format(value))}
      onBlur={() => setDraft(null)}
      onChange={(e) => {
        setDraft(e.target.value);
        const v = e.target.value.trim() === "" ? 0 : parse(e.target.value);
        if (v !== null) onChange(v);
      }}
      className={cn(FIELD, "font-mono", bad && "border-destructive")}
    />
  );
}

export const integer = (max: number) => (s: string) => {
  const t = s.trim();
  if (!/^\d+$/.test(t)) return null;
  const v = Number(t);
  return v <= max ? v : null;
};
export const plain = (v: number) => (v ? String(v) : "");

/** A name, with a count once it's longer than the radio shows */
export function NameInput({ value, onChange, shows = 16, label = "name" }: { value: string; onChange: (v: string) => void; shows?: number; label?: string }) {
  const long = value.length > shows;
  return (
    <div className="relative min-w-28">
      <input
        value={value}
        aria-label={label}
        onChange={(e) => onChange(e.target.value.replace(/[^\x20-\x7e]/g, ""))}
        className={cn(FIELD, long && "pr-12")}
        title={long ? `the radio shows the first ${shows} characters` : undefined}
      />
      {long && (
        <span className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 font-mono text-xs text-amber-300">
          {value.length}/{shows}
        </span>
      )}
    </div>
  );
}

export function SearchBox({ value, onChange, placeholder, className }: { value: string; onChange: (v: string) => void; placeholder: string; className?: string }) {
  return (
    <div className={cn("relative", className)}>
      <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" />
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} className={cn(FIELD, "pl-7")} />
    </div>
  );
}

/** The bordered box a part of the list sits in: title, one line of help, buttons */
export function Panel({ title, help, action, children }: { title: string; help?: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={title} className="rounded-md border">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-2 border-b bg-muted/30 px-4 py-3">
        <div className="min-w-0 flex-1 basis-60">
          <h3 className="text-sm font-semibold text-foreground">{title}</h3>
          {help && <div className="mt-1 max-w-2xl text-xs leading-relaxed text-muted-foreground">{help}</div>}
        </div>
        {action && <div className="flex flex-wrap items-center gap-2">{action}</div>}
      </div>
      {children}
    </section>
  );
}

/* ---- the table ---- */

export type CellsProps<T, C> = { row: T; set: (v: Partial<T>) => void; ctx: C };
type Action = { do: "set"; v: object } | { do: "remove" } | { do: "up" } | { do: "down" };
type RowProps = {
  Cells: ComponentType<CellsProps<object, unknown>>;
  row: object;
  index: number;
  last: boolean;
  movable: boolean;
  marked: boolean;
  ctx: unknown;
  act: (index: number, a: Action) => void;
};

/** One row, drawn again only when it changes: typing stays quick in a long table */
const TableRow = memo(function TableRow({ Cells, row, index, last, movable, marked, ctx, act }: RowProps) {
  const set = useCallback((v: object) => act(index, { do: "set", v }), [act, index]);
  return (
    <tr data-row={index} className={cn("scroll-mt-20 border-t first:border-t-0", marked && "bg-sky-500/5")}>
      <Cells row={row} set={set} ctx={ctx} />
      <td className="px-2 py-1.5 align-top">
        <div className="flex justify-end gap-1">
          {movable && (
            <>
              <button type="button" className={SMALL_BUTTON} disabled={index === 0} onClick={() => act(index, { do: "up" })} aria-label="move up">
                <ArrowUp className="size-3.5" />
              </button>
              <button type="button" className={SMALL_BUTTON} disabled={last} onClick={() => act(index, { do: "down" })} aria-label="move down">
                <ArrowDown className="size-3.5" />
              </button>
            </>
          )}
          <button type="button" className={SMALL_BUTTON} onClick={() => act(index, { do: "remove" })} aria-label="delete">
            <X className="size-3.5" />
          </button>
        </div>
      </td>
    </tr>
  );
});

/** Rows drawn at first: thousands of inputs are slow to show */
const FIRST_ROWS = 300;

/** A cell of an EditTable */
export function Cell({ children, className }: { children: ReactNode; className?: string }) {
  return <td className={cn("px-2 py-1.5 align-top", className)}>{children}</td>;
}

/** A part of the list as a table: filter, add, edit in place, delete */
export function EditTable<T extends object, C = undefined>({
  title,
  help,
  rows,
  onRows,
  columns,
  Cells,
  ctx,
  make,
  addLabel,
  searchText,
  empty,
  minWidth = "",
  movable = false,
  maxRows = Infinity,
  jump,
  onSet,
  onRemove,
  paste,
  only,
}: {
  title: string;
  help: ReactNode;
  rows: T[];
  onRows: (rows: T[]) => void;
  columns: { label: string; className?: string }[];
  /** The cells of a row: a component defined once, not inline */
  Cells: ComponentType<CellsProps<T, C>>;
  /** What the cells need besides the row; the same object while it doesn't change */
  ctx?: C;
  make: () => T;
  addLabel: string;
  searchText: (row: T) => string;
  empty: string;
  minWidth?: string;
  movable?: boolean;
  maxRows?: number;
  jump: Jump | null;
  /** In place of the plain change and delete */
  onSet?: (index: number, v: Partial<T>) => void;
  onRemove?: (index: number) => void;
  /** Its "paste a list" box */
  paste?: (close: () => void) => ReactNode;
  /** Which of the rows this table is about; the others stay as they are */
  only?: (row: T) => boolean;
}) {
  const [query, setQuery] = useState("");
  const [all, setAll] = useState(false);
  const [pasting, setPasting] = useState(false);
  /** The row being edited stays, though the filter no longer matches it */
  const [editing, setEditing] = useState<number | null>(null);
  const [added, setAdded] = useState<Jump | null>(null);
  const body = useRef<HTMLTableSectionElement>(null);

  const latest = useRef({ rows, onRows, onSet, onRemove });
  useLayoutEffect(() => {
    latest.current = { rows, onRows, onSet, onRemove };
  });
  const act = useCallback((i: number, a: Action) => {
    const { rows, onRows, onSet, onRemove } = latest.current;
    if (a.do === "set") {
      const v = a.v as Partial<T>;
      if (onSet) onSet(i, v);
      else onRows(rows.map((r, j) => (j === i ? { ...r, ...v } : r)));
    } else if (a.do === "remove") {
      setEditing(null);
      setAdded(null);
      if (onRemove) onRemove(i);
      else onRows(rows.filter((_, j) => j !== i));
    } else {
      const to = a.do === "up" ? i - 1 : i + 1;
      if (to < 0 || to >= rows.length) return;
      const out = [...rows];
      [out[i], out[to]] = [out[to], out[i]];
      onRows(out);
    }
  }, []);

  const full = rows.length >= maxRows;
  const add = () => {
    if (full) return;
    onRows([...rows, make()]);
    setQuery("");
    setPasting(false);
    setAdded((a) => ({ index: rows.length, nonce: (a?.nonce ?? 0) + 1 }));
  };

  // Go to the row just added, or the one a problem names
  const goTo = (index: number) => {
    const row = body.current?.querySelector<HTMLElement>(`tr[data-row="${index}"]`);
    row?.scrollIntoView({ block: "nearest" });
    row?.querySelector<HTMLElement>("input, select")?.focus({ preventScroll: true });
  };
  useEffect(() => {
    if (added) goTo(added.index);
  }, [added]);
  useEffect(() => {
    if (jump) goTo(jump.index);
  }, [jump]);

  const q = query.trim().toLowerCase();
  const keep = (i: number) => i === editing || i === added?.index || i === jump?.index;
  const own = rows.map((_, i) => i).filter((i) => !only || only(rows[i]));
  const matches = own.filter((i) => !q || i === editing || searchText(rows[i]).toLowerCase().includes(q));
  const shown = all ? matches : matches.filter((i, at) => at < FIRST_ROWS || keep(i));

  /** Enter goes a row down; in the last one it adds another */
  const onKeyDown = (e: KeyboardEvent) => {
    const t = e.target;
    if (e.key !== "Enter" || !(t instanceof HTMLInputElement) || t.type === "checkbox" || t.list) return;
    e.preventDefault();
    const next = t.closest("tr")?.nextElementSibling;
    if (next) next.querySelector<HTMLElement>("input, select")?.focus();
    else add();
  };

  // One type for every row component: its props are checked above
  const RowCells = Cells as unknown as RowProps["Cells"];
  return (
    <Panel
      title={title}
      help={help}
      action={
        <>
          {paste && (
            <button type="button" className={BTN} aria-expanded={pasting} onClick={() => setPasting(!pasting)}>
              <ClipboardPaste className="size-3.5" />
              paste a list
            </button>
          )}
          <button type="button" className={BTN} disabled={full} onClick={add}>
            <Plus className="size-3.5" />
            {addLabel}
          </button>
        </>
      }
    >
      {pasting && paste?.(() => setPasting(false))}
      {(own.length > 10 || query) && (
        <div className="flex flex-wrap items-center gap-3 border-b px-4 py-2">
          <SearchBox value={query} onChange={setQuery} placeholder={`filter ${title.toLowerCase()}`} className="w-full sm:w-64" />
          {q && (
            <span className="font-mono text-xs text-muted-foreground">
              {matches.length} of {own.length}
            </span>
          )}
        </div>
      )}
      {own.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-muted-foreground">{empty}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className={cn("w-full border-collapse", minWidth)}>
            <thead>
              <tr className="border-b bg-muted/20">
                {columns.map((c) => (
                  <th key={c.label} scope="col" className={cn("px-2 py-2 text-left text-xs font-medium text-muted-foreground", c.className)}>
                    {c.label}
                  </th>
                ))}
                <th scope="col" className={movable ? "w-28" : "w-12"}>
                  <span className="sr-only">actions</span>
                </th>
              </tr>
            </thead>
            <tbody
              ref={body}
              onKeyDown={onKeyDown}
              onFocus={(e) => {
                const row = e.target.closest("tr")?.dataset.row;
                if (row !== undefined) setEditing(Number(row));
              }}
            >
              {shown.map((i) => (
                <TableRow
                  key={i}
                  Cells={RowCells}
                  row={rows[i]}
                  index={i}
                  last={i === rows.length - 1}
                  movable={movable}
                  marked={i === jump?.index}
                  ctx={ctx}
                  act={act}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
      {q && matches.length === 0 && <p className="px-4 py-6 text-center text-sm text-muted-foreground">nothing matches.</p>}
      {shown.length < matches.length && (
        <div className="border-t px-4 py-2 text-center">
          <button type="button" className={cn(LINK, "text-sm text-muted-foreground")} onClick={() => setAll(true)}>
            show all {matches.length}
          </button>
        </div>
      )}
    </Panel>
  );
}
