import { NextResponse } from "next/server";
import { getStatus } from "@/lib/status";

// Numbers for /projects/homelab/status. The caching is per source, in lib/status.ts.
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(await getStatus(), { headers: { "Cache-Control": "no-store" } });
}
