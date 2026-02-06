import type { NextConfig } from "next";
import path from "path";

const nextConfig: NextConfig = {
  /* config options here */
  reactCompiler: true,
  // Explicitly set Turbopack to resolve from frontend directory only
  turbopack: {
    root: __dirname,
    resolveAlias: {
      // Force Turbopack to resolve CSS imports from frontend directory
      'tailwindcss': path.resolve(__dirname, 'node_modules/tailwindcss'),
    },
  },
};

export default nextConfig;
