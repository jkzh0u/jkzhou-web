import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import C62Listen from "../../../components/C62Listen";

// Only the C62 has a listening console
const LISTEN_SLUG = "c62";

export const dynamicParams = false;

export function generateStaticParams() {
  return [{ slug: LISTEN_SLUG }];
}

const TITLE = "listen";
const DESCRIPTION =
  "hear the C62 on your computer over the programming cable, with the talkgroup, who's talking, a call history and recordings, and flash it from the same page.";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  if (slug !== LISTEN_SLUG) return { title: "page not found" };
  return pageMetadata({ title: TITLE, description: DESCRIPTION, path: `/projects/${slug}/listen` });
}

export default async function ListenRoute({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (slug !== LISTEN_SLUG) notFound();

  // The console covers the whole window, the site's own bar and footer too
  return (
    <main>
      <h1 className="sr-only">{TITLE}</h1>
      <C62Listen />
    </main>
  );
}
