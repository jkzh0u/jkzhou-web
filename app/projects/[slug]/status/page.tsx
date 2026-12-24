import { notFound } from "next/navigation";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { pageMetadata } from "@/lib/seo";
import HomelabStatus from "../../../components/HomelabStatus";

// Only the homelab has a status page
const STATUS_SLUG = "homelab";

export const dynamicParams = false;

export function generateStaticParams() {
  return [{ slug: STATUS_SLUG }];
}

const TITLE = "homelab status";
const DESCRIPTION =
  "what's running on the server in my house right now: my sites, the last deploy, and how many visits this site gets.";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  if (slug !== STATUS_SLUG) return { title: "page not found" };
  return pageMetadata({ title: TITLE, description: DESCRIPTION, path: `/projects/${slug}/status` });
}

export default async function StatusRoute({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (slug !== STATUS_SLUG) notFound();

  return (
    <main className="min-h-screen bg-background px-4 pt-24 pb-24 text-foreground sm:px-10 sm:pt-28 lg:px-28 lg:pt-32 xl:px-44 2xl:px-60">
      <div className="mx-auto max-w-5xl">
        <Link
          href={`/projects/${slug}`}
          className="load-reveal inline-flex items-center gap-1.5 text-neutral-500 transition-colors hover:text-neutral-900"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          homelab
        </Link>
        <h1 className="load-reveal mt-4 text-4xl font-semibold sm:text-5xl">{TITLE}</h1>
        <p
          className="load-reveal mt-3 max-w-3xl text-lg leading-relaxed text-neutral-500"
          style={{ animationDelay: "0.12s" }}
        >
          {DESCRIPTION}
        </p>
        <p
          className="load-reveal mt-5 max-w-3xl border-l-2 border-neutral-300 pl-4 leading-relaxed text-neutral-500"
          style={{ animationDelay: "0.16s" }}
        >
          the checks run on the same server they check. if my house loses power, this page goes down with everything
          else, so it can&apos;t tell you about that one.
        </p>
        <div className="load-reveal" style={{ animationDelay: "0.24s" }}>
          <HomelabStatus />
        </div>
      </div>
    </main>
  );
}
