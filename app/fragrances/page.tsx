import type { Metadata } from "next";
import FragranceShelf from "../components/FragranceShelf";

export const metadata: Metadata = {
  title: "fragrances",
  description: "the fragrances on my shelf, their notes, and what i think of them.",
};

export default function FragrancesPage() {
  return (
    <main className="bg-white text-neutral-900">
      <FragranceShelf />
    </main>
  );
}
