import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The Docker image ships only the traced server (.next/standalone), run by Bun.
  output: "standalone",
  // Trace from the workspace root so the bun store under /node_modules/.bun is copied.
  outputFileTracingRoot: path.join(import.meta.dirname, "../.."),
  experimental: {
    cpus: 3,
  },
};

export default nextConfig;
