import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Dev is bound to 0.0.0.0 and opened at 127.0.0.1. Next blocks that host
  // unless it is listed, which stops the client bundle from hydrating.
  allowedDevOrigins: ["127.0.0.1"],
  // The pool is a self-contained canvas app. Keep the other Next routes intact.
  async rewrites() {
    return {
      beforeFiles: [{ source: "/", destination: "/pool/index.html" }],
      afterFiles: [],
      fallback: [],
    };
  },
  async headers() {
    return [
      ...["/", "/pool/:path*"].map((source) => ({
        source,
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "no-referrer" },
          {
            key: "Content-Security-Policy",
            value: "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'",
          },
        ],
      })),
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
    ];
  },
};

export default nextConfig;
