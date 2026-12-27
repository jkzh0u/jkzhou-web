import { createHmac, randomBytes } from "node:crypto";
import { SITE_URL } from "@/lib/site";

// Counts requests per client in fixed windows, in memory only. The address is hashed with a key that
// is made at startup and never leaves this process, and the map is emptied every window.
export function rateLimiter({ windowMs, perClient, everyone }: { windowMs: number; perClient: number; everyone: number }) {
  const key = randomBytes(32);
  const clients = new Map<string, number>();
  let windowEnds = 0;
  let total = 0;

  return function overLimit(request: Request) {
    const now = Date.now();
    if (now >= windowEnds) {
      clients.clear();
      total = 0;
      windowEnds = now + windowMs;
    }
    // Cloudflare sets cf-connecting-ip itself, replacing anything the visitor sent. Without it, the
    // last x-forwarded-for entry is the one nginx added. Someone who reaches the server around
    // Cloudflare could fake the first, which is what the limit for everyone is for.
    const address =
      request.headers.get("cf-connecting-ip") ?? request.headers.get("x-forwarded-for")?.split(",").pop()?.trim() ?? "";
    const client = createHmac("sha256", key).update(address).digest("base64");
    const count = (clients.get(client) ?? 0) + 1;
    if (count > perClient || total >= everyone) return true;
    clients.set(client, count);
    total += 1;
    return false;
  };
}

export function fromThisSite(request: Request) {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return false;
  const origin = request.headers.get("origin");
  if (!origin || !URL.canParse(origin)) return false;
  const { host } = new URL(origin);
  return host === new URL(SITE_URL).host || host === request.headers.get("host");
}
