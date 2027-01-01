import type { NextConfig } from "next";
import { existsSync, readFileSync } from "node:fs";

// Only publish route availability to the client. A site may sell in its
// editor without exporting a /pricing/ page. Recompute on every build.
function pricingRoute() {
  if (existsSync("app/pricing") || existsSync("public/pricing/index.html")) return "present";
  try {
    const { routes } = JSON.parse(readFileSync("lib/site-config.json", "utf8"));
    if (Array.isArray(routes) && routes.length && routes.every(r => typeof r?.path === "string" && r.path.startsWith("/"))) {
      return routes.some(r => /^\/pricing\/?$/.test(r.path)) ? "present" : "absent";
    }
  } catch { /* Preserve the legacy fallback for sites with a custom route source. */ }
  return "unknown";
}

const nextConfig: NextConfig = {
  // A checkout may contain a populated manifest without its generated images.
  // Direct Next invocations and npm --ignore-scripts skip the paired hooks.
  env: {
    SHIPSITE_PRICING_ROUTE: pricingRoute(),
    ...(process.env.npm_lifecycle_event === "build" &&
      process.env.npm_config_ignore_scripts !== "true"
      ? { SHIPSITE_RESPONSIVE_IMAGES: "1" }
      : {}),
  },
  output: "export",
  distDir: "dist",
  // Route contracts and canonical URLs are normalized to a trailing slash by
  // the engine, so the exported file layout has to match them exactly.
  trailingSlash: true,
  turbopack: {
    root: process.cwd(),
  },
  experimental: {
    cpus: 2,
  },
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
