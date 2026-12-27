import { createHmac, randomBytes } from "node:crypto";
import { COUNTING } from "@/lib/counting";
import { countedPage } from "@/lib/pages";
import { SITE_URL } from "@/lib/site";
import { recordView } from "@/lib/visits";

// Adds one page view to today's total (see VisitCounter.tsx for what makes it a visit too).
// It takes no body, and stores which page it was but no address or browser. The answer is always an empty 204,
// counted or not, so there is nothing to learn from it.

const MINUTE = 60_000;
const PER_CLIENT = 40;
const EVERYONE = 1200;
const BOTS =
  /bot|crawl|spider|slurp|scrape|preview|facebookexternalhit|headless|lighthouse|pagespeed|pingdom|uptime|monitor|curl|wget|python|java\/|okhttp|axios|node|go-http|libwww|phantom/i;

// Counts per client for the current minute, in memory only. The address is hashed with a key that
// is made at startup and never leaves this process, and the map is emptied every minute.
const key = randomBytes(32);
const clients = new Map<string, number>();
let windowEnds = 0;
let total = 0;

function overLimit(request: Request) {
  const now = Date.now();
  if (now >= windowEnds) {
    clients.clear();
    total = 0;
    windowEnds = now + MINUTE;
  }
  // Cloudflare sets cf-connecting-ip itself, replacing anything the visitor sent. Without it, the
  // last x-forwarded-for entry is the one nginx added. Someone who reaches the server around
  // Cloudflare could fake the first, which is what the limit for everyone is for.
  const address =
    request.headers.get("cf-connecting-ip") ?? request.headers.get("x-forwarded-for")?.split(",").pop()?.trim() ?? "";
  const client = createHmac("sha256", key).update(address).digest("base64");
  const count = (clients.get(client) ?? 0) + 1;
  if (count > PER_CLIENT || total >= EVERYONE) return true;
  clients.set(client, count);
  total += 1;
  return false;
}

function fromThisSite(request: Request) {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return false;
  const origin = request.headers.get("origin");
  if (!origin || !URL.canParse(origin)) return false;
  const { host } = new URL(origin);
  return host === new URL(SITE_URL).host || host === request.headers.get("host");
}

function shouldCount(request: Request) {
  const { headers } = request;
  if (!COUNTING) return false;
  if (Number(headers.get("content-length") ?? 0) > 0 || headers.has("transfer-encoding")) return false;
  if (headers.get("dnt") === "1" || headers.get("sec-gpc") === "1") return false;
  const agent = headers.get("user-agent");
  if (!agent || BOTS.test(agent)) return false;
  return fromThisSite(request) && !overLimit(request);
}

export async function POST(request: Request) {
  if (shouldCount(request)) {
    const { searchParams } = new URL(request.url);
    recordView(await countedPage(searchParams.get("page")), searchParams.get("visit") === "1");
  }
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}
