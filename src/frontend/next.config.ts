import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The Docker image ships only the traced server (.next/standalone), run by Bun.
  output: "standalone",
  // Trace from the workspace root so the bun store under /node_modules/.bun is copied.
  outputFileTracingRoot: path.join(import.meta.dirname, "../.."),
  // The Docker build sets NEXT_SKIP_TYPECHECK: CI's frontend job already type-checks the
  // same commit, and Bun 1.3.14 has crashed (SIGILL) inside this step in the image build.
  typescript: { ignoreBuildErrors: process.env.NEXT_SKIP_TYPECHECK === "1" },
  experimental: {
    cpus: 3,
  },
};

export default nextConfig;
