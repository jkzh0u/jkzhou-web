import "server-only";
import sitemap from "@/app/sitemap";

// The pages the visitor counter keeps apart: whatever is in the sitemap. Any other address (an
// unlisted page, a typo, something made up) is counted under OTHER, so the status page never shows
// a page I haven't listed and nobody can fill the database with invented ones.
export const OTHER = "other";

const TTL_MS = 10 * 60_000;
let known: { paths: Set<string>; at: number } | null = null;

export async function countedPage(path: string | null) {
  if (!path) return OTHER;
  try {
    if (!known || Date.now() - known.at > TTL_MS) {
      const entries = await sitemap();
      known = { paths: new Set(entries.map(({ url }) => new URL(url).pathname)), at: Date.now() };
    }
    return known.paths.has(path) ? path : OTHER;
  } catch {
    return OTHER;
  }
}
