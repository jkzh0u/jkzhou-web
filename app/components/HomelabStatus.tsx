"use client";

import { Fragment, useEffect, useState, type ReactNode } from "react";
import type { Deploy, ServiceStatus, Status } from "@/lib/status";
import type { PageViews, Visits } from "@/lib/visits";
import Link from "next/link";
import VisitsChart from "./VisitsChart";

const ENDPOINT = "/api/status";
const POLL_MS = 60_000;
const TICK_MS = 15_000;

const LINK_CLASS =
  "underline decoration-neutral-300 underline-offset-4 transition-colors hover:decoration-neutral-800";

function ago(iso: string, now: number) {
  const minutes = Math.floor((now - Date.parse(iso)) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours} hr ago` : `${Math.floor(hours / 24)} d ago`;
}

function elapsed(iso: string, now: number) {
  const minutes = Math.max(0, Math.floor((now - Date.parse(iso)) / 60_000));
  if (minutes < 1) return "under a minute";
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hr ${minutes % 60} min`;
  return `${Math.floor(hours / 24)} d ${hours % 24} hr`;
}

function seconds(total: number) {
  return total < 60 ? `${total} s` : `${Math.floor(total / 60)} min ${total % 60} s`;
}

function Dot({ up, pulse = false }: { up: boolean; pulse?: boolean }) {
  const color = up ? "bg-emerald-600" : "bg-red-600";
  return (
    <span className="relative flex size-2 shrink-0" aria-hidden="true">
      {pulse && (
        <span className={`absolute inline-flex size-full animate-ping rounded-full opacity-60 motion-reduce:hidden ${color}`} />
      )}
      <span className={`relative inline-flex size-2 rounded-full ${color}`} />
    </span>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-14">
      <h2 className="text-xl font-semibold sm:text-2xl">{title}</h2>
      {children}
    </section>
  );
}

// The "visitors" lane of the homelab diagram, with requests moving through it while the site is up
function Route({ items }: { items: ServiceStatus[] }) {
  const hosted = items.filter((item) => item.id !== "media");
  const up = hosted.filter((item) => item.up).length;
  const nodes = [
    { label: "you", note: "in a browser" },
    { label: "cloudflare", note: "answers for jkzhou.ca" },
    { label: "nginx proxy manager", note: "at home, routes by domain", home: true },
    { label: "docker", note: `at home, ${up} of ${hosted.length} sites up`, home: true },
  ];

  return (
    <ol className="mt-6 flex flex-col sm:flex-row sm:items-stretch" aria-label="how a visit gets to my server">
      {nodes.map((node, i) => (
        <Fragment key={node.label}>
          {i > 0 && (
            <li
              className="relative h-6 w-px self-center bg-neutral-300 sm:h-px sm:w-auto sm:min-w-6 sm:flex-1"
              aria-hidden="true"
            >
              {up > 0 && (
                <span
                  className="route-dot absolute size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-emerald-600"
                  style={{ animationDelay: `${(i - 1) * 0.9}s`, animationFillMode: "backwards" }}
                />
              )}
            </li>
          )}
          <li
            className={`border px-3 py-2.5 ${
              node.home ? "border-neutral-800 bg-neutral-900 text-white" : "border-neutral-300 bg-white text-neutral-800"
            }`}
          >
            <p className="text-sm font-medium">{node.label}</p>
            <p className={`mt-0.5 text-xs ${node.home ? "text-neutral-400" : "text-neutral-500"}`}>{node.note}</p>
          </li>
        </Fragment>
      ))}
    </ol>
  );
}

