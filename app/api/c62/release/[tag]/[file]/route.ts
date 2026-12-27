import { NextResponse } from "next/server";

// A Super62 release file, passed through: GitHub's release downloads don't
// allow other sites' pages to fetch them. Only these files, from this repo.

const FILES = new Set(["super62.bin", "dsp_firmware.bin", "lang.bin", "SHA256SUMS.txt"]);
const DOWNLOAD = "https://github.com/jkzh0u/Super62/releases/download/";

export async function GET(_req: Request, ctx: { params: Promise<{ tag: string; file: string }> }) {
  const { tag, file } = await ctx.params;
  if (!/^[\w.-]{1,64}$/.test(tag) || !FILES.has(file))
    return NextResponse.json({ error: "not a release file" }, { status: 404 });
  try {
    const res = await fetch(`${DOWNLOAD}${encodeURIComponent(tag)}/${file}`, { cache: "force-cache" });
    if (!res.ok) return NextResponse.json({ error: `github answered ${res.status}` }, { status: res.status === 404 ? 404 : 502 });
    const body = await res.arrayBuffer();
    return new NextResponse(body, {
      headers: {
        "Content-Type": file.endsWith(".txt") ? "text/plain; charset=utf-8" : "application/octet-stream",
        "Cache-Control": "public, max-age=3600",
      },
    });
  } catch {
    return NextResponse.json({ error: "github could not be reached" }, { status: 502 });
  }
}
