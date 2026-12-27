import { renderCard } from "@/lib/og";
import { getR2Url } from "@/lib/r2";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "fragrances · jackson zhou";

export default function Image() {
  return renderCard({
    section: "fragrances",
    title: "fragrances",
    description: "the fragrances on my shelf, their notes, and what i think of them.",
    image: getR2Url("homepage/photoofme.jpg"),
  });
}
