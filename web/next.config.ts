import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  turbopack: {
    root: path.resolve(__dirname),
  },
  images: {
    // WebP avoids high CPU AVIF encoding latency on free/Hobby tiers while cutting transfer 60-85%.
    formats: ["image/webp"],
    deviceSizes: [360, 640, 828, 1080, 1280, 1600],
    imageSizes: [32, 48, 64, 96, 128, 256, 384],
    qualities: [72, 75],
    localPatterns: [{ pathname: "/**" }],
  },
  experimental: {
    turbopackPluginRuntimeStrategy: "workerThreads",
    optimizePackageImports: ["lucide-react", "recharts"],
  },
  async headers() {
    const noStoreHeader = [
      {
        key: "Cache-Control",
        value: "private, no-store",
      },
    ];
    return [
      { source: "/dashboard/:path*", headers: noStoreHeader },
      { source: "/pro/:path*", headers: noStoreHeader },
      { source: "/admin/:path*", headers: noStoreHeader },
      { source: "/user/:path*", headers: noStoreHeader },
    ];
  },
};

export default nextConfig;
