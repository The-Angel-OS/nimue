/**
 * Generate Play Store graphic assets from resources/source-crest.png:
 *   resources/store/play-icon-512.png      — 512×512 app icon (required)
 *   resources/store/feature-graphic.png    — 1024×500 feature graphic (required)
 *   node scripts/generate-store-assets.mjs
 */
import sharp from 'sharp'
import { mkdir } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SRC = resolve(ROOT, process.env.ICON_SRC || process.argv[2] || 'resources/TheAngelOS_TransparentSocial.png')
const OUT = resolve(ROOT, 'resources/store')
const BG = '#0C1019'
const TRANSPARENT = { r: 0, g: 0, b: 0, alpha: 0 }
await mkdir(OUT, { recursive: true })

// 1) 512×512 app icon — crest on brand bg, slight padding.
{
  const size = 512
  const inner = Math.round(size * 0.84)
  const pad = Math.round((size - inner) / 2)
  const crest = await sharp(SRC).resize(inner, inner, { fit: 'contain', background: TRANSPARENT }).png().toBuffer()
  await sharp({ create: { width: size, height: size, channels: 4, background: BG } })
    .composite([{ input: crest, top: pad, left: pad }])
    .png()
    .toFile(resolve(OUT, 'play-icon-512.png'))
  console.log('  play-icon-512.png (512x512)')
}

// 2) 1024×500 feature graphic — crest right, wordmark left, on a soft glow.
{
  const W = 1024, H = 500
  const crestSize = 360
  const crest = await sharp(SRC).resize(crestSize, crestSize, { fit: 'contain', background: TRANSPARENT }).png().toBuffer()
  const svg = `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <radialGradient id="g" cx="68%" cy="42%" r="62%">
        <stop offset="0%" stop-color="#1b1733"/>
        <stop offset="100%" stop-color="#0a0a14"/>
      </radialGradient>
    </defs>
    <rect width="${W}" height="${H}" fill="url(#g)"/>
    <rect x="0" y="0" width="${W}" height="8" fill="#f5a623" opacity="0.85"/>
    <rect x="56" y="120" width="70" height="14" rx="7" fill="#cc99cc"/>
    <text x="56" y="270" font-family="Segoe UI, Arial, sans-serif" font-size="104" font-weight="800" letter-spacing="10" fill="#f5a623">NIMUE</text>
    <text x="60" y="320" font-family="Segoe UI, Arial, sans-serif" font-size="30" letter-spacing="4" fill="#cc99cc">THE ANGEL OS · HANDHELD CLIENT</text>
    <text x="60" y="372" font-family="Segoe UI, Arial, sans-serif" font-size="24" letter-spacing="1" fill="#9fb0d0">Spaces · LEO · the Library</text>
  </svg>`
  await sharp(Buffer.from(svg))
    .composite([{ input: crest, top: Math.round((H - crestSize) / 2), left: W - crestSize - 60 }])
    .png()
    .toFile(resolve(OUT, 'feature-graphic.png'))
  console.log('  feature-graphic.png (1024x500)')
}
console.log('done →', OUT)
