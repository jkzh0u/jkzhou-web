import { renderCard } from "@/lib/og";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "homelab status · jackson zhou";

// Only the homelab has a status page (see page.tsx)
export function generateStaticParams() {
  return [{ slug: "homelab" }];
}

export default function Image() {
  return renderCard({
    section: "projects",
    title: "homelab status",
    description: "what's running on the server in my house right now, checked about once a minute.",
  });
}