function Services({ items }: { items: ServiceStatus[] }) {
  return (
    <ul className="mt-6 border-t border-neutral-200">
      {items.map((item) => (
        <li key={item.id} className="flex items-center gap-3 border-b border-neutral-200 py-3.5">
          <Dot up={item.up} />
          <div className="min-w-0 flex-1 sm:flex sm:items-baseline sm:gap-3">
            {item.id === "media" ? (
              <p className="text-neutral-900">{item.name}</p>
            ) : (
              <a href={item.url} className={`text-neutral-900 ${LINK_CLASS}`}>
                {item.name}
              </a>
            )}
            <p className="text-sm text-neutral-500">{item.note}</p>
          </div>
          <p className="shrink-0 text-right text-sm text-neutral-500 tabular-nums">
            {item.up ? (
              <>
                <span className="text-neutral-900">up</span>
                <span className="ml-3 inline-block min-w-14">{item.ms} ms</span>
              </>
            ) : (
              <span className="text-red-700">not answering</span>
            )}
          </p>
        </li>
      ))}
    </ul>
  );
}

const RESULTS: Record<Deploy["result"], string> = {
  running: "deploying right now",
  success: "it worked",
  failure: "it failed",
  cancelled: "cancelled",
};

function LastDeploy({ deploy, now }: { deploy: Deploy; now: number }) {
  return (
    <>
      <p className="mt-3 text-lg leading-relaxed break-words text-neutral-800">{deploy.message}</p>
      <p className="mt-2 text-sm leading-relaxed text-neutral-500">
        <a
          href={deploy.commitUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={`font-mono text-neutral-800 ${LINK_CLASS}`}
        >
          {deploy.sha}
        </a>
        {" · "}
        {ago(deploy.startedAt, now)}
        {" · "}
        <span className={deploy.result === "failure" ? "text-red-700" : undefined}>{RESULTS[deploy.result]}</span>
        {deploy.duration !== null && ` · took ${seconds(deploy.duration)}`}
      </p>
    </>
  );
}

const TOP_PAGES = 8;

function PageRows({ pages }: { pages: PageViews[] }) {
  return (
    <ul>
      {pages.map(({ page, views }) => (
        <li key={page} className="flex items-baseline gap-4 border-b border-neutral-200 py-3">
          <p className="min-w-0 flex-1 break-words text-neutral-900">
            {page.startsWith("/") ? (
              <Link href={page} prefetch={false} className={LINK_CLASS}>
                {page === "/" ? "home" : page.slice(1)}
              </Link>
            ) : (
              "everything else"
            )}
          </p>
          <p className="shrink-0 text-sm text-neutral-500 tabular-nums">
            {views.toLocaleString("en-CA")} {views === 1 ? "view" : "views"}
          </p>
        </li>
      ))}
    </ul>
  );
}

function TopPages({ pages }: { pages: PageViews[] }) {
  // the leftovers go last, however many there are
  const sorted = [...pages.filter(({ page }) => page.startsWith("/")), ...pages.filter(({ page }) => !page.startsWith("/"))];
  const rest = sorted.slice(TOP_PAGES);
  return (
    <>
      <h3 className="mt-10 text-neutral-900">where people go</h3>
      {sorted.length > 0 ? (
        <>
          <p className="mt-1 text-sm text-neutral-500">page views over the last 30 days</p>
          <div className="mt-3 border-t border-neutral-200">
            <PageRows pages={sorted.slice(0, TOP_PAGES)} />
          </div>
          {rest.length > 0 && (
            <details className="mt-3 text-sm text-neutral-500">
              <summary className="w-fit cursor-pointer transition-colors hover:text-neutral-900">
                {rest.length} more
              </summary>
              <div className="mt-3 border-t border-neutral-200 text-base">
                <PageRows pages={rest} />
              </div>
            </details>
          )}
        </>
      ) : (
        <p className="mt-2 text-sm text-neutral-500">nothing here yet. the list starts with the next page view.</p>
      )}
    </>
  );
}

function VisitCount({ visits }: { visits: Visits }) {
  if (visits.state !== "ok") {
    return <p className="mt-3 text-neutral-500">the counter isn&apos;t running right now, so there&apos;s no number to show.</p>;
  }
  return (
    <>
      <p className="mt-3 flex flex-wrap items-baseline gap-x-3">
        <span className="text-5xl font-semibold text-neutral-900 sm:text-6xl">{visits.total.toLocaleString("en-CA")}</span>
        <span className="text-neutral-500">total visits</span>
      </p>
      <h3 className="mt-10 text-neutral-900">visits per day</h3>
      {visits.days.length > 0 ? (
        <VisitsChart days={visits.days} today={visits.today} />
      ) : (
        <p className="mt-2 text-sm text-neutral-500">nothing to draw yet. the chart starts with the next visit.</p>
      )}
      <TopPages pages={visits.pages} />
      <p className="mt-5 max-w-3xl text-sm leading-relaxed text-neutral-500">
        the chart is counted on my own server. a visit is someone opening this site in a new tab, or coming here from
        another site. moving between pages or reloading doesn&apos;t add to it, but does count as a page view. it only covers jkzhou.ca, not opento or
        ABCanto, and days are in toronto time. there are no cookies, I only keep daily totals, and browsers that ask not
        to be tracked aren&apos;t counted.
      </p>
    </>
  );
}

export default function HomelabStatus() {
  const [status, setStatus] = useState<Status | null>(null);
  const [failed, setFailed] = useState(false);
  // the server's clock, so a visitor's wrong one doesn't put deploys in the future
  const [now, setNow] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let offset = 0;
    let loadedAt = 0;

    async function load() {
      loadedAt = Date.now();
      try {
        const response = await fetch(ENDPOINT, { cache: "no-store" });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data: Status = await response.json();
        if (cancelled) return;
        offset = Date.parse(data.now) - Date.now();
        setStatus(data);
        setNow(Date.now() + offset);
        setFailed(false);
      } catch {
        if (!cancelled) setFailed(true);
      }
    }

    // a tab in the background stops asking, and catches up when it is opened again
    function loadIfDue() {
      if (!document.hidden && Date.now() - loadedAt >= POLL_MS) load();
    }

    load();
    const timer = setInterval(() => {
      setNow(Date.now() + offset);
      loadIfDue();
    }, TICK_MS);
    document.addEventListener("visibilitychange", loadIfDue);
    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", loadIfDue);
    };
  }, []);

  if (!status) {
    return (
      <p className="mt-12 min-h-[60rem] text-neutral-500" role="status">
        {failed ? "can't reach my server right now. trying again in a minute." : "checking..."}
      </p>
    );
  }

  const { services, deploy, visits } = status;
  const down = services?.items.filter((item) => !item.up) ?? [];
  const summary = failed
    ? "lost touch with my server. this is the last I heard."
    : !services
      ? "the checks aren't running right now"
      : down.length === 0
        ? "everything is up"
        : `${down.map((item) => item.name).join(" and ")} ${down.length === 1 ? "isn't" : "aren't"} answering`;

  return (
    <>
      <div className="mt-12 flex flex-wrap items-center gap-x-3 gap-y-1">
        <Dot up={!failed && services !== null && down.length === 0} pulse={!failed} />
        <p className="text-lg text-neutral-900" role="status">
          {summary}
        </p>
        {services && <p className="text-sm text-neutral-500">checked {ago(services.checkedAt, now)}</p>}
      </div>

      {services && (
        <>
          {!failed && <Route items={services.items} />}
          <Services items={services.items} />
          <p className="mt-3 text-sm text-neutral-500">
            times are from my server to each public address and back, so yours will be different.
          </p>
        </>
      )}

      <Section title="visitors">
        <VisitCount visits={visits} />
      </Section>

      <div className="grid gap-x-10 sm:grid-cols-2">
        <Section title="last deploy">
          {deploy ? (
            <LastDeploy deploy={deploy} now={now} />
          ) : (
            <p className="mt-3 text-neutral-500">github isn&apos;t telling me right now.</p>
          )}
        </Section>
        <Section title="this container">
          <p className="mt-3 text-lg text-neutral-800">up for {elapsed(status.startedAt, now)}</p>
          <p className="mt-2 text-sm leading-relaxed text-neutral-500">
            that&apos;s since its last restart. every deploy replaces it, so this starts over each time I push.
          </p>
        </Section>
      </div>
    </>
  );
}
