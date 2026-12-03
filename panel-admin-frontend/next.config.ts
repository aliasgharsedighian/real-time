import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async rewrites() {
    const backend = new URL(process.env.ADMIN_BACKEND_URL ?? "http://127.0.0.1:3333");
    return [{
      source: "/api/admin/:path*",
      destination: backend.origin + "/api/v1/admin/:path*",
    }];
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
