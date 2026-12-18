import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // pdfkit reads its bundled font (.afm) files from disk at runtime; bundling it
  // breaks that and makes PDF exports 500 in production builds.
  serverExternalPackages: ["pdfkit"],
};

export default nextConfig;
