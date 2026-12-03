import type { NextConfig } from "next";
const config: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: process.cwd(),
  turbopack: { root: process.cwd() },
  poweredByHeader: false,
  outputFileTracingIncludes: {
    "/api/**": [
      "./node_modules/@google-cloud/tasks/build/**/*.json",
      "./node_modules/@google-cloud/tasks/build/**/*.proto",
    ],
  },
  outputFileTracingExcludes: { "/*": ["./.local/**", "./.env*"] },
  serverExternalPackages: [
    "pg",
    "firebase-admin",
    "@google-cloud/storage",
    "@google-cloud/tasks",
    "@google-cloud/kms",
  ],
};
export default config;
