import "server-only";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { COUNTING } from "@/lib/counting";

// The site's own visitor counter: one row per day, and one per page per day, in a small SQLite
// file. It holds totals only,
// nothing about who visited.
//
// VISITS_DB_PATH is where the file lives. In production its folder has to exist already (a docker
// volume): the container is replaced on every deploy, so a folder made here would look fine and
// then lose the numbers. Without the volume the counter is off and the site carries on.
const PRODUCTION = process.env.NODE_ENV === "production";
const RETRY_MS = 60_000;
const WINDOW_DAYS = 30;

// Visits from before this counter. Added when the total is read, never stored, so the daily chart
// only holds days counted here.
const EARLIER_VISITS = 3910;

export type VisitDay = { date: string; visits: number; views: number };

export type PageViews = { page: string; views: number };

export type Visits =
  | {
      state: "ok";
      today: string;
      /** Every visit so far */
      total: number;
      /** Every day from the first one counted to today, at most WINDOW_DAYS of them */
      days: VisitDay[];
      /** Views of each page over the last WINDOW_DAYS, most viewed first (see lib/pages.ts) */
      pages: PageViews[];
    }
  | { state: "unavailable" };

// The part of node:sqlite used here. The installed @types/node (20) doesn't describe the module yet.
type Row = Record<string, unknown>;
type Database = {
  exec(sql: string): void;
  prepare(sql: string): {
    run(...values: (string | number)[]): unknown;
    get(...values: (string | number)[]): Row | undefined;
    all(...values: (string | number)[]): Row[];
  };
  close(): void;
};
type Sqlite = { DatabaseSync: new (file: string, options: { timeout: number }) => Database };

let database: Database | null = null;
let retryAt = 0;

function fail(error: unknown) {
  console.error("visits: counter is off,", error instanceof Error ? error.message : "unknown error");
  try {
    database?.close();
  } catch {
    // already closed
  }
  database = null;
  retryAt = Date.now() + RETRY_MS;
}

// Runs work on the database, opening it on first use. Returns null when it can't be used.
function withDatabase<T>(work: (db: Database) => T): T | null {
  if (!database && Date.now() < retryAt) return null;
  try {
    if (!database) {
      const file = process.env.VISITS_DB_PATH || (PRODUCTION ? "/data/visits.db" : ".data/visits.db");
      if (!PRODUCTION) mkdirSync(path.dirname(file), { recursive: true });
      // asked for at runtime so the bundler never sees it
      const sqlite = process.getBuiltinModule("node:sqlite") as Sqlite | undefined;
      if (!sqlite) throw new Error("this version of node has no node:sqlite");
      // queries block the server, so don't wait long for a lock
      database = new sqlite.DatabaseSync(file, { timeout: 500 });
      database.exec(`
        PRAGMA journal_mode = WAL;
        PRAGMA synchronous = NORMAL;
        CREATE TABLE IF NOT EXISTS days (
          day TEXT PRIMARY KEY,
          views INTEGER NOT NULL,
          visits INTEGER NOT NULL
        ) STRICT, WITHOUT ROWID;
        CREATE TABLE IF NOT EXISTS pages (
          day TEXT NOT NULL,
          page TEXT NOT NULL,
          views INTEGER NOT NULL,
          PRIMARY KEY (day, page)
        ) STRICT, WITHOUT ROWID;
        BEGIN IMMEDIATE;
        COMMIT;
      `); // the empty write fails here if the file is read-only
    }
    return work(database);
  } catch (error) {
    fail(error);
    return null;
  }
}

const torontoDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const today = () => torontoDay.format(new Date());

function addDays(date: string, days: number) {
  const moved = new Date(`${date}T00:00:00Z`);
  moved.setUTCDate(moved.getUTCDate() + days);
  return moved.toISOString().slice(0, 10);
}

export function recordView(page: string, isVisit: boolean) {
  withDatabase((db) => {
    const day = today();
    // both or neither: if one fails, closing the database undoes the other
    db.exec("BEGIN IMMEDIATE");
    db.prepare(
      `INSERT INTO days (day, views, visits) VALUES (?, 1, ?)
       ON CONFLICT (day) DO UPDATE SET views = views + 1, visits = visits + excluded.visits`,
    ).run(day, isVisit ? 1 : 0);
    db.prepare(
      `INSERT INTO pages (day, page, views) VALUES (?, ?, 1)
       ON CONFLICT (day, page) DO UPDATE SET views = views + 1`,
    ).run(day, page);
    db.exec("COMMIT");
  });
}

export function readVisits(): Visits {
  if (!COUNTING) return { state: "unavailable" };
  const end = today();
  const start = addDays(end, 1 - WINDOW_DAYS);

  return (
    withDatabase((db): Visits => {
      const all = db.prepare("SELECT min(day) AS day, coalesce(sum(visits), 0) AS visits FROM days").get();
      const since = typeof all?.day === "string" ? all.day : null;
      const rows = new Map(
        db
          .prepare("SELECT day, views, visits FROM days WHERE day BETWEEN ? AND ?")
          .all(start, end)
          .map((row) => [String(row.day), { views: Number(row.views), visits: Number(row.visits) }]),
      );

      // A day without a row is a real zero once counting has begun, and unknown before that
      const days: VisitDay[] = [];
      if (since) {
        for (let date = since > start ? since : start; date <= end; date = addDays(date, 1)) {
          days.push({ date, visits: 0, views: 0, ...rows.get(date) });
        }
      }

      const pages = db
        .prepare(
          `SELECT page, sum(views) AS views FROM pages WHERE day BETWEEN ? AND ?
           GROUP BY page ORDER BY views DESC, page`,
        )
        .all(start, end)
        .map((row) => ({ page: String(row.page), views: Number(row.views) }));

      return {
        state: "ok",
        today: end,
        total: EARLIER_VISITS + Number(all?.visits ?? 0),
        days,
        pages,
      };
    }) ?? { state: "unavailable" }
  );
}
