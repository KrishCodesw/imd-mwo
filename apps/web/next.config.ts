import path from "node:path";
import type { NextConfig } from "next";

// This app lives in an npm-workspace monorepo. Point Next.js at the repo root
// so it does not infer the workspace from an unrelated lockfile elsewhere.
const repoRoot = path.join(__dirname, "../..");

const nextConfig: NextConfig = {
  turbopack: {
    root: repoRoot,
  },
  outputFileTracingRoot: repoRoot,
};

export default nextConfig;
