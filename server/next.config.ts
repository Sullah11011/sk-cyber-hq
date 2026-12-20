import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Native or heavy packages stay outside the bundle; ffmpeg's binary ships with the video route.
  // LangChain/LangGraph load optional extras (like `ws`) at run time, so they also stay unbundled.
  serverExternalPackages: [
    "ffmpeg-static", "@gradio/client", "sharp",
    "@langchain/langgraph", "@langchain/core", "@langchain/textsplitters", "langsmith", "@vectorize-io/hindsight-client",
  ],
  outputFileTracingIncludes: { "/api/media/render": ["./node_modules/ffmpeg-static/ffmpeg"] },
  // The laptop web app lives in public/app; every page of it is the same single page.
  async rewrites() {
    return { beforeFiles: [], afterFiles: [{ source: "/app/:path*", destination: "/app/index.html" }], fallback: [] };
  },
};

export default nextConfig;
