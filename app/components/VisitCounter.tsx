"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { COUNTING } from "@/lib/counting";

// Tells the server about each page view, so I can count visits without cookies or a third party.
//
// A visit is a page view that opens the site in a new tab or arrives from another site. Moving
// between pages, reloading, going back and opening my own links in new tabs are page views only.

const SEEN = "visited";

// Outside the component so strict mode's second effect run doesn't count again
let lastPath: string | null = null;

function isVisit() {
  let seen = false;
  try {
    // only marks that this tab has been here; the browser drops it when the tab closes
    seen = sessionStorage.getItem(SEEN) === "1";
    sessionStorage.setItem(SEEN, "1");
  } catch {
    // storage is blocked: this tab looks new on every full page load
  }

  const referrer = document.referrer && URL.canParse(document.referrer) ? new URL(document.referrer).host : "";
  if (referrer === location.host) return false;

  const [navigation] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
  // a reload keeps the original referrer, so it would look like another arrival
  const arrived = referrer !== "" && navigation?.type === "navigate";
  return !seen || arrived;
}

function count(path: string) {
  if (path === lastPath) return;
  const firstView = lastPath === null;
  lastPath = path;

  try {
    const url = `/api/count?page=${encodeURIComponent(path)}${firstView && isVisit() ? "&visit=1" : ""}`;
    if (!navigator.sendBeacon?.(url)) fetch(url, { method: "POST", keepalive: true }).catch(() => {});
  } catch {
    // never let counting break a page
  }
}

function optedOut() {
  const { doNotTrack, webdriver, globalPrivacyControl } = navigator as Navigator & { globalPrivacyControl?: boolean };
  return doNotTrack === "1" || globalPrivacyControl === true || webdriver;
}

export default function VisitCounter() {
  const pathname = usePathname();

  useEffect(() => {
    if (!COUNTING || optedOut()) return;
    // Chrome can load a page before it is opened: wait until someone is really looking at it
    if ((document as Document & { prerendering?: boolean }).prerendering) {
      const onShow = () => count(pathname);
      document.addEventListener("prerenderingchange", onShow, { once: true });
      return () => document.removeEventListener("prerenderingchange", onShow);
    }
    count(pathname);
  }, [pathname]);

  return null;
}
