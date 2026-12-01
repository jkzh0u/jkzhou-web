import { notFound } from "next/navigation";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { pageMetadata } from "@/lib/seo";
import ManualNav from "../../../components/ManualNav";
import C62PageLinks from "../../../components/C62PageLinks";
import { manual, type ManualPage } from "@/data/c62Manual";

// Only the C62 has a manual
const MANUAL_SLUG = "c62";

export const dynamicParams = false;

export function generateStaticParams() {
  return [{ slug: MANUAL_SLUG }];
}

const TITLE = "C62 manual";
const DESCRIPTION =
  "how to use Super62 on your C62: the keys, each mode, and calls and replay.";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  if (slug !== MANUAL_SLUG) return { title: "page not found" };
  return pageMetadata({ title: TITLE, description: DESCRIPTION, path: `/projects/${slug}/manual` });
}

// In manual text, {name} is a key on the radio and [label](/path) is a link
function KeyText({ text }: { text: string }) {
  const parts = text.split(/(\{[^}]+\}|\[[^\]]+\]\([^)\s]+\))/g);
  return (
    <>
      {parts.map((part, i) => {
        const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(part);
        if (link) {
          return (
            <Link
              key={i}
              href={link[2]}
              className="text-neutral-800 underline decoration-neutral-300 underline-offset-4 transition-colors hover:decoration-neutral-800"
            >
              {link[1]}
            </Link>
          );
        }
        const match = /^\{([^}]+)\}$/.exec(part);
        if (!match) return part;
        const name = match[1];
        const tone =
          name === "green"
            ? "border-emerald-600 text-emerald-700"
            : name === "red"
              ? "border-red-600 text-red-700"
              : "border-neutral-300 text-neutral-700";
        return (
          <kbd
            key={i}
            className={`mx-0.5 inline-block min-w-[1.7em] border border-b-2 bg-neutral-50 px-1.5 text-center font-mono text-[0.8em] leading-normal ${tone}`}
          >
            {name === "up" ? "▲" : name === "down" ? "▼" : name}
          </kbd>
        );
      })}
    </>
  );
}

function ManualTableView({ page }: { page: ManualPage }) {
  if (!page.table) return null;
  return (
    <div className="my-4 overflow-x-auto">
      <table className="w-full border-collapse border border-neutral-300 text-left text-sm">
        <thead>
          <tr className="bg-neutral-100">
            {page.table.columns.map((column) => (
              <th key={column} scope="col" className="border border-neutral-300 px-3 py-1.5 font-semibold">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {page.table.rows.map((row) => (
            <tr key={row.join("|")} className="align-top">
              {row.map((cell, i) => (
                <td
                  key={i}
                  className={
                    i === 0
                      ? "border border-neutral-300 bg-neutral-50 px-3 py-1.5 font-medium whitespace-nowrap"
                      : "border border-neutral-300 px-3 py-1.5 leading-6 text-neutral-700"
                  }
                >
                  <KeyText text={cell} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// "scan: hold 0..." is shown as a label with the explanation beside it, so each feature in a long
// page can be found by eye. Any other paragraph is plain text.
const LABEL = /^([A-Za-z0-9][A-Za-z0-9 .+/›-]{1,22}):\s+([\s\S]+)$/;

function ParagraphText({ paragraph }: { paragraph: string }) {
  const match = LABEL.exec(paragraph);
  if (!match) {
    return (
      <p className="my-3 text-[15px] leading-7 text-neutral-800">
        <KeyText text={paragraph} />
      </p>
    );
  }
  return (
    <div className="my-4 border-l-2 border-neutral-200 pl-4 md:grid md:grid-cols-[7.5rem_minmax(0,1fr)] md:gap-4">
      <p className="text-sm font-semibold text-neutral-900 md:pt-[3px]">{match[1]}</p>
      <p className="mt-0.5 text-[15px] leading-7 text-neutral-700 md:mt-0">
        <KeyText text={match[2]} />
      </p>
    </div>
  );
}

function Paragraphs({ paragraphs }: { paragraphs?: ManualPage["paragraphs"] }) {
  if (!paragraphs) return null;
  return (
    <>
      {paragraphs.map((paragraph) =>
        typeof paragraph === "string" ? (
          <div key={paragraph} className="max-w-3xl">
            <ParagraphText paragraph={paragraph} />
          </div>
        ) : (
          <pre
            key={paragraph.code}
            className="my-3 max-w-3xl overflow-x-auto border border-neutral-300 bg-neutral-50 px-3 py-2 font-mono text-[13px] leading-6 text-neutral-800"
          >
            {paragraph.code}
          </pre>
        ),
      )}
    </>
  );
}

function PageEntry({ page }: { page: ManualPage }) {
  return (
    <article id={page.id} className="scroll-mt-24">
      <h3 className="mt-8 mb-2 text-xl font-semibold">{page.title}</h3>
      <Paragraphs paragraphs={page.paragraphs} />
      <ManualTableView page={page} />
      {page.note && (
        <p className="my-3 max-w-4xl text-sm leading-6 text-neutral-600">
          <KeyText text={page.note} />
        </p>
      )}
    </article>
  );
}

export default async function ManualRoute({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (slug !== MANUAL_SLUG) notFound();

  return (
    <main className="min-h-screen bg-background px-4 pt-24 pb-24 text-foreground sm:px-10 sm:pt-28 lg:px-28 lg:pt-32 xl:px-44 2xl:px-60">
      <div className="mx-auto max-w-7xl">
        <Link
          href={`/projects/${slug}`}
          className="load-reveal inline-flex items-center gap-1.5 text-sm text-neutral-500 transition-colors hover:text-neutral-900"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Super62
        </Link>
        <h1 className="load-reveal mt-4 border-b border-neutral-300 pb-2 text-4xl font-semibold">{TITLE}</h1>
        <p className="load-reveal mt-2 text-sm text-neutral-500" style={{ animationDelay: "0.08s" }}>
          from Super62, the C62 firmware
        </p>
        <p
          className="load-reveal mt-4 max-w-4xl text-[15px] leading-7 text-neutral-800"
          style={{ animationDelay: "0.12s" }}
        >
          {DESCRIPTION}
        </p>

        <div
          className="load-reveal mt-8 grid grid-cols-1 gap-8 lg:grid-cols-[12rem_minmax(0,1fr)] lg:gap-12"
          style={{ animationDelay: "0.24s" }}
        >
          <div className="lg:sticky lg:top-28 lg:self-start">
            <ManualNav sections={manual.map(({ id, heading, pages }) => ({ id, heading, pages: pages.map((p) => ({ id: p.id, title: p.title })) }))} />
          </div>

          <div className="min-w-0">
            {manual.map((section) => (
              <section key={section.id} id={section.id} className="mt-14 scroll-mt-24 first:mt-0">
                <h2 className="mb-3 border-b border-neutral-300 pb-1 text-3xl font-semibold">
                  {section.heading}
                </h2>
                {section.paragraphs?.map((paragraph) => (
                  <p key={paragraph} className="my-3 max-w-4xl text-[15px] leading-7 text-neutral-800">
                    <KeyText text={paragraph} />
                  </p>
                ))}
                {section.pages.map((page) => (
                  <PageEntry key={page.id} page={page} />
                ))}
              </section>
            ))}
          </div>
        </div>
        <C62PageLinks current="manual" />
      </div>
    </main>
  );
}
