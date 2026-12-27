import type { Metadata } from "next";
import { preload } from "react-dom";
import FragranceShelf from "../components/FragranceShelf";
import { COLLECTION } from "../components/fragranceCollection";

// the logos the bottles print on themselves, beyond the one each names as its `mark`
const PRINTS: Partial<Record<(typeof COLLECTION)[number]["id"], string[]>> = {
  ps: ["/ps-bujairami.png"],
  hw: ["/hw-logo.png", "/hw-rasasi.png"],
  ab: ["/ab-asad.png", "/ab-lattafa.png", "/ab-emblem.png", "/ab-medallion.png"],
};

export const metadata: Metadata = {
  title: "fragrances",
  description: "the fragrances on my shelf, their notes, and what i think of them.",
};

export default function FragrancesPage() {
  // start these downloading with the page, so they are there by the time the bottles are built
  for (const f of COLLECTION) for (const src of [f.mark, ...(PRINTS[f.id] ?? [])]) if (src) preload(src, { as: "image" });
  return (
    <main className="bg-white text-neutral-900">
      <FragranceShelf />
    </main>
  );
}
