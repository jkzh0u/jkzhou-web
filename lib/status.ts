import "server-only";
import { readVisits, type Visits } from "@/lib/visits";

// Everything behind the homelab status page. Each source is cached in memory and fails on its own.

export type ServiceStatus = { id: string; name: string; url: string; note: string; up: boolean; ms: number | null };

export type Deploy = {
  message: string;
  sha: string;
  commitUrl: string;
  startedAt: string;
  result: "running" | "success" | "failure" | "cancelled";
  /** Seconds, once finished */
  duration: number | null;
};

export type Status = {
  now: string;
  /** When this container's server process started */
  startedAt: string;
  services: { checkedAt: string; items: ServiceStatus[] } | null;
  deploy: Deploy | null;
  visits: Visits;
};

const TIMEOUT_MS = 5_000;
const REPO = "jkzh0u/jkzhou-web";
const RUNS = `https://api.github.com/repos/${REPO}/actions/workflows/build.yml/runs?branch=main&per_page=1`;

const SERVICES = [
  { id: "site", name: "jkzhou.ca", url: "https://jkzhou.ca", note: "this site" },
  { id: "opento", name: "opento", url: "https://opento.jkzhou.ca", note: "live toronto dashboard" },
  { id: "abcanto", name: "ABCanto", url: "https://abcanto.jkzhou.ca", note: "cantonese word finder" },
  {
    id: "media",
    name: "media",
    url: "https://assets.jkzhou.ca",
    note: "photos and videos, on cloudflare r2",
    // the bucket has nothing at its root
    check: "https://assets.jkzhou.ca/homepage/photoofme.jpg",
  },
];

// One request at a time per source, and none again until ttl has passed, whether it worked or not.
// After a failure the last good answer is kept for up to maxAge.
function cached<T>(name: string, ttl: number, maxAge: number, load: () => Promise<T>) {
  let last: { value: T; at: number } | null = null;
  let nextAt = 0;
  let pending: Promise<void> | null = null;

  return async (): Promise<T | null> => {
    if (Date.now() >= nextAt) {
      pending ??= load()
        .then((value) => {
          last = { value, at: Date.now() };
        })
        .catch((error) => console.error(`status: ${name} failed,`, error instanceof Error ? error.message : "unknown"))
        .finally(() => {
          nextAt = Date.now() + ttl;
          pending = null;
        });
      await pending;
    }
    return last && Date.now() - last.at <= maxAge ? last.value : null;
  };
}

async function check({ check: target, ...service }: (typeof SERVICES)[number]): Promise<ServiceStatus> {
  const start = performance.now();
  try {
    const res = await fetch(target ?? service.url, {
      method: "HEAD",
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return { ...service, up: res.ok, ms: res.ok ? Math.round(performance.now() - start) : null };
  } catch {
    return { ...service, up: false, ms: null };
  }
}

const getServices = cached("services", 55_000, 120_000, async () => {
  const items = await Promise.all(SERVICES.map(check));
  return { checkedAt: new Date().toISOString(), items };
});

type Run = {
  head_sha: string;
  display_title: string;
  status: string;
  conclusion: string | null;
  run_started_at: string;
  updated_at: string;
  head_commit: { message: string } | null;
};

function deployResult(run: Run): Deploy["result"] {
  if (run.status !== "completed") return "running";
  if (run.conclusion === "success" || run.conclusion === "cancelled") return run.conclusion;
  return "failure";
}

const getDeploy = cached("github", 5 * 60_000, 60 * 60_000, async (): Promise<Deploy> => {
  const res = await fetch(RUNS, {
    headers: { Accept: "application/vnd.github+json" },
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const run = ((await res.json()) as { workflow_runs: Run[] }).workflow_runs[0];
  if (!run) throw new Error("no runs");
  const result = deployResult(run);
  return {
    message: (run.head_commit?.message ?? run.display_title).split("\n")[0],
    sha: run.head_sha.slice(0, 7),
    commitUrl: `https://github.com/${REPO}/commit/${run.head_sha}`,
    startedAt: run.run_started_at,
    result,
    duration:
      result === "running" ? null : Math.round((Date.parse(run.updated_at) - Date.parse(run.run_started_at)) / 1000),
  };
});

const getVisits = cached("visits", 10_000, 15_000, async () => readVisits());

export async function getStatus(): Promise<Status> {
  const [services, deploy, visits] = await Promise.all([getServices(), getDeploy(), getVisits()]);
  const now = Date.now();
  return {
    now: new Date(now).toISOString(),
    startedAt: new Date(now - process.uptime() * 1000).toISOString(),
    services,
    deploy,
    visits: visits ?? { state: "unavailable" },
  };
}
