import { notFound } from "next/navigation";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { pageMetadata } from "@/lib/seo";
import { flashingSections, flashingIntro, flashingNote } from "@/data/c62Flashing";
import InstructionGuide from "../../../components/InstructionGuide";
import InlineText from "../../../components/InlineText";
import C62PageLinks from "../../../components/C62PageLinks";

// Only the C62 has flashing instructions
const FLASHING_SLUG = "c62";

export const dynamicParams = false;

export function generateStaticParams() {
  return [{ slug: FLASHING_SLUG }];
}

const TITLE = "flashing the C62";
const DESCRIPTION =
  "back up the C62 and flash Super62 and your channel list from your browser, or step by step with cskburn on macOS, Linux and Windows.";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  if (slug !== FLASHING_SLUG) return { title: "page not found" };
  return pageMetadata({ title: TITLE, description: DESCRIPTION, path: `/projects/${slug}/flashing` });
}

export default async function FlashingRoute({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (slug !== FLASHING_SLUG) notFound();

  return (
    <main className="min-h-screen bg-background px-4 pt-24 pb-24 text-foreground sm:px-10 sm:pt-28 lg:px-28 lg:pt-32 xl:px-44 2xl:px-60">
      <div className="mx-auto max-w-7xl">
        <Link
          href={`/projects/${slug}`}
          className="load-reveal inline-flex items-center gap-1.5 text-neutral-500 transition-colors hover:text-neutral-900"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Super62
        </Link>
        <h1 className="load-reveal mt-4 text-4xl font-semibold sm:text-5xl">{TITLE}</h1>
        <p
          className="load-reveal mt-3 max-w-3xl text-lg leading-relaxed text-neutral-500"
          style={{ animationDelay: "0.12s" }}
        >
          {flashingIntro}
        </p>
        <p
          className="load-reveal mt-5 max-w-3xl border-l-2 border-neutral-300 pl-4 leading-relaxed text-neutral-500"
          style={{ animationDelay: "0.16s" }}
        >
          <InlineText text={flashingNote} />
        </p>

        <section id="browser" className="mt-16 scroll-mt-28">
          <p className="font-mono text-sm text-neutral-400">the easy way</p>
          <h2 className="mt-2 text-3xl font-semibold sm:text-4xl">from your browser</h2>
          <p className="mt-3 max-w-3xl text-lg leading-relaxed text-neutral-600">
            Chrome or Edge on a computer, over the programming cable. nothing to install. the flasher is in the radio&apos;s
            console, next to listening, on two pages: one backs up the radio and writes Super62, the other edits your
            channel list in a table and writes it. help with lists is on the{" "}
            <Link href={`/projects/${slug}/channels`} className="underline underline-offset-2 hover:text-neutral-950">
              channel lists
            </Link>{" "}
            page.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href={`/projects/${slug}/listen#firmware`}
              className="inline-block bg-neutral-900 px-5 py-2.5 text-white transition-opacity hover:opacity-80"
            >
              flash the firmware
            </Link>
            <Link
              href={`/projects/${slug}/listen#channels`}
              className="inline-block border border-neutral-900 px-5 py-2.5 text-neutral-900 transition-opacity hover:opacity-70"
            >
              write a channel list
            </Link>
          </div>
        </section>

        <section id="cskburn" className="mt-24 scroll-mt-28 border-t border-neutral-900 pt-10">
          <p className="font-mono text-sm text-neutral-400">or</p>
          <h2 className="mt-2 text-3xl font-semibold sm:text-4xl">with cskburn</h2>
          <p className="mt-3 max-w-3xl text-lg leading-relaxed text-neutral-600">
            step by step from the command line, on macOS, Linux and Windows. about 15 minutes the first time, and the way
            to build your own firmware.
          </p>
          <InstructionGuide sections={flashingSections} />
        </section>
        <C62PageLinks current="flashing" />
      </div>
    </main>
  );
}
