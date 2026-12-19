import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The Docker image ships only the traced server (.next/standalone).
  output: "standalone",
  // The small set of local assets is compressed before shipping.
  images: { unoptimized: true },
  // Trace from the workspace root so the bun store under /node_modules/.bun is copied.
  outputFileTracingRoot: path.join(import.meta.dirname, "../.."),
  // The Docker build sets NEXT_SKIP_TYPECHECK: CI's frontend job already type-checks the same commit.
  typescript: { ignoreBuildErrors: process.env.NEXT_SKIP_TYPECHECK === "1" },
  experimental: {
    cpus: 3,
  },
};

export default nextConfig;
