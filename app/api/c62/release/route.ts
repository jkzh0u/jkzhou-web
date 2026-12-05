import { NextResponse } from "next/server";

// The latest Super62 release, for the loader. GitHub's API allows the browser,
// but asking here keeps its hourly limit off the visitors.

const LATEST = "https://api.github.com/repos/jkzh0u/Super62/releases/latest";

export async function GET() {
  try {
    const res = await fetch(LATEST, {
      headers: { Accept: "application/vnd.github+json" },
      next: { revalidate: 600 },
    });
    if (!res.ok) return NextResponse.json({ error: `github answered ${res.status}` }, { status: 502 });
    const release = (await res.json()) as { tag_name?: string; name?: string };
    if (!release.tag_name) return NextResponse.json({ error: "no release" }, { status: 502 });
    return NextResponse.json(
      { tag: release.tag_name, name: release.name || release.tag_name },
      { headers: { "Cache-Control": "public, max-age=600" } },
    );
  } catch {
    return NextResponse.json({ error: "github could not be reached" }, { status: 502 });
  }
}
