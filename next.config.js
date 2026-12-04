const { PHASE_DEVELOPMENT_SERVER } = require("next/constants")

/** @type {import('next').NextConfig} */
const baseConfig = {
  staticPageGenerationTimeout: 300,
  experimental: {
    // Server Actions only. Route Handler bodies still hit Vercel's ~4.5MB
    // cap; large audition videos skip `/api/board/media` and use tus.
    serverActions: { bodySizeLimit: "50mb" },
    // Named lucide imports should not pull the full icon barrel into Board.
    optimizePackageImports: ["lucide-react"],
  },
  // Lets iPhones open shared Board links in the JAB Visions Board app (Universal Links).
  async headers() {
    return [
      {
        source: "/.well-known/apple-app-site-association",
        headers: [{ key: "Content-Type", value: "application/json" }],
      },
    ]
  },
}

/** @type {import('next').NextConfig} */
function withWebpack(config) {
  return {
    ...config,
    webpack(webpackConfig, { dev }) {
      // OneDrive can race webpack's atomic pack-file renames inside the cache.
      // Keep development caching in memory; production keeps Next's default.
      if (dev) {
        webpackConfig.cache = { type: "memory" }
      }

      return webpackConfig
    },
  }
}

module.exports = (phase) =>
  withWebpack({
    ...baseConfig,
    // Isolate the live dev server from `next build` so the two processes never
    // rewrite the same OneDrive-backed manifests at the same time.
    distDir: phase === PHASE_DEVELOPMENT_SERVER ? ".next-dev" : ".next",
  })
