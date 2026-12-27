import type { Metadata } from "next";
import { notFound } from "next/navigation";
import SwyViewer from "../components/SwyViewer";

// Unlisted: a place to look at the bottle model until it has a home on the site
export const metadata: Metadata = {
  title: "NonStop",
  robots: { index: false, follow: false },
};

export default function NsPage() {
  // hidden for now, like its place on the shelf
  if (process.env.NEXT_PUBLIC_SHOW_NS !== "1") notFound();
  return (
    <main className="min-h-screen bg-background px-4 pt-24 pb-24 text-foreground sm:px-8 sm:pt-28 lg:px-20 lg:pt-32">
      <div className="mx-auto max-w-3xl">
        <SwyViewer model="ns" mark="/ns-mark.png" />
      </div>
    </main>
  );
}
