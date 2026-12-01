import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(__dirname, '..')

/** @type {import('next').NextConfig} */
const nextConfig = {
  /* Osobny katalog buildu do weryfikacji bez nadpisywania .next działającego serwera. */
  distDir: process.env.SITE_BUILD_DIR || '.next',
  output: 'standalone',
  images: { formats: ['image/avif', 'image/webp'], imageSizes: [16, 32, 48, 64, 96, 128, 192, 224, 256, 320, 352, 384], deviceSizes: [480, 560, 640, 768, 1024, 1280, 1600, 1920, 2400], remotePatterns: [{ protocol: 'https', hostname: 'cms.bekapaka.pl' }, { protocol: 'https', hostname: 'www.kalk-koszalin.com' }, { protocol: 'http', hostname: 'localhost', port: '1337' }] },
  /* Monorepo: importy z ../packages (digital-design, match-presentation, safari-overlay) */
  turbopack: {
    root: repoRoot
  },
  outputFileTracingRoot: repoRoot,
  /* Wersje Markdown dla agentów AI: adres + .md trafia do app/md (patrz lib/llms). */
  async rewrites() {
    return [
      { source: "/index.md", destination: "/md" },
      { source: "/:path+.md", destination: "/md/:path+" }
    ]
  },
  transpilePackages: [
    'react-markdown',
    'micromark',
    'micromark-core-commonmark',
    'micromark-util-character'
  ]
}

export default nextConfig
