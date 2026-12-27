import { COUNTING } from "@/lib/counting";
import { countedPage } from "@/lib/pages";
import { fromThisSite, rateLimiter } from "@/lib/requestGuard";
import { recordView } from "@/lib/visits";

// Adds one page view to today's total (see VisitCounter.tsx for what makes it a visit too).
// It takes no body, and stores which page it was but no address or browser. The answer is always an empty 204,
// counted or not, so there is nothing to learn from it.

const MINUTE = 60_000;
const PER_CLIENT = 40;
const EVERYONE = 1200;
const BOTS =
  /bot|crawl|spider|slurp|scrape|preview|facebookexternalhit|headless|lighthouse|pagespeed|pingdom|uptime|monitor|curl|wget|python|java\/|okhttp|axios|node|go-http|libwww|phantom/i;

const overLimit = rateLimiter({ windowMs: MINUTE, perClient: PER_CLIENT, everyone: EVERYONE });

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
