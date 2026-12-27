
import type { NextConfig } from "next";

// Sent with every response
const securityHeaders = [
  // one day to start with; raise it once nothing on the domain needs plain http
  { key: "Strict-Transport-Security", value: "max-age=86400" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'self'; base-uri 'self'; object-src 'none'; form-action 'self'" },
  { key: "Permissions-Policy", value: "camera=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // files in public/ keep their names when they change, so they are not cached forever
      {
        source: "/:dir(projects|experiences|og)/:file([^/]+\\.(?:mp4|jpg|png|webp))",
        headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }],
      },
    ];
  },
  images: {
    formats: ["image/avif", "image/webp"],
    remotePatterns: [
      {
        protocol: "https",
        hostname: "assets.jkzhou.ca",
        pathname: "/**",
      },
    ],
  },
  allowedDevOrigins: ["10.2.131.138"],
};

export default nextConfig;
