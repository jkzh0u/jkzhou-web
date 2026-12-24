import type { Metadata } from "next";
import { Navbar } from "./components/Navbar";
import Footer from "./components/Footer";
import HideOnPaths from "./components/HideOnPaths";
import { Geist, Geist_Mono, Inter } from "next/font/google";
import "./globals.css";
import { cn } from "@/lib/utils";
import { ThemeChecker } from "./components/ThemeChecker";
import SmoothScroll from "./components/SmoothScroll";
import VisitCounter from "./components/VisitCounter";
import { SITE_NAME, SITE_URL } from "@/lib/site";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: SITE_NAME,
    template: `%s · ${SITE_NAME}`,
  },
  description:
    "photographer, filmmaker and creator based in toronto.",
};

const inter = Inter({ subsets: ["latin"], variable: "--font-sans" });

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={cn(
        "h-full",
        "antialiased",
        geistSans.variable,
        geistMono.variable,
        "font-sans",
        inter.variable,
      )}
    >
<body>
  <SmoothScroll />
  <VisitCounter />
  <ThemeChecker>
    <div className="sticky top-0 z-50 mix-blend-difference">
      <Navbar />
    </div>

    {children}

    <HideOnPaths paths={["/fragrances"]}>
      <Footer />
    </HideOnPaths>
  </ThemeChecker>
</body>
    </html>
  );
}
